import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';

import { routes } from './app.routes';
import { AuthService } from './services/auth.service';
import { authGuard } from './services/auth.guard';

describe('app routes', () => {
  it('sends the site root into the app instead of the sign-in page', () => {
    const root = routes.find((route) => route.path === '' && route.pathMatch === 'full');

    expect(root?.redirectTo).toBe('dashboard');
  });
});

describe('authGuard', () => {
  function run(hasSession: boolean, renewal: string | null = null, canRenew = false): unknown {
    const loginTree = { redirectedTo: 'login' } as unknown as UrlTree;

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            hasValidSession: () => hasSession,
            canRenew: () => canRenew,
            refreshSession: () => of(renewal),
            logout: () => undefined,
          },
        },
        { provide: Router, useValue: { createUrlTree: () => loginTree } },
      ],
    });

    return TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
  }

  it('lets a stored session into the pages behind it', () => {
    expect(run(true)).toBe(true);
  });

  it('sends a visitor with no session to the sign-in page', () => {
    expect(run(false)).toEqual({ redirectedTo: 'login' } as unknown as UrlTree);
  });

  it('renews a session whose access token has run out instead of signing out', async () => {
    const opened = run(false, 'a-new-access-token', true);

    expect(await firstValueFrom(opened as never)).toBe(true);
  });

  it('sends the visitor to sign in when the refresh is refused', async () => {
    const refused = run(false, null, true);

    expect(await firstValueFrom(refused as never)).toEqual({ redirectedTo: 'login' } as unknown as UrlTree);
  });
});
