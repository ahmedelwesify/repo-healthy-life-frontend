import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { API_BASE } from '../config/app-config';

/**
 * One weigh-in, as POST /api/weight answers it.
 *
 * The endpoint does more than store the number: it recalculates the daily water
 * and calorie goals from the new weight and the height in the profile, so the
 * answer carries the goals the rest of the app should now show.
 */
export interface LoggedWeight {
  weightKg: number;
  bmi: number | null;
  dailyWaterGoalMl: number | null;
  dailyCalorieGoal: number | null;
  loggedAt: string | null;
}

@Injectable({ providedIn: 'root' })
export class WeightService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = API_BASE;

  /**
   * Sends one weigh-in. The observable errors when the request fails, and
   * emits null when the backend answered but refused the number.
   */
  logWeight(weightKg: number): Observable<LoggedWeight | null> {
    return this.http
      .post<unknown>(`${this.apiBase}/api/weight`, { weightKg })
      .pipe(map((response) => this.parse(response)));
  }

  /** The answer is { succeeded, message, error, data: {...} }; data holds the numbers. */
  private parse(response: unknown): LoggedWeight | null {
    if (!response || typeof response !== 'object') {
      return null;
    }

    const root = response as Record<string, unknown>;
    if (root['succeeded'] === false || root['Succeeded'] === false) {
      return null;
    }

    const data = (root['data'] ?? root['Data'] ?? null) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') {
      return null;
    }

    const weightKg = Number(data['weightKg']);
    if (!Number.isFinite(weightKg) || weightKg <= 0) {
      return null;
    }

    return {
      weightKg,
      bmi: this.number(data['bmi']),
      dailyWaterGoalMl: this.number(data['dailyWaterGoalMl']),
      dailyCalorieGoal: this.number(data['dailyCalorieGoal']),
      loggedAt: typeof data['loggedAt'] === 'string' ? data['loggedAt'] : null,
    };
  }

  private number(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
}
