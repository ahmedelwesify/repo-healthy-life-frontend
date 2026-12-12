import { HlIcon } from '../../shared/hl-icon';
import { AfterViewInit, Component, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, firstValueFrom } from 'rxjs';

import { AuthError, AuthService, FALLBACK_ERROR_MESSAGE } from '../../services/auth.service';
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
export class Login implements AfterViewInit {
  private readonly translation = inject(TranslationService);
  private readonly auth = inject(AuthService);
  private readonly googleSignIn = inject(GoogleSignInService);
  private readonly router = inject(Router);
  private readonly formBuilder = inject(FormBuilder);

  t(key: string): string {
    return this.translation.translate(key);
  }

  showPassword = false;

  /** Google's own button is rendered here, over the page's styled one. */
  @ViewChild('googleButton') private googleButton?: ElementRef<HTMLElement>;

  /** True when a Google client ID was built in, so the button is offered. */
  readonly googleConfigured = GOOGLE_SIGN_IN_CONFIGURED;

  /** True while Google's popup is open or its token is being exchanged. */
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
   * Puts Google's sign-in button on the page.
   *
   * Google draws its own button so the click opens its account popup the way
   * Google expects; it sits transparently over the page's styled button.
   */
  ngAfterViewInit(): void {
    const container = this.googleButton?.nativeElement;

    if (!container) {
      return;
    }

    this.googleSignIn
      .mountButton(
        container,
        (idToken) => void this.completeGoogleSignIn(idToken),
        (error) => this.failGoogleSignIn(error),
      )
      .catch((error: unknown) => this.failGoogleSignIn(error));
  }

  /** Google's popup is about to open, so the button says it is working. */
  onGoogleClick(): void {
    if (this.submitting() || this.googleBusy()) {
      return;
    }

    this.errorMessage.set('');
    this.googleBusy.set(true);

    // Closing Google's popup without picking an account calls nothing back, so
    // the working state clears itself rather than staying on screen.
    setTimeout(() => this.googleBusy.set(false), 60000);
  }

  /**
   * Finishes a Google sign-in: the ID token goes to the backend, which verifies
   * it and answers with this app's own session.
   */
  private async completeGoogleSignIn(idToken: string): Promise<void> {
    this.googleBusy.set(true);

    try {
      await firstValueFrom(this.auth.loginWithGoogle(idToken));
      await this.router.navigateByUrl('/dashboard');
    } catch (error: unknown) {
      this.errorMessage.set(this.describeGoogle(error));
    } finally {
      this.googleBusy.set(false);
    }
  }

  private failGoogleSignIn(error: unknown): void {
    this.googleBusy.set(false);
    this.errorMessage.set(this.describeGoogle(error));
  }

  /**
   * The backend's own words when it gave any, so a refused Google sign-in says
   * why, and the app's translated line when it did not.
   *
   * The password form below deliberately keeps its own text; this one shows the
   * server's message because a Google refusal has no wording of ours that can
   * explain it.
   */
  private describeGoogle(error: unknown): string {
    if (error instanceof GoogleSignInError && error.reason === 'not-configured') {
      return this.t('authGoogleUnavailable');
    }

    if (error instanceof AuthError) {
      if (error.status === 0) {
        return this.t('authLoginOffline');
      }

      const message = error.message.trim();

      // The generic fallback means the backend said nothing useful.
      if (message && message !== FALLBACK_ERROR_MESSAGE) {
        return message;
      }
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
