import { HlIcon } from '../../shared/hl-icon';
import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthError, AuthService } from '../../services/auth.service';
import { RegistrationCredentials } from '../../services/registration-credentials';
import { TranslationService } from '../../services/translation.service';

const passwordMatchValidator: ValidatorFn = (
  control: AbstractControl
): ValidationErrors | null => {
  const password = control.get('password')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!password || !confirmPassword) {
    return null;
  }

  return password === confirmPassword
    ? null
    : { passwordMismatch: true };
};

const notFutureDateValidator: ValidatorFn = (
  control: AbstractControl
): ValidationErrors | null => {
  const value = control.value;

  if (!value) {
    return null;
  }

  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { invalidDate: true };
  }

  // Parse the date as a local calendar date to avoid UTC/time-zone shifts.
  const [year, month, day] = value.split('-').map(Number);
  const selectedDate = new Date(year, month - 1, day);
  const isRealDate =
    selectedDate.getFullYear() === year &&
    selectedDate.getMonth() === month - 1 &&
    selectedDate.getDate() === day;

  if (!isRealDate) {
    return { invalidDate: true };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return selectedDate > today ? { futureDate: true } : null;
};

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [RouterLink, ReactiveFormsModule, HlIcon],
  templateUrl: './register.html',
  styleUrl: './register.css',
})
export class Register {
  private readonly translation = inject(TranslationService);
  private readonly auth = inject(AuthService);
  private readonly credentials = inject(RegistrationCredentials);

  t(key: string): string {
    return this.translation.translate(key);
  }

  today = this.getLocalDateString();

  submitted = false;

  /** True while the register request is in flight. */
  readonly submitting = signal(false);

  /** The backend's message (or a translated one) when registration fails. */
  readonly errorMessage = signal('');
  showPassword = false;
  showConfirmPassword = false;

  registerForm: FormGroup;

  constructor(
    private fb: FormBuilder,
    private router: Router
  ) {
    this.registerForm = this.fb.group(
      {
        firstName: [
          '',
          [
            Validators.required,
            Validators.pattern(/\S+/),
          ],
        ],
        lastName: [
          '',
          [
            Validators.required,
            Validators.pattern(/\S+/),
          ],
        ],
        dateOfBirth: [
          '',
          [
            Validators.required,
            notFutureDateValidator,
          ],
        ],
        phone: [
          '',
          [
            Validators.required,
            Validators.pattern(/^\+?[0-9\s()-]{7,20}$/),
          ],
        ],
        email: [
          '',
          [
            Validators.required,
            Validators.email,
          ],
        ],
        password: [
          '',
          [
            Validators.required,
            Validators.minLength(8),
            Validators.pattern(/^(?=.*[A-Z])(?=.*[^A-Za-z0-9\s]).{8,}$/),
          ],
        ],
        confirmPassword: [
          '',
          Validators.required,
        ],
      },
      {
        validators: passwordMatchValidator,
      }
    );
  }

  get f() {
    return this.registerForm.controls;
  }

  private getLocalDateString(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  onSubmit(): void {
    if (this.submitting()) {
      return;
    }

    this.errorMessage.set('');
    this.submitted = true;
    this.registerForm.markAllAsTouched();
    this.registerForm.updateValueAndValidity();

    if (this.registerForm.invalid) {
      console.warn(
        'Registration form has invalid fields:',
        Object.entries(this.registerForm.controls)
          .filter(([, control]) => control.invalid)
          .map(([name, control]) => ({
            field: name,
            value: name === 'password' || name === 'confirmPassword'
              ? '[hidden]'
              : control.value,
            errors: control.errors,
          })),
        'Form-level errors:',
        this.registerForm.errors
      );
      return;
    }

    const formValue = this.registerForm.getRawValue();

    const email = String(formValue.email).trim();

    // Keep the non-secret details the Complete Profile page reads.
    // Never store passwords in localStorage.
    const registrationData = {
      firstName: String(formValue.firstName).trim(),
      lastName: String(formValue.lastName).trim(),
      dateOfBirth: String(formValue.dateOfBirth),
      phone: String(formValue.phone).trim(),
      email,
    };

    this.submitting.set(true);

    this.auth
      .register({
        firstName: registrationData.firstName,
        lastName: registrationData.lastName,
        // The date input gives yyyy-MM-dd; the API field is a date-time.
        dateOfBirth: `${registrationData.dateOfBirth}T00:00:00.000Z`,
        phoneNumber: registrationData.phone.replace(/[\s()-]/g, ''),
        email,
        password: String(formValue.password),
        confirmPassword: String(formValue.confirmPassword),
      })
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: () => {
          localStorage.setItem('healthyLifeRegistration', JSON.stringify(registrationData));
          this.auth.setPendingVerificationEmail(email);
          // Memory only: lets the verify page sign the user in. Never stored.
          this.credentials.hold(email, String(formValue.password));
          void this.router.navigate(['/verify-email']);
        },
        error: (error: unknown) => this.errorMessage.set(this.describe(error)),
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

    return this.t('authRegisterFailed');
  }
}
