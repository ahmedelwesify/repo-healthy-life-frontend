import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';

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
  function run(hasSession: boolean): unknown {
    const loginTree = { redirectedTo: 'login' } as unknown as UrlTree;

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { hasValidSession: () => hasSession } },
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
});
