import { HlIcon } from '../../shared/hl-icon';
import { CommonModule, DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';

import { API_BASE } from '../../config/app-config';
import { TranslationService } from '../../services/translation.service';
import { ProfileCacheService } from '../../services/profile-cache.service';
import { AiService, WaterPrediction, WaterPredictionRequest } from '../../services/ai.service';
import { RevealDirective } from '../../shared/reveal.directive';
import { trackByIdentity } from '../../shared/track-by';
import { ConfirmService } from '../../services/confirm.service';

interface WaterEntry {
  id: number;
  amountMl: number;
  createdAt: string;
}

interface WaterDay {
  date: string;
  totalMl: number;
  percentOfGoal?: number;
}

interface WeeklyWaterData {
  days: WaterDay[];
  averageMl?: number;
  goalsReached?: number;
  dailyGoalMl?: number;
}

interface TodayWaterData {
  entries: WaterEntry[];
  dailyGoalMl?: number;
  consumedMl?: number;
  remainingMl?: number;
  percentCompleted?: number;
}

@Component({
  selector: 'app-water-tracker',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    DatePipe,
    RevealDirective, HlIcon],
  templateUrl: './water-tracker.html',
  styleUrl: './water-tracker.css',
})
export class WaterTracker implements OnInit, OnDestroy {
  private readonly destroyRef = inject(DestroyRef);
  /** Keeps list rows stable when the data changes. */
  readonly trackByIdentity = trackByIdentity;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly apiBase = API_BASE;
  private readonly profileCache = inject(ProfileCacheService);
  private readonly ai = inject(AiService);
  private readonly confirm = inject(ConfirmService);

  constructor(
    private translation: TranslationService,
    private readonly http: HttpClient,
  ) {}

  t(key: string): string {
    return this.translation.translate(key);
  }

  getDayLabel(dateKey: string): string {
    const date = new Date(`${dateKey}T12:00:00`);
    const locale = this.translation.language() === 'ar' ? 'ar-EG' : 'en-US';
    return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date);
  }

  // Daily water goal is read from Profile (liters converted to ml).
  dailyGoalMl = 2500;

  /**
   * The AI service's suggested target, or null when the service is not
   * configured, the profile has no weight or birth date, or the call failed.
   * The block stays hidden in every one of those cases.
   */
  aiTarget: WaterPrediction | null = null;

  // بيانات الاستهلاك
  consumedMl = 0;
  remainingMl = 0;
  progressPercentage = 0;

  /** What the ring is drawn at: it sweeps up to progressPercentage once. */
  ringProgress = 0;
  private ringFrame = 0;

  // حالة الصفحة
  isLoading = true;
  errorMessage = '';
  successMessage = '';

  /**
   * True when the water endpoints answered 400 because the profile has no
   * weight yet. That is not a failure: the page asks for the profile instead
   * of showing an error, since the goal cannot be calculated without it.
   */
  profileIncomplete = false;

  /** The row being edited, and the amount in its box. */
  editingEntryId: number | null = null;
  editingAmount: number | null = null;

  // إضافة المياه
  customAmount = 250;

  readonly quickAmounts = [150, 250, 500];

  // سجل اليوم والأسبوع
  todayEntries: WaterEntry[] = [];
  weeklyHistory: WaterDay[] = [];
  private weeklySummary: Omit<WeeklyWaterData, 'days'> = {};

  // التذكيرات
  remindersEnabled = false;
  reminderIntervalMinutes = 60;

  private reminderTimer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.loadSavedProfile();
    this.loadAiTarget();
    this.loadReminderSettings();
    void this.loadWaterData();
    void this.refreshProfileCache();
  }

  /**
   * The profile is saved on the backend and the local cache was only written
   * after the Profile page was opened, so read it once and take the goal again
   * when the API fills the cache.
   */
  private async refreshProfileCache(): Promise<void> {
    const before = localStorage.getItem('healthyLifeProfile');
    await this.profileCache.ensure();

    if (localStorage.getItem('healthyLifeProfile') !== before) {
      this.loadSavedProfile();
      this.cdr.markForCheck();
    }
  }

  ngOnDestroy(): void {
    this.stopReminderTimer();
  }

  /**
   * قراءة بيانات البروفايل المحفوظة حاليًا.
   * الهدف هنا تجهيز الواجهة، وليس استبدال حساب الباك إند.
   */
  private loadSavedProfile(): void {
    // Water goal is saved in liters in healthyLifeGoals / healthyLifeProfile.
    // Do not calculate it from body weight.
    try {
      const savedProfile = localStorage.getItem('healthyLifeProfile');
      const profile = savedProfile
        ? (JSON.parse(savedProfile) as {
            currentWeightKg?: number;
            waterGoal?: number;
          })
        : {};

      const savedGoals = localStorage.getItem('healthyLifeGoals');
      const goals = savedGoals
        ? (JSON.parse(savedGoals) as { waterGoal?: number })
        : {};

      const rawGoal = goals.waterGoal ?? profile.waterGoal ?? 2.5;
      const goalLiters = Number(rawGoal);

      if (!Number.isFinite(goalLiters) || goalLiters <= 0) {
        this.dailyGoalMl = 2500;
        this.errorMessage = this.t('waterErrorProfileRead');
        return;
      }

      this.dailyGoalMl = Math.round(goalLiters * 1000);
    } catch {
      this.dailyGoalMl = 2500;
      this.errorMessage = this.t('waterErrorProfileRead');
    }
  }

  /**
   * Asks the AI service for a target built from this person's weight and age.
   *
   * The goal on the page is the one the user set in the profile; this is a
   * second opinion next to it. A failure is silent on purpose: a page must not
   * show an error for a suggestion that was never required.
   */
  private loadAiTarget(): void {
    if (!this.ai.configured) {
      return;
    }

    const request = this.aiTargetRequest();

    if (!request) {
      return;
    }

    this.ai.predictWater(request).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (target) => {
        // The drinking-water figure: the block sits next to the goal this page
        // measures, and the service's total also counts the water in food.
        const liters = Number(target?.predicted_plain_water_intake_liters_day);

        if (!Number.isFinite(liters) || liters <= 0) {
          return;
        }

        this.aiTarget = target;
        this.cdr.markForCheck();
      },
      error: () => {
        this.aiTarget = null;
      },
    });
  }

  /** Weight and age from the saved profile, in the units the service expects. */
  private aiTargetRequest(): WaterPredictionRequest | null {
    try {
      const saved = localStorage.getItem('healthyLifeProfile');

      if (!saved) {
        return null;
      }

      const profile = JSON.parse(saved) as {
        dateOfBirth?: string;
        currentWeightKg?: number;
        heightCm?: number;
        gender?: number;
      };

      const weight = Number(profile.currentWeightKg);
      const age = this.ageInYears(profile.dateOfBirth);

      if (!Number.isFinite(weight) || weight < 20 || weight > 300 || age === null || age < 10 || age > 100) {
        return null;
      }

      const height = Number(profile.heightCm);
      const request: WaterPredictionRequest = {
        weight_kg: weight,
        age_years: age,
        sex: profile.gender === 2 ? 'female' : 'male',
      };

      if (Number.isFinite(height) && height >= 50 && height <= 250) {
        request.height_cm = height;
      }

      return request;
    } catch {
      return null;
    }
  }

  /** Whole years since a YYYY-MM-DD birth date, or null when it is unreadable. */
  private ageInYears(dateOfBirth: string | undefined): number | null {
    if (!dateOfBirth) {
      return null;
    }

    const born = new Date(dateOfBirth);

    if (Number.isNaN(born.getTime())) {
      return null;
    }

    const today = new Date();
    let age = today.getFullYear() - born.getFullYear();
    const monthDiff = today.getMonth() - born.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < born.getDate())) {
      age -= 1;
    }

    return age;
  }

  /** Load the signed-in user's water records from the backend. */
  private loadWaterData(): void {
    this.isLoading = true;
    this.errorMessage = '';
    let pending = 2;
    let todaySummaryMissingGoal = true;
    const finish = (): void => {
      pending -= 1;
      if (pending === 0) {
        this.updateWeeklyTodayTotal();
        this.isLoading = false;
        this.cdr.markForCheck();
      }
    };

    this.http.get<unknown>(`${this.apiBase}/api/Water/today`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        try {
          const today = this.parseTodayData(response);
          this.todayEntries = today.entries;
          if (today.dailyGoalMl !== undefined) {
            this.dailyGoalMl = today.dailyGoalMl;
            todaySummaryMissingGoal = false;
          }
          if (today.consumedMl !== undefined) {
            this.consumedMl = today.consumedMl;
          } else {
            this.consumedMl = today.entries.reduce((sum, entry) => sum + entry.amountMl, 0);
          }
          this.remainingMl = today.remainingMl ?? Math.max(this.dailyGoalMl - this.consumedMl, 0);
          this.progressPercentage = today.percentCompleted
            ?? (this.dailyGoalMl > 0 ? Math.min(Math.round((this.consumedMl / this.dailyGoalMl) * 100), 100) : 0);
          this.animateRing();

        } catch {
          this.errorMessage = this.appendError(this.errorMessage, this.t('waterApiReadError'));
        }
        finish();
      },
      error: (error: unknown) => {
        if (this.isProfileIncomplete(error)) {
          this.profileIncomplete = true;
        } else {
          this.errorMessage = this.appendError(this.errorMessage, this.getApiErrorMessage(error));
        }
        finish();
      },
    });

    this.http.get<unknown>(`${this.apiBase}/api/Water/weekly`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        try {
          const weekly = this.parseWeeklyData(response);
          this.weeklyHistory = weekly.days;
          this.weeklySummary = {
            averageMl: weekly.averageMl,
            goalsReached: weekly.goalsReached,
            dailyGoalMl: weekly.dailyGoalMl,
          };
          if (todaySummaryMissingGoal && weekly.dailyGoalMl !== undefined) {
            this.dailyGoalMl = weekly.dailyGoalMl;
          }
        } catch {
          this.errorMessage = this.appendError(this.errorMessage, this.t('waterApiReadError'));
        }
        finish();
      },
      error: (error: unknown) => {
        if (this.isProfileIncomplete(error)) {
          this.profileIncomplete = true;
        } else {
          this.errorMessage = this.appendError(this.errorMessage, this.getApiErrorMessage(error));
        }
        finish();
      },
    });
  }

  private unwrapApiPayload(value: unknown): unknown {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if (record['succeeded'] === false) {
      const message = record['message'];
      throw new Error(typeof message === 'string' && message ? message : 'API request failed');
    }
    if ('data' in record) return record['data'];
    return value;
  }

  private findArray(value: unknown, keys: string[]): unknown[] | null {
    const payload = this.unwrapApiPayload(value);
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== 'object') return null;
    const record = payload as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(record[key])) return record[key] as unknown[];
    }
    for (const child of Object.values(record)) {
      if (child && typeof child === 'object') {
        const found = this.findArray(child, keys);
        if (found) return found;
      }
    }
    return null;
  }

  private field(record: Record<string, unknown>, ...names: string[]): unknown {
    for (const name of names) {
      if (name in record) return record[name];
      const key = Object.keys(record).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
      if (key) return record[key];
    }
    return undefined;
  }

  private parseEntry(row: unknown): WaterEntry | null {
    if (!row || typeof row !== 'object') return null;
    const record = row as Record<string, unknown>;
    const id = Number(this.field(record, 'id', 'waterId', 'waterEntryId', 'entryId'));
    const amountMl = Number(this.field(record, 'amountMl', 'amount', 'milliliters', 'waterAmountMl'));
    const rawTime = this.field(record, 'time', 'createdAt', 'loggedAt', 'timestamp', 'date');
    if (!Number.isInteger(id) || !Number.isFinite(amountMl) || amountMl <= 0 || typeof rawTime !== 'string') {
      return null;
    }

    // The Water API returns local HH:mm values without a date. DatePipe needs
    // a complete date-time, so anchor those values to the current local day.
    const today = this.getTodayKey();
    const createdAt = /^\d{2}:\d{2}$/.test(rawTime) ? `${today}T${rawTime}:00` : rawTime;
    return { id, amountMl, createdAt };
  }

  private parseDay(row: unknown): WaterDay | null {
    if (!row || typeof row !== 'object') return null;
    const record = row as Record<string, unknown>;
    const rawDate = this.field(record, 'date', 'day', 'dateKey', 'waterDate');
    const rawTotal = this.field(record, 'totalMl', 'dailyTotalMl', 'amountMl', 'total', 'amount');
    if (typeof rawDate !== 'string') return null;
    const date = rawDate.slice(0, 10);
    let totalMl = Number(rawTotal);
    if (!Number.isFinite(totalMl)) {
      const entries = this.field(record, 'entries', 'items', 'waterEntries');
      if (Array.isArray(entries)) {
        totalMl = entries.reduce((sum, entry) => {
          if (!entry || typeof entry !== 'object') return sum;
          return sum + (Number(this.field(entry as Record<string, unknown>, 'amountMl', 'amount')) || 0);
        }, 0);
      }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(totalMl)) return null;
    const rawPercent = this.field(record, 'percentOfGoal');
    const percentOfGoal = rawPercent === undefined || rawPercent === null || rawPercent === ''
      ? undefined
      : Number(rawPercent);
    if (percentOfGoal !== undefined && (!Number.isFinite(percentOfGoal) || percentOfGoal < 0)) return null;
    return { date, totalMl, percentOfGoal };
  }

  private parseTodayData(value: unknown): TodayWaterData {
    const payload = this.unwrapApiPayload(value);
    const rows = this.findArray(payload, ['entries', 'items', 'records', 'waterEntries', 'waterIntakes']);
    if (!rows) throw new Error('Unrecognized water-today response');

    // A row the page cannot read is skipped, so one bad record never hides the
    // rest of today's water.
    const entries: WaterEntry[] = [];
    for (const row of rows) {
      const entry = this.parseEntry(row);
      if (entry) entries.push(entry);
    }

    const summary = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? payload as Record<string, unknown>
      : null;
    const numberField = (...names: string[]): number | undefined => {
      const raw = summary ? this.field(summary, ...names) : undefined;
      if (raw === undefined || raw === null || raw === '') return undefined;
      const number = Number(raw);
      return Number.isFinite(number) && number >= 0 ? number : undefined;
    };

    return {
      entries,
      dailyGoalMl: numberField('dailyGoalMl'),
      consumedMl: numberField('consumedMl'),
      remainingMl: numberField('remainingMl'),
      percentCompleted: numberField('percentCompleted'),
    };
  }

  private parseWeeklyData(value: unknown): WeeklyWaterData {
    const payload = this.unwrapApiPayload(value);
    const rows = this.findArray(payload, ['days', 'items', 'records', 'history', 'weeklyHistory']);
    if (!rows) throw new Error('Unrecognized water-weekly response');
    // A day the page cannot read is skipped, so one bad row never blanks the week.
    const days: WaterDay[] = [];
    for (const row of rows) {
      const day = this.parseDay(row);
      if (day) days.push(day);
    }
    const summary = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? payload as Record<string, unknown>
      : null;
    const readSummaryNumber = (name: string): number | undefined => {
      const raw = summary ? this.field(summary, name) : undefined;
      if (raw === undefined || raw === null || raw === '') return undefined;
      const number = Number(raw);
      return Number.isFinite(number) && number >= 0 ? number : undefined;
    };
    return {
      days: days.sort((a, b) => a.date.localeCompare(b.date)),
      averageMl: readSummaryNumber('averageMl'),
      goalsReached: readSummaryNumber('goalsReached'),
      dailyGoalMl: readSummaryNumber('dailyGoalMl'),
    };
  }

  private appendError(current: string, next: string): string {
    if (!current) return next;
    return current.includes(next) ? current : `${current} ${next}`;
  }

  private isApiFailure(value: unknown): boolean {
    return !!value && typeof value === 'object' && !Array.isArray(value)
      && (value as Record<string, unknown>)['succeeded'] === false;
  }

  /** True for the backend's 400 "complete your profile first" answer. */
  private isProfileIncomplete(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 400;
  }

  private getApiErrorMessage(error: unknown): string {
    const status = (error as { status?: number } | null)?.status;
    return status === 401 || status === 403
      ? this.t('waterApiAuthError')
      : this.t('waterApiError');
  }

  addWater(amount: number): void {
    const validAmount = Number(amount);

    if (!Number.isInteger(validAmount) || validAmount < 50 || validAmount > 2000) {
      this.errorMessage = this.t('waterApiAmountError');
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';
    this.http.post<unknown>(`${this.apiBase}/api/Water`, { amountMl: validAmount }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response: unknown) => {
        if (this.isApiFailure(response)) {
          this.errorMessage = this.t('waterApiError');
          this.cdr.markForCheck();
          return;
        }
        this.successMessage = this.t('waterAdded').replace('{amount}', String(validAmount));
        this.loadWaterData();
      },
      error: (error: unknown) => {
        this.errorMessage = this.getApiErrorMessage(error);
        this.cdr.markForCheck();
      },
    });
  }

  addCustomWater(): void {
    this.addWater(this.customAmount);
  }

  /** Opens one row for a new amount. */
  startEdit(entry: WaterEntry): void {
    this.errorMessage = '';
    this.successMessage = '';
    this.editingEntryId = entry.id;
    this.editingAmount = entry.amountMl;
    this.cdr.markForCheck();
  }

  cancelEdit(): void {
    this.editingEntryId = null;
    this.editingAmount = null;
    this.cdr.markForCheck();
  }

  /**
   * PUT /api/Water/{id} with the corrected amount.
   *
   * The backend takes 50 to 2000 ml, so a value outside that is refused here
   * with the same range instead of being sent and bounced back.
   */
  saveEdit(entry: WaterEntry): void {
    const amount = Math.round(Number(this.editingAmount));
    if (!Number.isFinite(amount) || amount < 50 || amount > 2000) {
      this.errorMessage = this.t('waterAmountInvalid');
      this.cdr.markForCheck();
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';
    this.http
      .put<unknown>(`${this.apiBase}/api/Water/${entry.id}`, { amountMl: amount })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: unknown) => {
          if (this.isApiFailure(response)) {
            this.errorMessage = this.t('waterApiError');
            this.cdr.markForCheck();
            return;
          }
          this.todayEntries = this.todayEntries.map((row) =>
            row.id === entry.id ? { ...row, amountMl: amount } : row,
          );
          this.recalculateConsumed();
          this.updateWeeklyTodayTotal();
          this.editingEntryId = null;
          this.editingAmount = null;
          this.successMessage = this.t('waterUpdated');
          this.loadWaterData();
        },
        error: (error: unknown) => {
          this.errorMessage = this.getApiErrorMessage(error);
          this.cdr.markForCheck();
        },
      });
  }

  async deleteEntry(id: number): Promise<void> {
    // A delete cannot be undone, so it asks first, in the page itself.
    if (!(await this.confirm.ask(this.t('waterDeleteConfirm')))) {
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';
    this.http.delete<unknown>(`${this.apiBase}/api/Water/${id}`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response: unknown) => {
        if (this.isApiFailure(response)) {
          this.errorMessage = this.t('waterApiError');
          this.cdr.markForCheck();
          return;
        }
        this.todayEntries = this.todayEntries.filter((entry) => entry.id !== id);
        this.recalculateConsumed();
        this.updateWeeklyTodayTotal();
        this.successMessage = this.t('waterDeleted');
        this.loadWaterData();
      },
      error: (error: unknown) => {
        this.errorMessage = this.getApiErrorMessage(error);
        this.cdr.markForCheck();
      },
    });
  }

  private recalculateConsumed(): void {
    this.consumedMl = this.todayEntries.reduce(
      (total, entry) => total + Number(entry.amountMl),
      0
    );

    this.updateProgress();
  }

  private updateProgress(): void {
    this.remainingMl = Math.max(
      this.dailyGoalMl - this.consumedMl,
      0
    );

    this.progressPercentage =
      this.dailyGoalMl > 0
        ? Math.min(
            Math.round((this.consumedMl / this.dailyGoalMl) * 100),
            100
          )
        : 0;

    this.animateRing();
  }

  /** Draws the ring up to the real percentage once, ease-out. */
  private animateRing(): void {
    if (this.ringFrame) {
      cancelAnimationFrame(this.ringFrame);
      this.ringFrame = 0;
    }

    const target = this.progressPercentage;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      this.ringProgress = target;
      this.cdr.markForCheck();
      return;
    }

    const duration = 240;
    const from = this.ringProgress;
    const startedAt = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 2);
      this.ringProgress = from + (target - from) * eased;
      this.cdr.markForCheck();

      if (progress < 1) {
        this.ringFrame = requestAnimationFrame(step);
        return;
      }

      this.ringProgress = target;
      this.ringFrame = 0;
      this.cdr.markForCheck();
    };

    this.ringFrame = requestAnimationFrame(step);
  }

  private updateWeeklyTodayTotal(): void {
    const todayKey = this.getTodayKey();
    const todayRecord = this.weeklyHistory.find((day) => day.date === todayKey);
    if (todayRecord) todayRecord.totalMl = this.consumedMl;
  }

  get weeklyAverageMl(): number {
    if (this.weeklySummary.averageMl !== undefined) return Math.round(this.weeklySummary.averageMl);
    if (this.weeklyHistory.length === 0) {
      return 0;
    }

    const total = this.weeklyHistory.reduce(
      (sum, day) => sum + day.totalMl,
      0
    );

    return Math.round(total / this.weeklyHistory.length);
  }

  get daysGoalReached(): number {
    if (this.weeklySummary.goalsReached !== undefined) return this.weeklySummary.goalsReached;
    return this.weeklyHistory.filter(
      (day) => this.dailyGoalMl > 0 && day.totalMl >= this.dailyGoalMl
    ).length;
  }

  getBarHeight(totalMl: number): number {
    const matchingDay = this.weeklyHistory.find((day) => day.totalMl === totalMl);
    if (matchingDay?.percentOfGoal !== undefined) {
      return Math.min(matchingDay.percentOfGoal, 100);
    }
    if (this.dailyGoalMl <= 0) {
      return 0;
    }

    return Math.min(
      Math.round((totalMl / this.dailyGoalMl) * 100),
      100
    );
  }

  toggleReminders(): void {
    this.remindersEnabled = !this.remindersEnabled;
    this.saveReminderSettings();

    if (this.remindersEnabled) {
      this.startReminderTimer();
    } else {
      this.stopReminderTimer();
    }
  }

  setReminderInterval(minutes: number): void {
    const value = Number(minutes);

    if (!Number.isFinite(value) || value < 15) {
      this.errorMessage =
        this.t('waterErrorInterval');
      return;
    }

    this.reminderIntervalMinutes = value;
    this.saveReminderSettings();

    if (this.remindersEnabled) {
      this.startReminderTimer();
    }
  }

  private startReminderTimer(): void {
    this.stopReminderTimer();

    if (typeof window === 'undefined') {
      return;
    }

    this.reminderTimer = setInterval(() => {
      this.showWaterReminder();
    }, this.reminderIntervalMinutes * 60 * 1000);
  }

  private stopReminderTimer(): void {
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer);
      this.reminderTimer = undefined;
    }
  }

  private showWaterReminder(): void {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return;
    }

    if (Notification.permission === 'granted') {
      new Notification(this.t('waterNotificationTitle'), {
        body: this.t('waterNotificationBody'),
      });
    } else if (Notification.permission === 'default') {
      void Notification.requestPermission();
    }
  }

  private loadReminderSettings(): void {
    try {
      const saved = localStorage.getItem('healthyLifeWaterReminders');

      if (!saved) {
        return;
      }

      const settings = JSON.parse(saved) as {
        enabled?: boolean;
        intervalMinutes?: number;
      };

      this.remindersEnabled = settings.enabled ?? false;

      const interval = Number(settings.intervalMinutes ?? 60);

      this.reminderIntervalMinutes =
        Number.isFinite(interval) && interval >= 15 ? interval : 60;

      if (this.remindersEnabled) {
        this.startReminderTimer();
      }
    } catch {
      this.remindersEnabled = false;
      this.reminderIntervalMinutes = 60;
    }
  }

  private saveReminderSettings(): void {
    localStorage.setItem(
      'healthyLifeWaterReminders',
      JSON.stringify({
        enabled: this.remindersEnabled,
        intervalMinutes: this.reminderIntervalMinutes,
      })
    );
  }

  private getTodayKey(): string {
    return this.getDateKey(new Date());
  }

  private getDateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }
}