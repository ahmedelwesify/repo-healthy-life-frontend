import { HlIcon } from '../../shared/hl-icon';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { AuthError, AuthService } from '../../services/auth.service';
import { TranslationService } from '../../services/translation.service';

type ResetStep = 'email' | 'code' | 'password' | 'success';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, HlIcon],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.css',
})
export class ForgotPassword {
  private readonly translation = inject(TranslationService);

  t(key: string): string {
    return this.translation.translate(key);
  }

  private readonly auth = inject(AuthService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  // The page now talks to the real backend. The template still reads this
  // flag to pick between the demo and the real success text.
  readonly demoMode = false;

  /** Reset token returned by verify-otp, needed by reset-password. */
  private resetToken = '';

  step: ResetStep = 'email';

  email = '';
  verificationCode = '';
  newPassword = '';
  confirmPassword = '';

  showPassword = false;
  showConfirmPassword = false;
  loading = false;

  message = '';
  error = '';

  constructor(private router: Router) {}

  sendVerificationCode(): void {
    this.clearMessages();

    const normalizedEmail = this.email.trim();

    if (!normalizedEmail) {
      this.error = this.t('fpMsgEmail');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      this.error = this.t('fpMsgEmailBad');
      return;
    }

    this.email = normalizedEmail;

    this.run(this.auth.forgotPassword(normalizedEmail), () => {
      this.message = this.t('fpMsgSent');
      this.step = 'code';
    });
  }

  verifyCode(): void {
    this.clearMessages();

    const code = this.verificationCode.trim();

    if (!code) {
      this.error = this.t('fpMsgCode');
      return;
    }

    if (!/^\d{6}$/.test(code)) {
      this.error = this.t('fpMsgCodeLen');
      return;
    }

    this.run(this.auth.verifyOtp(this.email, code), (token) => {
      this.resetToken = token;
      this.message = this.t('fpMsgCodeOk');
      this.step = 'password';
    });
  }

  resetPassword(): void {
    this.clearMessages();

    if (this.newPassword.length < 8) {
      this.error = this.t('fpMsgPwMin');
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.error = this.t('fpMsgNoMatch');
      return;
    }

    this.run(
      this.auth.resetPassword({
        email: this.email,
        token: this.resetToken,
        newPassword: this.newPassword,
        confirmNewPassword: this.confirmPassword,
      }),
      () => {
        this.resetToken = '';
        this.newPassword = '';
        this.confirmPassword = '';
        this.step = 'success';
      },
    );
  }

  backToEmail(): void {
    this.step = 'email';
    this.resetToken = '';
    this.verificationCode = '';
    this.newPassword = '';
    this.confirmPassword = '';
    this.clearMessages();
  }

  goToLogin(): void {
    this.router.navigate(['/login']);
  }

  private clearMessages(): void {
    this.error = '';
    this.message = '';
  }

  /** Runs one API call with the loading flag and shows the backend's error. */
  private run<T>(call: Observable<T>, onSuccess: (value: T) => void): void {
    if (this.loading) {
      return;
    }

    this.loading = true;

    call
      .pipe(
        finalize(() => {
          this.loading = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (value) => {
          onSuccess(value);
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          this.error = this.describe(error);
          this.changeDetector.markForCheck();
        },
      });
  }

  /** The backend's own message when it sent one, otherwise a translated one. */
  private describe(error: unknown): string {
    if (error instanceof AuthError) {
      if (error.status === 0) {
        return this.t('authLoginOffline');
      }

      if (error.message) {
        return error.message;
      }
    }

    return this.t('fpMsgFailed');
  }
}
