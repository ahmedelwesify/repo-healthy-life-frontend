import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';

import { ConfirmService } from '../../services/confirm.service';
import { TranslationService } from '../../services/translation.service';

/**
 * The one confirmation dialog in the app.
 *
 * It sits in the app shell, so every page asks through the same control instead
 * of the browser's native confirm(). Delete is the only action that needs it
 * today, so the primary button is worded as the destructive one.
 */
@Component({
  selector: 'hl-confirm-dialog',
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialog {
  private readonly confirm = inject(ConfirmService);
  private readonly translation = inject(TranslationService);

  readonly request = this.confirm.request;

  t(key: string): string {
    return this.translation.translate(key);
  }

  confirmDelete(): void {
    this.confirm.answer(true);
  }

  cancel(): void {
    this.confirm.answer(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.request()) {
      this.cancel();
    }
  }
}
