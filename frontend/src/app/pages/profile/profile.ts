import { HlIcon } from '../../shared/hl-icon';
import { HttpClient } from '@angular/common/http';
import { catchError, of, switchMap } from 'rxjs';
import { WeightService } from '../../services/weight.service';
import { DailyMetricsService } from '../../services/daily-metrics.service';

import { AuthError, AuthService } from '../../services/auth.service';
import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslationService } from '../../services/translation.service';
import { API_BASE } from '../../config/app-config';
import { trackByIdentity } from '../../shared/track-by';

interface RegistrationData {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  dateOfBirth?: string;
}

interface ProfileData {
  dateOfBirth: string;
  gender: number | '';
  heightCm: number | null;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
  activityLevel: number | '';
  goal: number | '';
  waterGoal: number;
  sleepGoal: number;
  profileImage: string;
}

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './profile.html',
  styleUrl: './profile.css',
})
export class Profile implements OnInit {
  /** Keeps list rows stable when the data changes. */
  readonly trackByIdentity = trackByIdentity;

  private readonly registrationKey = 'healthyLifeRegistration';
  private readonly profileKey = 'healthyLifeProfile';
  private readonly goalsKey = 'healthyLifeGoals';
  private readonly localOverridesKey = 'healthyLifeProfileLocalOverrides';
  private serverWaterGoalLiters: number | null = null;
  private readonly apiBase = API_BASE;

  isEditing = false;
  isLoading = false;
  isSaving = false;
  message = '';
  messageType: 'success' | 'error' = 'success';

  registration: RegistrationData = {};
  profile: ProfileData = this.getDefaultProfile();

  private originalRegistration: RegistrationData = {};
  private originalProfile: ProfileData = this.getDefaultProfile();

  get genderOptions() {
    return [
      { label: this.t('profileMale'), value: 1 },
      { label: this.t('profileFemale'), value: 2 },
    ];
  }

  get activityLevels() {
    return [
      { label: this.t('profileActivitySedentary'), value: 1 },
      { label: this.t('profileActivityLight'), value: 2 },
      { label: this.t('profileActivityModerate'), value: 3 },
      { label: this.t('profileActivityVery'), value: 4 },
      { label: this.t('profileActivityExtra'), value: 5 },
    ];
  }

  get goals() {
    return [
      { label: this.t('profileGoalLose'), value: 1 },
      { label: this.t('profileGoalMaintain'), value: 2 },
      { label: this.t('profileGoalGain'), value: 3 },
    ];
  }

  constructor(
    private router: Router,
    private translation: TranslationService,
    private http: HttpClient,
    private auth: AuthService,
    private cdr: ChangeDetectorRef,
    private weight: WeightService,
    private metrics: DailyMetricsService,
  ) {}

  t(key: string): string {
    return this.translation.translate(key);
  }

  ngOnInit(): void {
    this.loadLocalData();
    this.saveOriginalData();
    this.loadProfileFromApi();
  }

  private loadProfileFromApi(): void {
    this.isLoading = true;
    this.http.get<unknown>(`${this.apiBase}/api/Profile`).subscribe({
      next: (response) => {
        try {
          const payload = this.unwrapProfileResponse(response);
          this.applyApiProfile(payload);
          this.saveOriginalData();
        } catch {
          // The request itself answered, so this is not a load failure: a field
          // the page cannot read stays empty and the rest of the profile shows.
        }
        this.isLoading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.setMessage(this.getApiErrorMessage(error), 'error');
        this.isLoading = false;
        this.cdr.markForCheck();
      },
    });
  }

  private unwrapProfileResponse(response: unknown): Record<string, unknown> {
    if (!response || typeof response !== 'object' || Array.isArray(response))
      throw new Error('Invalid profile');
    const root = response as Record<string, unknown>;
    if (root['succeeded'] === false || root['Succeeded'] === false) {
      throw new AuthError(
        typeof root['message'] === 'string' ? root['message'] : this.t('profileErrorLoad'),
        null,
      );
    }
    const data = root['data'] ?? root['Data'] ?? response;
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new Error('Invalid profile');
    return data as Record<string, unknown>;
  }

  private applyApiProfile(data: Record<string, unknown>): void {
    const genderMap: Record<string, number> = { Male: 1, Female: 2 };
    const activityMap: Record<string, number> = {
      Sedentary: 1,
      LightlyActive: 2,
      ModeratelyActive: 3,
      VeryActive: 4,
      ExtraActive: 5,
    };
    const goalMap: Record<string, number> = { WeightLoss: 1, Maintenance: 2, WeightGain: 3 };
    // The API may send the enum as its name or as its number; accept both, in any letter case.
    const enumValue = (raw: unknown, map: Record<string, number>): number | undefined => {
      const asNumber = Number(raw);
      if (typeof raw !== 'boolean' && raw !== null && raw !== '' && Number.isInteger(asNumber) && Object.values(map).includes(asNumber)) {
        return asNumber;
      }
      const key = Object.keys(map).find((name) => name.toLowerCase() === String(raw ?? '').trim().toLowerCase());
      return key ? map[key] : undefined;
    };
    const gender = enumValue(data['gender'], genderMap);
    const activityLevel = enumValue(data['activityLevel'], activityMap);
    const goal = enumValue(data['goal'], goalMap);
    const waterGoalMl = Number(data['dailyWaterGoalMl']);
    this.serverWaterGoalLiters =
      Number.isFinite(waterGoalMl) && waterGoalMl > 0 ? waterGoalMl / 1000 : null;
    const heightCm = this.numberOrNull(data['heightCm']);
    const currentWeightKg = this.numberOrNull(data['currentWeightKg']);
    const targetWeightKg = this.numberOrNull(data['targetWeightKg']);
    const dateOfBirth =
      this.readDateOfBirth(data['birthDate']) || this.readDateOfBirth(data['dateOfBirth']);
    // Every field stands on its own: a brand-new account answers 0 for the
    // enums and 0.0 for the numbers, and one unset field must not blank the
    // whole page. Whatever the server could not give keeps the value already
    // on the page.
    this.profile = {
      ...this.profile,
      heightCm: heightCm !== null && heightCm > 0 ? heightCm : this.profile.heightCm,
      currentWeightKg:
        currentWeightKg !== null && currentWeightKg > 0
          ? currentWeightKg
          : this.profile.currentWeightKg,
      targetWeightKg:
        targetWeightKg !== null && targetWeightKg > 0
          ? targetWeightKg
          : this.profile.targetWeightKg,
      gender: gender ?? this.profile.gender,
      activityLevel: activityLevel ?? this.profile.activityLevel,
      goal: goal ?? this.profile.goal,
      waterGoal: this.serverWaterGoalLiters ?? this.profile.waterGoal,
      dateOfBirth: dateOfBirth || this.profile.dateOfBirth,
    };
    // The API exposes a combined fullName; edits remain local because PUT has no name fields.
    const fullName = this.asString(data['fullName']);
    const nameParts = fullName.split(/\s+/).filter(Boolean);
    if (nameParts.length) {
      this.registration.firstName = nameParts.shift();
      this.registration.lastName = nameParts.join(' ');
    }
    this.registration.email = this.asString(data['email']) || this.registration.email;
    if ('phoneNumber' in data) this.registration.phone = this.asString(data['phoneNumber']) || undefined;
    this.registration.dateOfBirth = this.profile.dateOfBirth;
    this.applyLocalOnlyOverrides();
    this.persistLocalProfileCache();
    if (this.serverWaterGoalLiters !== null) {
      localStorage.setItem(
        this.goalsKey,
        JSON.stringify({
          sleepGoal: this.profile.sleepGoal,
          waterGoal: this.serverWaterGoalLiters,
        }),
      );
    }
  }

  /** A number the server sent, or null when it is missing or not a number. */
  private numberOrNull(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  /** The server's date as yyyy-MM-dd, or '' when it is missing or will not parse. */
  private readDateOfBirth(value: unknown): string {
    const day = this.asString(value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
    return Number.isFinite(Date.parse(day)) ? day : '';
  }

  private asString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  private applyLocalOnlyOverrides(): void {
    try {
      const raw = localStorage.getItem(this.localOverridesKey);
      if (!raw) return;
      const overrides = JSON.parse(raw) as Partial<RegistrationData>;
      this.registration = { ...this.registration, ...overrides, phone: this.registration.phone };
      this.profile.dateOfBirth = overrides.dateOfBirth ?? this.profile.dateOfBirth;
    } catch {
      // Ignore malformed optional local-only overrides; server fields still load.
    }
  }

  private persistLocalProfileCache(): void {
    try {
      localStorage.setItem(this.registrationKey, JSON.stringify(this.registration));
      localStorage.setItem(this.profileKey, JSON.stringify(this.profile));
    } catch {
      /* Keep server data in view even if this cache is unavailable. */
    }
  }

  private getApiErrorMessage(error: unknown): string {
    const status = (error as { status?: number } | null)?.status;
    if (status === 400) {
      const body = (error as { error?: Record<string, unknown> } | null)?.error;
      const errors = body?.['error'] ?? body?.['Error'] ?? body?.['errors'] ?? body?.['Errors'];
      if (Array.isArray(errors))
        return errors.filter((item): item is string => typeof item === 'string').join(' ');
      if (errors && typeof errors === 'object') {
        return Object.values(errors)
          .flatMap((item) =>
            Array.isArray(item)
              ? item.filter((value): value is string => typeof value === 'string')
              : [],
          )
          .join(' ');
      }
    }
    return this.t('profileErrorSave');
  }

  get fullName(): string {
    return `${this.registration.firstName ?? ''} ${this.registration.lastName ?? ''}`.trim();
  }

  get initials(): string {
    const name = this.fullName;

    if (!name) {
      return 'U';
    }

    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join('')
      .toUpperCase();
  }

  get genderLabel(): string {
    const value = Number(this.profile.gender);
    return value === 1
      ? this.t('profileMale')
      : value === 2
        ? this.t('profileFemale')
        : this.t('profileNotAdded');
  }

  get activityLevelLabel(): string {
    const keys: Record<number, string> = {
      1: 'profileActivitySedentary',
      2: 'profileActivityLight',
      3: 'profileActivityModerate',
      4: 'profileActivityVery',
      5: 'profileActivityExtra',
    };
    return keys[Number(this.profile.activityLevel)]
      ? this.t(keys[Number(this.profile.activityLevel)])
      : this.t('profileNotAdded');
  }

  get goalLabel(): string {
    const keys: Record<number, string> = {
      1: 'profileGoalLose',
      2: 'profileGoalMaintain',
      3: 'profileGoalGain',
    };
    return keys[Number(this.profile.goal)]
      ? this.t(keys[Number(this.profile.goal)])
      : this.t('profileNotAdded');
  }

  get bmi(): string {
    const height = Number(this.profile.heightCm);
    const weight = Number(this.profile.currentWeightKg);

    if (!height || !weight || height <= 0 || weight <= 0) {
      return this.t('profileBmiUnavailable');
    }

    const heightInMeters = height / 100;
    return (weight / (heightInMeters * heightInMeters)).toFixed(1);
  }

  private getDefaultProfile(): ProfileData {
    return {
      dateOfBirth: '',
      gender: '',
      heightCm: null,
      currentWeightKg: null,
      targetWeightKg: null,
      activityLevel: '',
      goal: '',
      waterGoal: 2.5,
      sleepGoal: 8,
      profileImage: '',
    };
  }

  private loadLocalData(): void {
    try {
      const registrationData = localStorage.getItem(this.registrationKey);

      if (registrationData) {
        this.registration = {
          ...JSON.parse(registrationData),
        };
      }

      // Never show another account's saved name, email or birthday: a stored
      // form only counts when it carries the signed-in account's own email.
      const signedInEmail = this.auth.currentUser()?.email?.trim().toLowerCase();
      const storedEmail = this.registration.email?.trim().toLowerCase();
      if (signedInEmail && storedEmail !== signedInEmail) {
        this.registration = {};
        this.profile = this.getDefaultProfile();
        this.registration.email = this.auth.currentUser()?.email;
      }

      const savedProfile = localStorage.getItem(this.profileKey);

      if (savedProfile) {
        const parsed = JSON.parse(savedProfile);

        this.profile = {
          ...this.getDefaultProfile(),
          ...parsed,

          // Support the field names used by older profile versions.
          heightCm: parsed.heightCm ?? parsed.height ?? null,
          currentWeightKg: parsed.currentWeightKg ?? parsed.weight ?? null,
          targetWeightKg: parsed.targetWeightKg ?? null,
        };

        if (this.profile.dateOfBirth && !this.registration.dateOfBirth) {
          this.registration.dateOfBirth = this.profile.dateOfBirth;
        }
      }

      const savedGoals = localStorage.getItem(this.goalsKey);

      if (savedGoals) {
        const goals = JSON.parse(savedGoals);

        this.profile.waterGoal = goals.waterGoal ?? this.profile.waterGoal;

        this.profile.sleepGoal = goals.sleepGoal ?? this.profile.sleepGoal;
      }
    } catch {
      this.setMessage(this.t('profileErrorLoad'), 'error');
    }
  }

  private saveOriginalData(): void {
    this.originalRegistration = { ...this.registration };
    this.originalProfile = { ...this.profile };
  }

  startEditing(): void {
    this.saveOriginalData();
    this.isEditing = true;
    this.message = '';
  }

  cancelEditing(): void {
    this.registration = { ...this.originalRegistration };
    this.profile = { ...this.originalProfile };
    this.isEditing = false;
    this.message = '';
  }

  saveProfile(): void {
    if (this.isSaving || this.isLoading) return;
    if (
      !this.registration.firstName?.trim() ||
      !this.registration.lastName?.trim() ||
      !this.registration.email?.trim()
    ) {
      this.setMessage(this.t('profileErrorRequired'), 'error');
      return;
    }

    if (
      this.profile.heightCm !== null &&
      (Number(this.profile.heightCm) <= 0 || Number(this.profile.heightCm) > 300)
    ) {
      this.setMessage(this.t('profileErrorHeight'), 'error');
      return;
    }

    if (
      this.profile.currentWeightKg !== null &&
      (Number(this.profile.currentWeightKg) <= 0 || Number(this.profile.currentWeightKg) > 500)
    ) {
      this.setMessage(this.t('profileErrorCurrentWeight'), 'error');
      return;
    }

    if (
      this.profile.targetWeightKg !== null &&
      (Number(this.profile.targetWeightKg) <= 0 || Number(this.profile.targetWeightKg) > 500)
    ) {
      this.setMessage(this.t('profileErrorTargetWeight'), 'error');
      return;
    }

    if (
      !Number.isFinite(Number(this.profile.waterGoal)) ||
      Number(this.profile.waterGoal) < 0.5 ||
      Number(this.profile.waterGoal) > 10
    ) {
      this.setMessage(this.t('profileErrorWaterGoal'), 'error');
      return;
    }

    if (
      !Number.isFinite(Number(this.profile.sleepGoal)) ||
      Number(this.profile.sleepGoal) < 1 ||
      Number(this.profile.sleepGoal) > 24
    ) {
      this.setMessage(this.t('profileErrorSleepGoal'), 'error');
      return;
    }

    try {
      this.profile.waterGoal = Number(this.profile.waterGoal);
      this.profile.sleepGoal = Number(this.profile.sleepGoal);

      this.registration.firstName = this.registration.firstName.trim();

      this.registration.lastName = this.registration.lastName.trim();

      this.registration.email = this.registration.email.trim();

      this.profile.heightCm =
        this.profile.heightCm === null || this.profile.heightCm === ('' as unknown as number)
          ? null
          : Number(this.profile.heightCm);

      this.profile.currentWeightKg =
        this.profile.currentWeightKg === null ||
        this.profile.currentWeightKg === ('' as unknown as number)
          ? null
          : Number(this.profile.currentWeightKg);

      this.profile.targetWeightKg =
        this.profile.targetWeightKg === null ||
        this.profile.targetWeightKg === ('' as unknown as number)
          ? null
          : Number(this.profile.targetWeightKg);

      this.profile.gender = this.profile.gender === '' ? '' : Number(this.profile.gender);

      this.profile.activityLevel =
        this.profile.activityLevel === '' ? '' : Number(this.profile.activityLevel);

      this.profile.goal = this.profile.goal === '' ? '' : Number(this.profile.goal);

      this.profile.dateOfBirth = this.registration.dateOfBirth ?? this.profile.dateOfBirth;

      if (
        !this.profile.heightCm ||
        !this.profile.targetWeightKg ||
        !this.profile.gender ||
        !this.profile.activityLevel ||
        !this.profile.goal
      ) {
        this.setMessage(this.t('profileErrorRequired'), 'error');
        return;
      }
      if (this.profile.heightCm < 50 || this.profile.heightCm > 250) {
        this.setMessage(this.t('profileErrorHeight'), 'error');
        return;
      }
      if (this.profile.targetWeightKg < 20 || this.profile.targetWeightKg > 300) {
        this.setMessage(this.t('profileErrorTargetWeight'), 'error');
        return;
      }
      if (
        this.profile.currentWeightKg !== null &&
        (this.profile.currentWeightKg < 20 || this.profile.currentWeightKg > 300)
      ) {
        this.setMessage(this.t('profileErrorCurrentWeight'), 'error');
        return;
      }

      const request = {
        gender: Number(this.profile.gender),
        heightCm: this.profile.heightCm,
        targetWeightKg: this.profile.targetWeightKg,
        currentWeightKg: this.profile.currentWeightKg,
        activityLevel: Number(this.profile.activityLevel),
        goal: Number(this.profile.goal),
      };
      const weightToLog = request.currentWeightKg !== this.originalProfile.currentWeightKg
        ? request.currentWeightKg : null;
      this.isSaving = true;
      this.auth.updateProfile(request).pipe(
        switchMap(() => weightToLog === null ? of(null) : this.weight.logWeight(weightToLog).pipe(
          catchError(() => of(null)),
        )),
      ).subscribe({
        next: (weighIn) => {
          try {
            if (weighIn?.dailyWaterGoalMl && weighIn.dailyWaterGoalMl > 0) {
              this.serverWaterGoalLiters = weighIn.dailyWaterGoalMl / 1000;
            }
            this.metrics.invalidate();
            if (this.serverWaterGoalLiters !== null)
              this.profile.waterGoal = this.serverWaterGoalLiters;
            this.persistLocalProfileCache();
            localStorage.setItem(this.registrationKey, JSON.stringify(this.registration));
            localStorage.setItem(
              this.localOverridesKey,
              JSON.stringify({
                firstName: this.registration.firstName,
                lastName: this.registration.lastName,
                email: this.registration.email,
                dateOfBirth: this.registration.dateOfBirth,
              }),
            );
            localStorage.setItem(
              this.goalsKey,
              JSON.stringify({
                waterGoal: this.serverWaterGoalLiters ?? this.profile.waterGoal,
                sleepGoal: this.profile.sleepGoal,
              }),
            );
            this.saveOriginalData();
            this.isEditing = false;
            if (weightToLog !== null && !weighIn) {
              this.setMessage(this.t('profileWeightLogUnconfirmed'), 'error');
            } else {
              this.setMessage(this.t('profileSaved'), 'success');
            }
          } catch {
            this.setMessage(this.t('profileErrorSave'), 'error');
          }
          this.isSaving = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.setMessage(
            error instanceof AuthError && error.message
              ? error.message
              : this.getApiErrorMessage(error),
            'error',
          );
          this.isSaving = false;
          this.cdr.markForCheck();
        },
      });
    } catch {
      this.setMessage(this.t('profileErrorSave'), 'error');
    }
  }

  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    if (!file.type.startsWith('image/')) {
      this.setMessage(this.t('profileErrorImageType'), 'error');
      input.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      this.setMessage(this.t('profileErrorImageSize'), 'error');
      input.value = '';
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      this.profile.profileImage = String(reader.result ?? '');
      this.setMessage(this.t('profileImageSelected'), 'success');
    };

    reader.onerror = () => {
      this.setMessage(this.t('profileErrorImageRead'), 'error');
    };

    reader.readAsDataURL(file);
    input.value = '';
  }

  removeImage(): void {
    this.profile.profileImage = '';
    this.setMessage(this.t('profileImageRemoved'), 'success');
  }

  logout(): void {
    // The backend is told while the stored token is still there, then the
    // session is cleared, otherwise the app stays signed in and every page
    // keeps loading the user's data.
    this.auth.signOut();
    void this.router.navigate(['/login']);
  }

  private setMessage(message: string, type: 'success' | 'error'): void {
    this.message = message;
    this.messageType = type;
  }
}
