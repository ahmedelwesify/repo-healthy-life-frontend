import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/** One food the account holds for a day, with the macros it worked out. */
export interface ServerNutritionEntry {
  id: number;
  foodId: number;
  foodName: string | null;
  foodNameAr: string | null;
  mealType: string | null;
  mealTypeId: number | null;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  /** "yyyy-MM-dd" in the reader's own timezone. */
  date: string | null;
  eatenAt: string | null;
}

/** Body of POST /api/nutrition/entries. */
export interface SaveNutritionEntry {
  /** A FoodItems row, so only a food picked from the search can be sent. */
  foodId: number;
  grams: number;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  eatenAt?: string;
}

/**
 * The reader's food intake on the account.
 *
 * This is the store the backend totals from: the day summary, the weekly
 * figures, the dashboard and analytics all count these entries and carry their
 * protein, carbs and fat. A food with no FoodItems row (a photo estimate, a
 * barcode lookup, a meal-plan item) cannot be sent here and stays in the app.
 */
@Injectable({ providedIn: 'root' })
export class NutritionEntriesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  /** The entries the account holds for one local day. */
  async forDay(day: Date): Promise<ServerNutritionEntry[] | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/nutrition/entries`, {
          params: new HttpParams().set('date', this.dayKey(day)),
        }),
      );
      const value = this.unwrap(response);

      return Array.isArray(value) ? (value as ServerNutritionEntry[]) : null;
    } catch {
      return null;
    }
  }

  /** Saves one entry. Null when the account did not take it. */
  async create(body: SaveNutritionEntry): Promise<ServerNutritionEntry | null> {
    if (!this.auth.getToken()) {
      return null;
    }

    try {
      const response = await firstValueFrom(
        this.http.post<unknown>(`${this.apiBase}/api/nutrition/entries`, body),
      );
      const value = this.unwrap(response);

      return value && typeof value === 'object' ? (value as ServerNutritionEntry) : null;
    } catch {
      return null;
    }
  }

  /** Deletes one entry. True when the account deleted it. */
  async remove(id: number): Promise<boolean> {
    if (!this.auth.getToken()) {
      return false;
    }

    try {
      const response = await firstValueFrom(
        this.http.delete<unknown>(`${this.apiBase}/api/nutrition/entries/${id}`),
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

      if (record['succeeded'] === false) {
        throw new Error('Nutrition request failed');
      }

      if ('data' in record) {
        return record['data'];
      }
    }

    return response;
  }
}
