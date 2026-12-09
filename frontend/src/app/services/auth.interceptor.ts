import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

const apiBase = environment.apiBase.replace(/\/+$/, '');

/**
 * Sends the signed-in user's JWT to the backend as a Bearer header.
 *
 * Only calls to environment.apiBase are touched. The AI service (aiBase) and
 * anything else the app loads keep their requests exactly as they were.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const token = auth.getToken();

  if (!token || !request.url.startsWith(apiBase)) {
    return next(request);
  }

  // The backend issues the raw JWT (AuthService.GenerateJwtTokenAsync), but
  // strip a "Bearer " prefix if one ever appears so the header is never doubled.
  const authorization = `Bearer ${token.replace(/^Bearer\s+/i, '')}`;

  return next(request.clone({ setHeaders: { Authorization: authorization } })).pipe(
    catchError((error: unknown) => {
      // The backend issues no refresh token, so an expired JWT cannot be
      // renewed. Drop the dead session instead of leaving the app looking
      // signed in while every request is rejected.
      if (error instanceof HttpErrorResponse && error.status === 401) {
        auth.logout();
      }

      return throwError(() => error);
    }),
  );
};
