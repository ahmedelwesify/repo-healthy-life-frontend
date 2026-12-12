import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/** One food the account has for a day, exactly as the backend documents it. */
export interface ServerFoodLogEntry {
  id: number;
  date: string | null;
  meal: string | null;
  foodId: number | null;
  name: string | null;
  grams: number | null;
  calories: number | null;
}

/**
 * Body of POST /api/food-log.
 *
 * The backend's meal values are lowercase, its grams run 1 to 5000 and its
 * calories 0 to 20000. It stores no protein, carbs or fat, so those stay in the
 * app's own log and are never sent.
 */
export interface SaveFoodLogEntry {
  date: string;
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  foodId: number | null;
  name: string;
  grams: number;
  calories: number;
}

/**
 * The reader's food log on the account.
 *
 * The backend lists a day's foods, takes a new one and deletes one. It stores
 * no protein, carbs or fat, so those stay in the app's own log.
 */
@Injectable({ providedIn: 'root' })
export class FoodLogService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  /** The foods the account holds for the local day that contains `day`. */
  async forDay(day: Date): Promise<ServerFoodLogEntry[] | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    const from = this.dayKey(day);
    const to = this.dayKey(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1));

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/food-log`, {
          params: new HttpParams().set('from', from).set('to', to),
        }),
      );
      const value = this.unwrap(response);

      return Array.isArray(value) ? (value as ServerFoodLogEntry[]) : null;
    } catch {
      return null;
    }
  }

  /** Saves one food to the account. Null when the account did not take it. */
  async save(entry: SaveFoodLogEntry): Promise<ServerFoodLogEntry | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.post<unknown>(`${this.apiBase}/api/food-log`, entry),
      );
      const value = this.unwrap(response);

      return value && typeof value === 'object' ? (value as ServerFoodLogEntry) : null;
    } catch {
      return null;
    }
  }

  /**
   * Deletes one food from the account. True when the account deleted it.
   *
   * The backend answers with its usual envelope, so a 200 that carries a
   * failure is not a delete.
   */
  async remove(id: number): Promise<boolean> {
    if (!this.auth.getToken()) {
      return false;
    }

    try {
      const response = await firstValueFrom(
        this.http.delete<unknown>(`${this.apiBase}/api/food-log/${id}`),
      );

      if (response && typeof response === 'object' && !Array.isArray(response)) {
        const record = response as Record<string, unknown>;

        if (record['succeeded'] === false) {
          return false;
        }
      }

      return true;
    } catch {
      return false;
    }
  }

  /** `YYYY-MM-DD` in the reader's own timezone, which is the day they see. */
  private dayKey(date: Date): string {
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');

    return `${date.getFullYear()}-${month}-${day}`;
  }

  private unwrap(response: unknown): unknown {
    if (response && typeof response === 'object' && !Array.isArray(response)) {
      const record = response as Record<string, unknown>;

      if ('data' in record && ('succeeded' in record || 'message' in record)) {
        return record['data'];
      }
    }

    return response;
  }
}
