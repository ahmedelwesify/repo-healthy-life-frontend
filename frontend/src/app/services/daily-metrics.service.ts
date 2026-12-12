import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, firstValueFrom, map, of } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/** Water and sleep totals per calendar day, read from the backend. */
export interface DailyMetricsSnapshot {
  /** Local YYYY-MM-DD key to millilitres of water. */
  waterByDate: Map<string, number>;
  waterGoalMl?: number;
  /** Local YYYY-MM-DD key to hours of sleep, or null when that day has no record. */
  sleepByDate: Map<string, number | null>;
  /** Local YYYY-MM-DD key to minutes of cardio. */
  cardioByDate: Map<string, number>;
  /** Local YYYY-MM-DD key to calories the account holds for that day. */
  nutritionByDate: Map<string, number>;
  /** True when the water endpoints answered, false when the reads failed. */
  loadedWater: boolean;
  /** True when the water reads answered 400: the profile has no weight yet. */
  waterNeedsProfile?: boolean;
  /** True when the sleep endpoint answered, false when the read failed. */
  loadedSleep: boolean;
  /** True when the cardio endpoint answered, false when the read failed. */
  loadedCardio: boolean;
  /** True when the nutrition weekly endpoint answered, false when it failed. */
  loadedNutrition: boolean;
}

/**
 * Reads the water and sleep totals the backend holds for the signed-in user.
 *
 * Water and sleep are saved on the API, so a page that shows them cannot read
 * them out of localStorage. Dashboard and Analytics use this service instead of
 * the old localStorage keys, which nothing writes any more.
 *
 * The endpoints return the standard { succeeded, message, error, data }
 * envelope and publish no response schema, so the payload is unwrapped first
 * and the field names are matched case-insensitively against the shapes the
 * Water and Sleep pages already parse.
 */
@Injectable({ providedIn: 'root' })
export class DailyMetricsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  private snapshot: DailyMetricsSnapshot | null = null;
  private inFlight: Promise<DailyMetricsSnapshot> | null = null;
  /** Whose numbers the cached snapshot holds, so a new sign-in never reuses them. */
  private snapshotUser = '';

  /** Loads the snapshot once and reuses it until `force` is set. */
  load(force = false): Promise<DailyMetricsSnapshot> {
    const userId = this.auth.currentUser()?.userId ?? '';
    if (userId !== this.snapshotUser) {
      this.snapshot = null;
      this.inFlight = null;
      this.snapshotUser = userId;
    }

    if (!force && this.snapshot) {
      return Promise.resolve(this.snapshot);
    }

    // Nothing to read for a visitor with no session: the API would answer 401.
    if (!this.auth.getToken()) {
      return Promise.resolve({
        waterByDate: new Map<string, number>(),
        sleepByDate: new Map<string, number | null>(),
        cardioByDate: new Map<string, number>(),
        nutritionByDate: new Map<string, number>(),
        loadedWater: false,
        loadedSleep: false,
        loadedCardio: false,
        loadedNutrition: false,
      });
    }

    if (!this.inFlight) {
      const requestedFor = userId;
      this.inFlight = this.fetchAll().then((snapshot) => {
        if (requestedFor === this.snapshotUser) {
          this.snapshot = snapshot;
          this.inFlight = null;
        }
        return snapshot;
      });
    }

    return this.inFlight;
  }

  /** Drops the cached snapshot so the next `load` reads the API again. */
  invalidate(): void {
    this.snapshot = null;
  }

  private async fetchAll(): Promise<DailyMetricsSnapshot> {
    const [waterToday, waterWeek, sleepRecords, cardioWeek, nutritionWeek] = await Promise.all([
      this.readStatus(this.http.get<unknown>(`${this.apiBase}/api/Water/today`)),
      this.readStatus(this.http.get<unknown>(`${this.apiBase}/api/Water/weekly`)),
      this.read(this.http.get<unknown>(`${this.apiBase}/api/Sleep`)),
      this.read(this.http.get<unknown>(`${this.apiBase}/api/Cardio/weekly`)),
      this.read(this.http.get<unknown>(`${this.apiBase}/api/nutrition/weekly`)),
    ]);

    const waterByDate = this.parseWater(waterToday.data, waterWeek.data);
    const sleepByDate = this.parseSleep(sleepRecords);
    const water = this.asRecord(this.unwrap(waterToday.data));
    const goal = water ? this.numberField(water, 'dailyGoalMl', 'goalMl') : null;

    return {
      waterByDate,
      waterGoalMl: goal !== null && goal > 0 ? goal : undefined,
      sleepByDate,
      cardioByDate: this.parseCardio(cardioWeek),
      nutritionByDate: this.parseNutrition(nutritionWeek),
      loadedWater: waterToday.data !== null || waterWeek.data !== null,
      waterNeedsProfile: waterToday.status === 400 || waterWeek.status === 400,
      loadedSleep: sleepRecords !== null,
      loadedCardio: cardioWeek !== null,
      loadedNutrition: nutritionWeek !== null,
    };
  }

  private read(request: Observable<unknown>): Promise<unknown | null> {
    return firstValueFrom(request.pipe(catchError(() => of(null))));
  }

  /**
   * Reads a request and keeps the HTTP status, so a 400 (the profile has no
   * weight yet) can be told apart from a failed read: the page asks for the
   * profile instead of reporting a load failure.
   */
  private readStatus(request: Observable<unknown>): Promise<{ data: unknown | null; status: number }> {
    return firstValueFrom(
      request.pipe(
        map((data) => ({ data, status: 200 })),
        catchError((error: unknown) =>
          of({ data: null, status: error instanceof HttpErrorResponse ? error.status : 0 }),
        ),
      ),
    );
  }

  // ---------- Water ----------

  private parseWater(today: unknown, week: unknown): Map<string, number> {
    const byDate = new Map<string, number>();
    const todayKey = this.dateKey(new Date());

    const rows = this.findArray(this.unwrap(week), ['days', 'items', 'records', 'history']);
    for (const row of rows ?? []) {
      const record = this.asRecord(row);
      if (!record) continue;

      const date = this.dayKey(this.field(record, 'date', 'day', 'waterDate'));
      const amount = this.numberField(record, 'totalMl', 'consumedMl', 'amountMl', 'total');
      if (date && amount !== null) {
        byDate.set(date, amount);
      }
    }

    const todayPayload = this.asRecord(this.unwrap(today));
    if (todayPayload) {
      const consumed = this.numberField(todayPayload, 'consumedMl', 'totalMl', 'amountMl');
      if (consumed !== null) {
        byDate.set(todayKey, consumed);
      } else {
        const entries = this.findArray(todayPayload, ['entries', 'items', 'records', 'waterEntries']);
        if (entries) {
          const sum = entries.reduce<number>((total, entry) => {
            const record = this.asRecord(entry);
            const amount = record ? this.numberField(record, 'amountMl', 'amount', 'milliliters') : null;
            return total + (amount ?? 0);
          }, 0);
          byDate.set(todayKey, sum);
        }
      }
    }

    return byDate;
  }

  // ---------- Sleep ----------

  private parseSleep(records: unknown): Map<string, number | null> {
    const byDate = new Map<string, number | null>();
    const rows = this.findArray(this.unwrap(records), ['records', 'items', 'days', 'sleepRecords']);
    if (!rows) return byDate;

    for (const row of rows) {
      const record = this.asRecord(row);
      if (!record) continue;

      const date = this.dayKey(this.field(record, 'sleepDate', 'date'));
      if (!date) continue;

      // A record whose bedtime is still ahead has not happened: not a night of sleep.
      const bedtime = this.field(record, 'bedtime');
      if (typeof bedtime === 'string' && /^\d{1,2}:\d{2}/.test(bedtime)) {
        const start = new Date(`${date}T${bedtime.slice(0, 5).padStart(5, '0')}:00`);
        if (start.getTime() > Date.now()) continue;
      }

      const minutes = this.numberField(record, 'durationMinutes');
      const hours = minutes !== null
        ? minutes / 60
        : this.sleepHours(this.numberField(record, 'duration'));

      if (hours !== null && hours > 0 && hours <= 24) {
        byDate.set(date, hours);
      }
    }

    return byDate;
  }

  /** A bare duration is hours, unless a value that large must be minutes. */
  private sleepHours(value: number | null): number | null {
    if (value === null) return null;
    return value > 24 ? value / 60 : value;
  }

  // ---------- Cardio ----------

  /**
   * Minutes per day from the cardio weekly endpoint.
   *
   * The Cardio page parses the same payload, so the field names here follow it:
   * a list of days, each with a date and a duration in minutes.
   */
  private parseCardio(week: unknown): Map<string, number> {
    const byDate = new Map<string, number>();
    const rows = this.findArray(this.unwrap(week), ['days', 'items', 'records']);
    if (!rows) return byDate;

    for (const row of rows) {
      const record = this.asRecord(row);
      if (!record) continue;

      const date = this.dayKey(this.field(record, 'date', 'day'));
      const minutes = this.numberField(record, 'durationMinutes', 'minutes', 'totalMinutes');
      if (date && minutes !== null && minutes >= 0) {
        byDate.set(date, minutes);
      }
    }

    return byDate;
  }

  // ---------- Nutrition ----------

  /**
   * Calories per day from GET /api/nutrition/weekly: { days: [{ date, calories }] }.
   *
   * A null calories value means the account has no record for that day, so the
   * day is left out of the map instead of being stored as a confident zero. The
   * endpoint counts the meal-plan items marked as eaten; food added by hand in
   * the browser never reaches it, which is why the pages use these numbers only
   * where they have nothing of their own.
   */
  private parseNutrition(week: unknown): Map<string, number> {
    const byDate = new Map<string, number>();
    const rows = this.findArray(this.unwrap(week), ['days', 'items', 'records']);
    if (!rows) return byDate;

    for (const row of rows) {
      const record = this.asRecord(row);
      if (!record) continue;

      const date = this.dayKey(this.field(record, 'date', 'day'));
      const calories = this.numberField(record, 'calories', 'totalCalories', 'kcal');
      if (date && calories !== null && calories > 0) {
        byDate.set(date, calories);
      }
    }

    return byDate;
  }

  // ---------- Payload helpers ----------

  private unwrap(value: unknown): unknown {
    const record = this.asRecord(value);
    if (!record) return value;
    if (record['succeeded'] === false || record['Succeeded'] === false) return null;
    if ('data' in record) return record['data'];
    if ('Data' in record) return record['Data'];
    return value;
  }

  private findArray(value: unknown, keys: string[]): unknown[] | null {
    if (Array.isArray(value)) return value;
    const record = this.asRecord(value);
    if (!record) return null;

    for (const key of keys) {
      const found = record[key];
      if (Array.isArray(found)) return found;
    }

    for (const child of Object.values(record)) {
      if (child && typeof child === 'object') {
        const found = this.findArray(child, keys);
        if (found) return found;
      }
    }

    return null;
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  }

  private field(record: Record<string, unknown>, ...names: string[]): unknown {
    for (const name of names) {
      if (name in record) return record[name];
      const key = Object.keys(record).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
      if (key) return record[key];
    }
    return undefined;
  }

  private numberField(record: Record<string, unknown>, ...names: string[]): number | null {
    const raw = this.field(record, ...names);
    if (raw === null || raw === undefined || raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  /** Normalises a date value to a local YYYY-MM-DD key. */
  private dayKey(value: unknown): string | null {
    if (typeof value !== 'string' || value.trim() === '') return null;
    const candidate = value.trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return candidate;

    const date = new Date(candidate);
    return Number.isNaN(date.getTime()) ? null : this.dateKey(date);
  }

  private dateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
