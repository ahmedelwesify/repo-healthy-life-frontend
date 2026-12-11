import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, TitleStrategy, withInMemoryScrolling, withViewTransitions } from '@angular/router';

import { routes } from './app.routes';
import { aiKeyInterceptor } from './services/ai-key.interceptor';
import { authInterceptor } from './services/auth.interceptor';
import { PageTitleStrategy } from './services/page-title.strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withViewTransitions(),
      // Opening a page starts at the top, and going back returns to where the
      // previous page was left.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
    { provide: TitleStrategy, useClass: PageTitleStrategy },
    // authInterceptor attaches the bearer token to backend calls;
    // aiKeyInterceptor attaches the AI service's key to AI calls.
    provideHttpClient(withInterceptors([authInterceptor, aiKeyInterceptor]))
  ]
};
