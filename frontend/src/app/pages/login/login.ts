import { HlIcon } from '../../shared/hl-icon';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';

import { AuthError, AuthService } from '../../services/auth.service';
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
  private readonly router = inject(Router);
  private readonly formBuilder = inject(FormBuilder);

  t(key: string): string {
    return this.translation.translate(key);
  }

  showPassword = false;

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
