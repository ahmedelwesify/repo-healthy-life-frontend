import { HttpInterceptorFn } from '@angular/common/http';

import { AI_API_KEY, AI_BASE } from '../config/app-config';

/**
 * Puts the AI service's key on every request that goes to it.
 *
 * The header is added here, once, rather than at each call site: the chat
 * drawer, the daily plan, the meal photo, the barcode, voice logging, the lab
 * reader, the vitals reader and the medicine guide all go through the same
 * HttpClient, so none of them can miss it.
 *
 * Requests to the ASP.NET backend are left untouched - the key belongs to the
 * AI service only.
 */
export const aiKeyInterceptor: HttpInterceptorFn = (request, next) => {
  if (!AI_API_KEY || !request.url.startsWith(AI_BASE)) {
    return next(request);
  }

  return next(
    request.clone({
      setHeaders: { 'X-API-Key': AI_API_KEY },
    }),
  );
};
