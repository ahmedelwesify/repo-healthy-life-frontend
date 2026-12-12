import { HlIcon } from '../../shared/hl-icon';
import { Component, inject, OnDestroy, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';

import { AuthError, AuthService } from '../../services/auth.service';
import { RegistrationCredentials } from '../../services/registration-credentials';
import { TranslationService } from '../../services/translation.service';

/**
 * Second step of account creation: the user types the code the backend
 * emailed and it is posted to POST /api/Auth/verify-registration-otp.
 *
 * The API has no resend endpoint, so there is no resend button.
 */
@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [RouterLink, ReactiveFormsModule, HlIcon],
  templateUrl: './verify-email.html',
  styleUrl: './verify-email.css',
})
export class VerifyEmail implements OnDestroy {
  private readonly translation = inject(TranslationService);
  private readonly auth = inject(AuthService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly credentials = inject(RegistrationCredentials);

  t(key: string): string {
    return this.translation.translate(key);
  }

  /** The email Register saved for this step; empty when none is waiting. */
  readonly email = this.auth.pendingVerificationEmail();

  readonly submitting = signal(false);
  readonly verified = signal(false);

  /** A new code was asked for, and the backend answered. */
  readonly resent = signal(false);
  readonly resending = signal(false);

  /** Why the automatic sign-in after verification did not happen. */
  readonly signInMessage = signal('');
  readonly errorMessage = signal(this.email ? '' : this.t('verNoEmail'));

  constructor() {
    // Arriving here without a registration in progress used to show a red error
    // on a page that could never work. Send the reader somewhere useful instead.
    if (!this.email) {
      void this.router.navigateByUrl('/login').catch(() => undefined);
    }
  }

  readonly codeForm = this.formBuilder.nonNullable.group({
    otp: ['', [Validators.required]],
  });

  /** Asks for a fresh code on the same address; the page says so either way. */
  resend(): void {
    if (this.resending() || !this.email) {
      return;
    }

    this.resending.set(true);
    this.errorMessage.set('');
    this.resent.set(false);

    void this.auth.resendRegistrationOtp(this.email).then((sent) => {
      this.resending.set(false);

      if (sent) {
        this.resent.set(true);
      } else {
        this.errorMessage.set(this.t('verResendFailed'));
      }
    });
  }

  onSubmit(): void {
    if (this.submitting() || !this.email) {
      return;
    }

    this.errorMessage.set('');

    const otp = this.codeForm.getRawValue().otp.trim();
    const otpEmail = this.email;

    if (!otp) {
      this.codeForm.markAllAsTouched();
      this.errorMessage.set(this.t('fpMsgCode'));
      return;
    }

    this.submitting.set(true);

    this.auth
      .verifyRegistrationOtp({ email: this.email, otp })
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: () => {
          this.auth.setPendingVerificationEmail('');
          this.verified.set(true);
          this.signInAfterVerify(otpEmail);
        },
        error: (error: unknown) => {
          this.errorMessage.set(this.describe(error));
        },
      });
  }

  /**
   * Signs the new user in with the credentials held from the register form and
   * opens the Complete Profile step (weight, height, goal), which continues to
   * the dashboard. When the credentials are gone (page reload) or the login
   * fails, nothing else happens: the success state and its Sign In link stay.
   */
  private signInAfterVerify(email: string): void {
    const held = this.credentials.take(email);

    if (!held) {
      return;
    }

    this.auth
      .login(held.email, held.password)
      .pipe(finalize(() => this.credentials.clear()))
      .subscribe({
        next: () => void this.router.navigateByUrl('/complete-profile'),
        // The account is verified either way; only the automatic sign-in
        // failed. Say why and leave the Sign In link in place.
        error: (error: unknown) => this.signInMessage.set(this.describe(error)),
      });
  }

  /** If the user leaves before verification succeeds, end the registration flow. */
  ngOnDestroy(): void {
    if (!this.verified()) {
      this.credentials.clear();
      this.auth.setPendingVerificationEmail('');
    }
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

    return this.t('verFailed');
  }
}
