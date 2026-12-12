import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { TimeoutError, catchError, retry, switchMap, throwError, timeout, timer } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

const apiBase = API_BASE;

/** How long a backend call may stay open before it counts as failed. */
const REQUEST_TIMEOUT_MS = 20_000;

/**
 * How long an AI call may stay open. The model calls behind /api/ai are slow on
 * purpose: a photo has to be read and a coach answer has to be written, so the
 * ordinary 20 seconds would cut them off while they are still working.
 */
const AI_REQUEST_TIMEOUT_MS = 180_000;

/** True for a call the backend forwards to the AI service. */
function isAiCall(url: string): boolean {
  return url.startsWith(`${apiBase}/api/ai`);
}

/** Pause before the single retry a failed read gets. */
const RETRY_DELAY_MS = 600;

/** A timeout, an offline failure or a server error is worth one retry. */
function isRetriable(error: unknown): boolean {
  if (error instanceof TimeoutError) {
    return true;
  }

  return error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500);
}

/**
 * Sends the signed-in user's JWT to the backend as a Bearer header.
 *
 * Only calls to API_BASE are touched, the AI proxy under /api/ai included,
 * because the backend reads the user from that same token. Anything else the
 * app loads keeps its request exactly as it was.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const router = inject(Router, { optional: true });
  const token = auth.getToken();

  // Only the backend is touched here: the AI service and anything else keep
  // their own timeouts and their requests exactly as they were.
  if (!request.url.startsWith(apiBase)) {
    return next(request);
  }

  // The backend issues the raw JWT (AuthService.GenerateJwtTokenAsync), but
  // strip a "Bearer " prefix if one ever appears so the header is never doubled.
  const authorized = token
    ? request.clone({
        setHeaders: { Authorization: `Bearer ${token.replace(/^Bearer\s+/i, '')}` },
      })
    : request;

  const ai = isAiCall(request.url);

  return next(authorized).pipe(
    timeout(ai ? AI_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS),
    // A read is safe to repeat once. A write is never replayed: a retry could
    // post the same water entry or sleep record twice. An AI call is not
    // replayed either: it costs a model run and the answer would only arrive
    // later than the reader is willing to wait.
    retry({
      count: !ai && request.method === 'GET' ? 1 : 0,
      delay: (error: unknown) =>
        isRetriable(error) ? timer(RETRY_DELAY_MS) : throwError(() => error),
    }),
    catchError((error: unknown) => {
      // A 401 from the AI proxy may mean its upstream rejected the call,
      // not that the app session expired. Let the feature show its own error.
      if (ai || !(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }

      // The refresh call itself was refused: the session is really over.
      if (request.url.endsWith('/api/Auth/refresh')) {
        return signOut(error);
      }

      // An access token that has expired is renewed once and the call is
      // repeated, so a long session does not end with a 401 in front of the
      // reader. A refused refresh is what ends the session.
      return auth.refreshSession().pipe(
        switchMap((token) => {
          if (!token) {
            return signOut(error);
          }

          const renewed = request.clone({
            setHeaders: { Authorization: `Bearer ${token.replace(/^Bearer\s+/i, '')}` },
          });

          return next(renewed);
        }),
        catchError(() => signOut(error)),
      );

      function signOut(cause: unknown) {
        auth.logout();

        if (router && !router.url.startsWith('/login')) {
          void router.navigate(['/login']);
        }

        return throwError(() => cause);
      }
    }),
  );
};
