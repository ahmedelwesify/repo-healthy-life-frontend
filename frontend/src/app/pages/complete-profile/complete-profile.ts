import { HlIcon } from '../../shared/hl-icon';
import { Component, inject } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { AuthError, AuthService } from '../../services/auth.service';
import { TranslationService } from '../../services/translation.service';

@Component({
  selector: 'app-complete-profile',
  standalone: true,
  imports: [ReactiveFormsModule, HlIcon],
  templateUrl: './complete-profile.html',
  styleUrl: './complete-profile.css',
})
export class CompleteProfile {
  private readonly translation = inject(TranslationService);
  private readonly auth = inject(AuthService);

  t(key: string): string {
    return this.translation.translate(key);
  }

  profileForm: FormGroup;

  readonly activityLevels = [
    { label: 'Sedentary - قليل الحركة', value: 1 },
    { label: 'Lightly Active - خفيف النشاط', value: 2 },
    { label: 'Moderately Active - متوسط النشاط', value: 3 },
    { label: 'Very Active - شديد النشاط', value: 4 },
    { label: 'Extra Active - رياضي', value: 5 },
  ];

  readonly goals = [
    { label: 'Weight Loss - تخسيس', value: 1 },
    { label: 'Maintenance - تثبيت الوزن', value: 2 },
    { label: 'Weight Gain - زيادة الوزن', value: 3 },
  ];

  constructor(
    private fb: FormBuilder,
    private router: Router
  ) {
    this.profileForm = this.fb.group({
      heightCm: [
        '',
        [Validators.required, Validators.min(1), Validators.max(300)],
      ],
      currentWeightKg: [
        '',
        [Validators.required, Validators.min(1), Validators.max(500)],
      ],
      targetWeightKg: [
        '',
        [Validators.required, Validators.min(1), Validators.max(500)],
      ],
      gender: ['', [Validators.required, Validators.pattern(/^[12]$/)]],
      activityLevel: [
        '',
        [Validators.required, Validators.min(1), Validators.max(5)],
      ],
      goal: [
        '',
        [Validators.required, Validators.min(1), Validators.max(3)],
      ],
    });
  }

  submitError = '';
  isSubmitting = false;
  showRegisterLink = false;

  goToRegister(): void {
    this.router.navigate(['/register']);
  }

  onSubmit(): void {
    this.submitError = '';
    this.showRegisterLink = false;
    this.profileForm.markAllAsTouched();

    if (this.profileForm.invalid) {
      return;
    }

    const registrationData = localStorage.getItem(
      'healthyLifeRegistration'
    );

    if (!registrationData) {
      this.submitError = this.t('cpAlert1');
      this.showRegisterLink = true;
      return;
    }

    let registration: { dateOfBirth?: unknown };

    try {
      registration = JSON.parse(registrationData);
    } catch {
      this.submitError = this.t('cpAlert2');
      this.showRegisterLink = true;
      return;
    }

    const dateOfBirth = this.normalizeBirthDate(registration.dateOfBirth);

    if (!dateOfBirth) {
      this.submitError = this.t('cpAlert3');
      this.showRegisterLink = true;
      return;
    }

    const formValue = this.profileForm.getRawValue();

    const profileData = {
      dateOfBirth,
      gender: Number(formValue.gender),
      heightCm: Number(formValue.heightCm),
      targetWeightKg: Number(formValue.targetWeightKg),
      currentWeightKg: Number(formValue.currentWeightKg),
      activityLevel: Number(formValue.activityLevel),
      goal: Number(formValue.goal),
    };
    const request = {
      gender: profileData.gender,
      heightCm: profileData.heightCm,
      targetWeightKg: profileData.targetWeightKg,
      activityLevel: profileData.activityLevel,
      goal: profileData.goal,
      currentWeightKg: profileData.currentWeightKg,
    };

    this.isSubmitting = true;
    this.auth.updateProfile(request).subscribe({
      next: () => {
        localStorage.setItem('healthyLifeProfile', JSON.stringify(profileData));
        this.isSubmitting = false;
        this.router.navigate(['/dashboard']);
      },
      error: (error: unknown) => {
        this.isSubmitting = false;
        if (error instanceof AuthError && error.status === 0) {
          this.submitError = this.t('authLoginOffline');
        } else if (error instanceof AuthError && error.message) {
          this.submitError = error.message;
        } else {
          this.submitError = this.t('profileErrorSave');
        }
      },
    });
  }

  /**
   * Accepts a valid date in YYYY-MM-DD format, and also safely normalizes
   * common ISO date-time values. It rejects impossible and future dates.
   */
  private normalizeBirthDate(value: unknown): string | null {
    if (typeof value !== 'string' || value.trim() === '') {
      return null;
    }

    const candidate = value.trim();

    // Native HTML date inputs normally produce YYYY-MM-DD.
    const dateOnlyMatch = candidate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    // Also accept an ISO date-time string if an earlier version saved one.
    const isoDateTimeMatch = candidate.match(
      /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/
    );

    const normalized = dateOnlyMatch
      ? candidate
      : isoDateTimeMatch
        ? isoDateTimeMatch[1]
        : null;

    if (!normalized) {
      return null;
    }

    const [year, month, day] = normalized.split('-').map(Number);
    const parsedDate = new Date(year, month - 1, day);

    const isRealDate =
      parsedDate.getFullYear() === year &&
      parsedDate.getMonth() === month - 1 &&
      parsedDate.getDate() === day;

    if (!isRealDate) {
      return null;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (parsedDate > today) {
      return null;
    }

    return normalized;
  }
}
