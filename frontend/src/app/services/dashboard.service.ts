import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { AuthService } from './auth.service';

/**
 * The Dashboard payload, exactly as the backend team documents it in
 * Dashboard_API_Guide_AR.pdf: one GET /api/dashboard returns every card and
 * both weekly charts.
 *
 * The guide's units are kept as they arrive and converted where they are shown:
 * water in millilitres (divided by 1000 for litres), sleep and cardio in
 * minutes, food in calories and grams.
 */

/** One line of Today's Meals: a single food the user marked as eaten today. */
export interface DashboardMeal {
  foodName: string;
  mealType: string;
  calories: number | null;
}

export interface DashboardNutrition {
  targetCalories: number | null;
  consumedCalories: number;
  entriesCount: number;
  proteinConsumed: number;
  carbsConsumed: number;
  fatConsumed: number;
  proteinTarget: number | null;
  carbsTarget: number | null;
  fatTarget: number | null;
  proteinPercent: number | null;
  carbsPercent: number | null;
  fatPercent: number | null;
  meals: DashboardMeal[];
}

export interface DashboardWater {
  entriesCount: number;
  /** The goal the server computed (weight x 35, 1500 to 4000 ml). */
  dailyGoalMl: number | null;
  consumedMl: number;
  remainingMl: number | null;
  /** Can pass 100: the bar is clamped, the number is shown as it arrives. */
  percentCompleted: number | null;
}

export interface DashboardCardio {
  isDone: boolean;
  /** null when there is no session today. */
  durationMinutes: number | null;
}

export interface DashboardSleep {
  hasRecord: boolean;
  sleepDate: string | null;
  /** null when the user has no recent record. */
  durationMinutes: number | null;
  goalMinutes: number | null;
  /** Can pass 100: the bar is clamped, the number is shown as it arrives. */
  goalPercent: number | null;
}

/** One column of the weekly charts. A day with no data keeps a null. */
export interface DashboardWeekDay {
  /** "yyyy-MM-dd", Egypt time, as the server sends it. Never converted. */
  date: string;
  calories: number | null;
  waterMl: number;
  cardioMinutes: number | null;
}

export interface DashboardWeekly {
  /** Last 7 days, oldest first, today last. */
  days: DashboardWeekDay[];
  caloriesTotal: number;
  waterTotalMl: number;
  cardioTotalMinutes: number;
  dailyGoalMl: number | null;
}

export interface DashboardData {
  /** Today's date on the server, "yyyy-MM-dd", Egypt time. */
  date: string;
  nutrition: DashboardNutrition;
  water: DashboardWater;
  cardio: DashboardCardio;
  sleep: DashboardSleep;
  weekly: DashboardWeekly;
}

export interface DashboardResult {
  data: DashboardData | null;
  /** The message the backend sent with a failure, when it sent one. */
  message: string | null;
  /** True when the backend answered 400: the profile has no goals yet. */
  profileIncomplete: boolean;
}

/**
 * Reads the whole Dashboard in one request.
 *
 * Nothing is cached: every log happens on another page (Water, Sleep, Cardio,
 * Nutrition), so the guide asks for a fresh GET /api/dashboard each time the
 * user comes back to the Dashboard.
 */
@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = API_BASE;

  async load(): Promise<DashboardResult> {
    // Nothing to read for a visitor with no session: the API would answer 401,
    // and the interceptor would already have ended the session.
    if (!this.auth.getToken()) {
      return { data: null, message: null, profileIncomplete: false };
    }

    try {
      const response = await firstValueFrom(
        this.http.get<unknown>(`${this.apiBase}/api/dashboard`),
      );

      const envelope = this.asRecord(response);

      // A refusal inside a 200 body: { succeeded: false, message, error, data }.
      if (envelope && this.flag(envelope, 'succeeded') === false) {
        return {
          data: null,
          message: this.text(this.field(envelope, 'message')) || null,
          profileIncomplete: false,
        };
      }

      const payload = this.asRecord(this.unwrap(response));
      if (!payload) {
        return { data: null, message: null, profileIncomplete: false };
      }

      return { data: this.parse(payload), message: null, profileIncomplete: false };
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;

      return {
        data: null,
        message: this.errorMessage(error),
        // 400 is the guide's "complete your profile first" answer.
        profileIncomplete: status === 400,
      };
    }
  }

  // ---------- Payload ----------

  private parse(payload: Record<string, unknown>): DashboardData {
    const nutrition = this.asRecord(this.field(payload, 'nutrition'));
    const water = this.asRecord(this.field(payload, 'water'));
    const cardio = this.asRecord(this.field(payload, 'cardio'));
    const sleep = this.asRecord(this.field(payload, 'sleep'));

    return {
      date: this.text(this.field(payload, 'date')),
      nutrition: {
        targetCalories: this.number(nutrition, 'targetCalories'),
        consumedCalories: this.number(nutrition, 'consumedCalories') ?? 0,
        entriesCount: this.number(nutrition, 'entriesCount') ?? 0,
        proteinConsumed: this.number(nutrition, 'proteinConsumed') ?? 0,
        carbsConsumed: this.number(nutrition, 'carbsConsumed') ?? 0,
        fatConsumed: this.number(nutrition, 'fatConsumed') ?? 0,
        proteinTarget: this.number(nutrition, 'proteinTarget'),
        carbsTarget: this.number(nutrition, 'carbsTarget'),
        fatTarget: this.number(nutrition, 'fatTarget'),
        proteinPercent: this.number(nutrition, 'proteinPercent'),
        carbsPercent: this.number(nutrition, 'carbsPercent'),
        fatPercent: this.number(nutrition, 'fatPercent'),
        meals: this.meals(this.field(nutrition, 'meals')),
      },
      water: {
        entriesCount: this.number(water, 'entriesCount') ?? 0,
        dailyGoalMl: this.number(water, 'dailyGoalMl'),
        consumedMl: this.number(water, 'consumedMl') ?? 0,
        remainingMl: this.number(water, 'remainingMl'),
        percentCompleted: this.number(water, 'percentCompleted'),
      },
      cardio: {
        isDone: this.flag(cardio, 'isDone') === true,
        durationMinutes: this.number(cardio, 'durationMinutes'),
      },
      sleep: {
        hasRecord: this.flag(sleep, 'hasRecord') === true,
        sleepDate: this.text(this.field(sleep, 'sleepDate')) || null,
        durationMinutes: this.number(sleep, 'durationMinutes'),
        goalMinutes: this.number(sleep, 'goalMinutes'),
        goalPercent: this.number(sleep, 'goalPercent'),
      },
      weekly: this.weekly(this.asRecord(this.field(payload, 'weekly'))),
    };
  }

  private meals(value: unknown): DashboardMeal[] {
    if (!Array.isArray(value)) return [];

    const meals: DashboardMeal[] = [];

    for (const row of value) {
      const record = this.asRecord(row);
      if (!record) continue;

      const foodName = this.text(this.field(record, 'foodName'));
      if (!foodName) continue;

      meals.push({
        foodName,
        mealType: this.text(this.field(record, 'mealType')),
        calories: this.number(record, 'calories'),
      });
    }

    return meals;
  }

  /**
   * The three weekly series arrive as three separate day lists that share their
   * dates, so they are merged into one row per day. Calories and cardio keep
   * null for a day with no data (an empty column); water is 0 for an empty day.
   */
  private weekly(value: Record<string, unknown> | null): DashboardWeekly {
    const calorieSeries = this.asRecord(this.field(value, 'calories'));
    const waterSeries = this.asRecord(this.field(value, 'water'));
    const cardioSeries = this.asRecord(this.field(value, 'cardio'));

    const byDate = new Map<string, DashboardWeekDay>();

    const row = (date: string): DashboardWeekDay => {
      const existing = byDate.get(date);
      if (existing) return existing;

      const created: DashboardWeekDay = { date, calories: null, waterMl: 0, cardioMinutes: null };
      byDate.set(date, created);
      return created;
    };

    for (const entry of this.dayRows(this.field(calorieSeries, 'days'))) {
      const date = this.text(this.field(entry, 'date'));
      if (!date) continue;
      row(date).calories = this.number(entry, 'calories');
    }

    for (const entry of this.dayRows(this.field(waterSeries, 'days'))) {
      const date = this.text(this.field(entry, 'date'));
      if (!date) continue;
      row(date).waterMl = this.number(entry, 'totalMl') ?? 0;
    }

    for (const entry of this.dayRows(this.field(cardioSeries, 'days'))) {
      const date = this.text(this.field(entry, 'date'));
      if (!date) continue;
      row(date).cardioMinutes = this.number(entry, 'durationMinutes');
    }

    // "yyyy-MM-dd" sorts correctly as text, so the week stays oldest first with
    // today last, and nothing is passed through a Date.
    const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

    const waterTotalMl = days.reduce((total, day) => total + day.waterMl, 0);
    const caloriesSum = days.reduce((total, day) => total + (day.calories ?? 0), 0);
    const cardioSum = days.reduce((total, day) => total + (day.cardioMinutes ?? 0), 0);

    return {
      days,
      caloriesTotal: this.number(calorieSeries, 'totalCalories') ?? caloriesSum,
      waterTotalMl,
      cardioTotalMinutes: this.number(cardioSeries, 'totalMinutes') ?? cardioSum,
      dailyGoalMl: this.number(waterSeries, 'dailyGoalMl'),
    };
  }

  private dayRows(value: unknown): Record<string, unknown>[] {
    if (!Array.isArray(value)) return [];

    const rows: Record<string, unknown>[] = [];
    for (const row of value) {
      const record = this.asRecord(row);
      if (record) rows.push(record);
    }
    return rows;
  }

  // ---------- Envelope helpers ----------

  /** Returns the `data` member of the envelope, or the value itself. */
  private unwrap(value: unknown): unknown {
    const record = this.asRecord(value);
    if (!record) return value;
    if (this.flag(record, 'succeeded') === false) return null;
    if ('data' in record) return record['data'];
    if ('Data' in record) return record['Data'];
    return value;
  }

  private errorMessage(error: unknown): string | null {
    if (!(error instanceof HttpErrorResponse)) return null;

    const body = this.asRecord(error.error);
    const message = body ? this.text(this.field(body, 'message')) : '';

    return message || null;
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  }

  private field(record: Record<string, unknown> | null, ...names: string[]): unknown {
    if (!record) return undefined;

    for (const name of names) {
      if (name in record) return record[name];
      const key = Object.keys(record).find(
        (candidate) => candidate.toLowerCase() === name.toLowerCase(),
      );
      if (key) return record[key];
    }

    return undefined;
  }

  private number(record: Record<string, unknown> | null, ...names: string[]): number | null {
    const raw = this.field(record, ...names);
    if (raw === null || raw === undefined || raw === '') return null;

    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }

  private flag(record: Record<string, unknown> | null, ...names: string[]): boolean | null {
    const raw = this.field(record, ...names);
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'boolean') return raw;

    return String(raw).toLowerCase() === 'true';
  }

  private text(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }
}
