import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, firstValueFrom, of } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/**
 * Keeps the local profile cache in step with GET /api/Profile.
 *
 * Nutrition, Water, Sleep and Cardio read the profile out of localStorage,
 * which was only written after the user opened the Profile page. On a new
 * browser that left them with no profile at all (a "complete your profile"
 * message and a default water goal), so those pages ask this service first.
 *
 * The cache keeps the same shape the pages already read:
 * healthyLifeProfile { dateOfBirth, heightCm, currentWeightKg, targetWeightKg,
 * gender, activityLevel, goal, waterGoal?, sleepGoal? } and healthyLifeGoals
 * { waterGoal, sleepGoal }. Enum values are the numbers the backend uses.
 */
@Injectable({ providedIn: 'root' })
export class ProfileCacheService {
  static readonly PROFILE_KEY = 'healthyLifeProfile';
  static readonly GOALS_KEY = 'healthyLifeGoals';

  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  private loadedFor = '';
  private inFlight: Promise<boolean> | null = null;

  private userId(): string {
    return this.auth.currentUser()?.userId ?? '';
  }

  /** True when the cache holds a profile with the fields the pages need. */
  hasProfile(): boolean {
    return this.readCache() !== null;
  }

  /**
   * Makes sure the cache is filled from the API. Resolves true when a usable
   * profile is cached, false when the read failed or the payload was unusable.
   */
  async ensure(): Promise<boolean> {
    if (this.hasProfile() && this.loadedFor === this.userId()) {
      return true;
    }

    // With no session the API would answer 401, so keep whatever is cached.
    if (!this.auth.getToken()) {
      return this.hasProfile();
    }

    if (!this.inFlight) {
      this.inFlight = this.refresh().finally(() => {
        this.inFlight = null;
      });
    }

    return this.inFlight;
  }

  /** Reads the API and rewrites the cache, keeping local-only fields. */
  async refresh(): Promise<boolean> {
    const response = await firstValueFrom(
      this.http.get<unknown>(`${this.apiBase}/api/Profile`).pipe(catchError(() => of(null))),
    );

    const data = this.profileData(response);
    if (!data) {
      return this.hasProfile();
    }

    const cached = this.readCache() ?? {};
    const gender = this.enumNumber(data['gender'], { male: 1, female: 2 });
    const activityLevel = this.enumNumber(data['activityLevel'], {
      sedentary: 1,
      lightlyactive: 2,
      moderatelyactive: 3,
      veryactive: 4,
      extraactive: 5,
    });
    const goal = this.enumNumber(data['goal'], {
      weightloss: 1,
      maintenance: 2,
      weightgain: 3,
    });

    const heightCm = this.positiveNumber(data['heightCm']);
    const targetWeightKg = this.positiveNumber(data['targetWeightKg']);
    const currentWeightKg = this.optionalNumber(data['currentWeightKg']);
    const birthDate = this.text(data['birthDate']).slice(0, 10);

    if (gender === null || activityLevel === null || goal === null ||
        heightCm === null || targetWeightKg === null) {
      return this.hasProfile();
    }

    // healthyLifeGoals carries sleepGoal, which GET /api/Profile does not
    // return, so it is read first and kept: rewriting that key from the profile
    // payload alone dropped the saved sleep goal on every refresh.
    const goals = this.readCache(ProfileCacheService.GOALS_KEY) ?? {};
    const waterGoalMl = this.optionalNumber(data['dailyWaterGoalMl']);
    const waterGoal = waterGoalMl !== null && waterGoalMl > 0
      ? waterGoalMl / 1000
      : goals['waterGoal'] ?? cached['waterGoal'];

    const profile = {
      ...cached,
      dateOfBirth: birthDate || cached['dateOfBirth'],
      heightCm,
      currentWeightKg,
      targetWeightKg,
      gender,
      activityLevel,
      goal,
      waterGoal,
    };

    this.write(ProfileCacheService.PROFILE_KEY, profile);
    this.write(ProfileCacheService.GOALS_KEY, {
      ...goals,
      sleepGoal: goals['sleepGoal'] ?? cached['sleepGoal'],
      waterGoal,
    });

    this.loadedFor = this.userId();
    return true;
  }

  /**
   * Writes a weigh-in the backend accepted back into the cache.
   *
   * POST /api/weight recalculates the water goal from the new weight, so the
   * cached goal moves with the cached weight: Water and Analytics read both
   * from here, and a stale goal would show yesterday's litres until the next
   * refresh. With no cached profile there is nothing to update, and the next
   * ensure() fills it from the API anyway.
   */
  applyWeightLog(weightKg: number, dailyWaterGoalMl: number | null): void {
    const cached = this.readCache();
    if (!cached) {
      return;
    }

    const waterGoal = dailyWaterGoalMl !== null && dailyWaterGoalMl > 0
      ? dailyWaterGoalMl / 1000
      : cached['waterGoal'];

    this.write(ProfileCacheService.PROFILE_KEY, { ...cached, currentWeightKg: weightKg, waterGoal });

    const goals = this.readCache(ProfileCacheService.GOALS_KEY) ?? {};
    this.write(ProfileCacheService.GOALS_KEY, { ...goals, waterGoal });
  }

  // ---------- Payload helpers ----------

  private profileData(response: unknown): Record<string, unknown> | null {
    if (!response || typeof response !== 'object' || Array.isArray(response)) return null;

    const root = response as Record<string, unknown>;
    if (root['succeeded'] === false || root['Succeeded'] === false) return null;

    const data = root['data'] ?? root['Data'] ?? response;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

    return data as Record<string, unknown>;
  }

  private enumNumber(value: unknown, map: Record<string, number>): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    const key = String(value ?? '').trim().toLowerCase();
    return map[key] ?? null;
  }

  private positiveNumber(value: unknown): number | null {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
  }

  private optionalNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  private text(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  // ---------- Cache ----------

  private readCache(key: string = ProfileCacheService.PROFILE_KEY): Record<string, unknown> | null {
    try {
      const saved = localStorage.getItem(key);
      if (!saved) return null;

      const parsed: unknown = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

      return parsed as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // A full or blocked localStorage must not break the page.
    }
  }
}
