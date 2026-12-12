import { HlIcon } from '../../shared/hl-icon';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, firstValueFrom } from 'rxjs';

import { AuthError, AuthService } from '../../services/auth.service';
import { GOOGLE_SIGN_IN_CONFIGURED } from '../../config/app-config';
import { GoogleSignInError, GoogleSignInService } from '../../services/google-sign-in.service';
import { TranslationService } from '../../services/translation.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [RouterLink, NgIf, ReactiveFormsModule, HlIcon],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private readonly translation = inject(TranslationService);
  private readonly auth = inject(AuthService);
  private readonly googleSignIn = inject(GoogleSignInService);
  private readonly router = inject(Router);
  private readonly formBuilder = inject(FormBuilder);

  t(key: string): string {
    return this.translation.translate(key);
  }

  showPassword = false;

  /** True when a Google client ID was built in, so the button is offered. */
  readonly googleConfigured = GOOGLE_SIGN_IN_CONFIGURED;

  /** True while Google's prompt is open or its token is being exchanged. */
  readonly googleBusy = signal(false);

  /** True while the login request is in flight. */
  readonly submitting = signal(false);

  /** The message shown above the Sign In button when a login fails. */
  readonly errorMessage = signal('');

  readonly loginForm = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  onSubmit(): void {
    if (this.submitting()) {
      return;
    }

    this.errorMessage.set('');

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      const { email, password } = this.loginForm.controls;
      // Both fields empty: the one sentence. Otherwise each field says what is wrong.
      if (email.hasError('required') && password.hasError('required')) {
        this.errorMessage.set(this.t('authLoginMissing'));
      }
      return;
    }

    const { email, password } = this.loginForm.getRawValue();

    this.submitting.set(true);

    this.auth
      .login(email.trim(), password)
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: () => void this.router.navigateByUrl('/dashboard'),
        error: (error: unknown) => this.errorMessage.set(this.describe(error)),
      });
  }

  /**
   * Signs in with Google.
   *
   * Google's prompt hands back an ID token, the backend verifies it and
   * answers with this app's own session, and the page moves on the same way a
   * password login does.
   */
  async signInWithGoogle(): Promise<void> {
    if (this.googleBusy() || this.submitting()) {
      return;
    }

    this.errorMessage.set('');
    this.googleBusy.set(true);

    try {
      const idToken = await this.googleSignIn.requestIdToken();
      await firstValueFrom(this.auth.loginWithGoogle(idToken));
      await this.router.navigateByUrl('/dashboard');
    } catch (error: unknown) {
      // Closing Google's prompt is a cancel, not a failure worth a message.
      if (error instanceof GoogleSignInError && error.reason === 'dismissed') {
        return;
      }

      this.errorMessage.set(this.describeGoogle(error));
    } finally {
      this.googleBusy.set(false);
    }
  }

  /** Always the app's own translated text, the same rule as the form above. */
  private describeGoogle(error: unknown): string {
    if (error instanceof GoogleSignInError && error.reason === 'not-configured') {
      return this.t('authGoogleUnavailable');
    }

    if (error instanceof AuthError && error.status === 0) {
      return this.t('authLoginOffline');
    }

    return this.t('authGoogleFailed');
  }

  /** Always the app's own translated text: the backend message is in one language only. */
  private describe(error: unknown): string {
    if (error instanceof AuthError) {
      if (error.status === 0) {
        return this.t('authLoginOffline');
      }

    }

    return this.t('authLoginFailed');
  }
}
