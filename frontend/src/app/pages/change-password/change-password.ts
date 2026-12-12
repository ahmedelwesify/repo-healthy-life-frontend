import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { HlIcon } from '../../shared/hl-icon';
import { AuthService } from '../../services/auth.service';
import {
  Language,
  TranslationService,
} from '../../services/translation.service';

/** How long the confirmation stays on screen before Settings comes back. */
const RETURN_DELAY_MS = 2200;

/**
 * Changing the password, on a page of its own.
 *
 * The form used to sit open inside the Account & Security card, so anyone who
 * opened Settings could start typing a password change. Settings now only
 * carries the row that leads here, and the form itself lives behind that click.
 *
 * The rules are the ones the Settings form already had, all of them proven
 * live: the new password needs eight characters, the two new fields have to
 * match, and the server is the one that decides whether the current password
 * is right. A refusal never reads as a success.
 */
@Component({
  selector: 'app-change-password',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, HlIcon],
  templateUrl: './change-password.html',
  styleUrl: './change-password.css',
})
export class ChangePassword implements OnDestroy {
  readonly translation = inject(TranslationService);

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly language: Language = this.translation.language();

  currentPassword = '';
  newPassword = '';
  confirmPassword = '';

  changingPassword = false;
  passwordState: 'idle' | 'error' | 'done' = 'idle';

  /** Which password fields are shown in clear text. */
  showPassword: Record<string, boolean> = {};

  private returnTimeout?: number;

  ngOnDestroy(): void {
    if (this.returnTimeout) {
      window.clearTimeout(this.returnTimeout);
      this.returnTimeout = undefined;
    }
  }

  togglePasswordVisibility(field: string): void {
    this.showPassword[field] = !this.showPassword[field];
    this.cdr.markForCheck();
  }

  /** True when the form has everything it needs and the two new passwords match. */
  get canChangePassword(): boolean {
    return (
      this.currentPassword.length > 0 &&
      this.newPassword.length >= 8 &&
      this.newPassword === this.confirmPassword
    );
  }

  /** The line under the form: what is missing, or what went wrong. */
  get passwordHint(): string {
    const ar = this.language === 'ar';
    // What is wrong with the form right now comes before what the last attempt
    // said: an old refusal must not hide the field the reader is fixing.
    if (this.newPassword && this.newPassword.length < 8) {
      return ar
        ? 'كلمة المرور الجديدة لازم 8 حروف على الأقل.'
        : 'The new password needs at least 8 characters.';
    }
    if (this.confirmPassword && this.newPassword !== this.confirmPassword) {
      return ar ? 'كلمتا المرور مش زي بعض.' : 'The two passwords do not match.';
    }
    if (this.passwordState === 'done') {
      return ar
        ? 'تم تغيير كلمة المرور. رجعناك للإعدادات.'
        : 'Your password has been changed. Taking you back to Settings.';
    }
    if (this.passwordState === 'error') {
      return ar
        ? 'مقدرناش نغيّر كلمة المرور. اتأكد من كلمة المرور الحالية وجرب تاني.'
        : 'Could not change the password. Check the current password and try again.';
    }
    return '';
  }

  /** A new attempt clears what the last one said. */
  onPasswordInput(): void {
    if (this.passwordState !== 'idle') {
      this.passwordState = 'idle';
      this.cdr.markForCheck();
    }
  }

  async changePassword(): Promise<void> {
    if (!this.canChangePassword || this.changingPassword) {
      return;
    }

    this.changingPassword = true;
    this.passwordState = 'idle';
    this.cdr.markForCheck();

    const changed = await this.auth.changePassword(
      this.currentPassword,
      this.newPassword,
      this.confirmPassword,
    );

    this.changingPassword = false;
    this.passwordState = changed ? 'done' : 'error';

    if (changed) {
      this.currentPassword = '';
      this.newPassword = '';
      this.confirmPassword = '';

      // The confirmation is read here, then Settings comes back on its own so
      // the page does not strand the reader on a form that is now empty.
      this.returnTimeout = window.setTimeout(() => {
        this.router.navigate(['/settings']);
      }, RETURN_DELAY_MS);
    }

    this.cdr.markForCheck();
  }
}
