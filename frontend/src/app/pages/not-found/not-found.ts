import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TranslationService } from '../../services/translation.service';

/**
 * Shown for any URL the app does not know. Before this page existed the
 * wildcard route redirected to the dashboard, so a broken or mistyped link
 * looked like a working page.
 */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  template: `
    <main class="not-found">
      <div class="not-found-card">
        <span class="not-found-code" aria-hidden="true">404</span>

        <h1>
          {{ language === 'ar' ? 'الصفحة مش موجودة' : 'This page does not exist' }}
        </h1>

        <p>
          {{
            language === 'ar'
              ? 'الرابط اللي فتحته غلط أو الصفحة اتشالت. تقدر ترجع للداشبورد من هنا.'
              : 'The link is wrong or the page was removed. You can go back to the dashboard from here.'
          }}
        </p>

        <a class="not-found-link" routerLink="/dashboard">
          {{ language === 'ar' ? 'الرجوع للداشبورد' : 'Back to the dashboard' }}
        </a>
      </div>
    </main>
  `,
  styles: [
    `
      .not-found {
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 70vh;
        padding: 32px 20px;
      }

      .not-found-card {
        width: 100%;
        max-width: 420px;
        padding: 32px 28px;
        border: 1px solid var(--hl-border);
        border-radius: var(--hl-radius-lg);
        background: var(--hl-surface);
        box-shadow: var(--hl-shadow-md);
        text-align: center;
      }

      .not-found-code {
        display: block;
        margin-bottom: 12px;
        color: var(--hl-primary);
        font-size: 40px;
        font-weight: 800;
        letter-spacing: 1px;
      }

      h1 {
        margin: 0 0 10px;
        color: var(--hl-text);
        font-size: 20px;
        font-weight: 700;
      }

      p {
        margin: 0 0 22px;
        color: var(--hl-text-secondary);
        font-size: 15px;
        line-height: 1.6;
      }

      .not-found-link {
        display: inline-block;
        padding: 11px 20px;
        border-radius: var(--hl-radius-sm);
        background: var(--hl-primary);
        color: var(--hl-on-dark);
        font-size: 14px;
        font-weight: 700;
        text-decoration: none;
      }

      .not-found-link:hover {
        background: var(--hl-primary-strong);
      }
    `,
  ],
})
export class NotFound {
  private readonly translation = inject(TranslationService);

  readonly language = this.translation.language();
}
