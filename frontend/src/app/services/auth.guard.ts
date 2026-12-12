import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';

import { AuthService } from './auth.service';

/**
 * Blocks the app's inner pages for visitors with no usable session.
 *
 * A live access token opens the page. One that has run out is renewed from the
 * stored refresh token before the page opens, so a long session does not end
 * with a sign-in page; only a session the backend refuses to renew is cleared
 * and sent to /login.
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.hasValidSession()) {
    return true;
  }

  if (!auth.canRenew()) {
    auth.logout();
    return router.createUrlTree(['/login']);
  }

  return auth.refreshSession().pipe(
    map((token) => {
      if (token) {
        return true;
      }

      auth.logout();
      return router.createUrlTree(['/login']);
    }),
  );
};
