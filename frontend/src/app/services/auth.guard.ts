import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from './auth.service';

/**
 * Blocks the app's inner pages for visitors with no valid session.
 *
 * The backend issues a JWT and no refresh token, so the only question is
 * whether a live token is stored: yes opens the page, no sends the visitor to
 * /login instead of rendering a page whose every request would come back 401.
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.hasValidSession() ? true : router.createUrlTree(['/login']);
};
