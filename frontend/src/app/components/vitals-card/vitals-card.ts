import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, catchError, finalize, of, timeout } from 'rxjs';

import { AiService, VitalsMetric, VitalsRead, VitalsReadingIn } from '../../services/ai.service';
import { ProfileCacheService } from '../../services/profile-cache.service';
import { WeightService } from '../../services/weight.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';
import { Chart, buildChart } from './chart';

export type VitalsKind = 'blood_pressure' | 'blood_sugar' | 'weight';

/** One reading as this browser keeps it. */
export interface StoredVitalsReading {
  id: string;
  kind: VitalsKind;
  date: string;
  systolic?: number;
  diastolic?: number;
  value?: number;
  context?: 'fasting' | 'after_meal' | 'random';
}

const STORAGE_KEY = 'healthy-life-vitals-v1';
const PROFILE_KEY = 'healthyLifeProfile';
const REQUEST_TIMEOUT_MS = 30000;
const MAX_READINGS = 300;

/**
 * Vitals card: blood pressure, blood sugar and weight logged in this browser,
 * drawn as a line per metric, and read back by the AI service.
 *
 * The read is arithmetic on what is logged here, so the card always shows the
 * numbers it was computed from, and says in the same breath that it is not a
 * diagnosis and never changes a medicine.
 */
@Component({
  selector: 'app-vitals-card',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './vitals-card.html',
  styleUrl: './vitals-card.css',
})
export class VitalsCard {
  private readonly ai = inject(AiService);
  private readonly weights = inject(WeightService);
  private readonly profileCache = inject(ProfileCacheService);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {}

  t(key: string): string {
    return this.translation.translate(key);
  }

  readonly configured = this.ai.configured;

  kind: VitalsKind = 'blood_pressure';
  date = this.today();
  systolic: number | null = null;
  diastolic: number | null = null;
  value: number | null = null;
  context: 'fasting' | 'after_meal' | 'random' = 'fasting';

  readings: StoredVitalsReading[] = this.load();
  read: VitalsRead | null = null;
  isAnalyzing = false;
  errorKey = '';

  /**
   * How the last weight reading got on: sent to the account, or kept here only.
   * A weight is the one vital the backend stores, so the card says out loud
   * whether the number reached the account instead of implying that it did.
   */
  weightSync: 'idle' | 'sending' | 'saved' | 'device' = 'idle';
  weightSyncBmi: number | null = null;

  private sub?: Subscription;
  private weightSub?: Subscription;

  /** The service writes both languages; the card shows the app's language. */
  pick(ar: string, en: string): string {
    return this.translation.language() === 'ar' ? ar : en;
  }

  get canSave(): boolean {
    if (!this.date) {
      return false;
    }
    if (this.kind === 'blood_pressure') {
      return this.valid(this.systolic, 60, 300) && this.valid(this.diastolic, 30, 200);
    }
    if (this.kind === 'blood_sugar') {
      return this.valid(this.value, 20, 700);
    }
    return this.valid(this.value, 20, 400);
  }

  get unit(): string {
    return this.kind === 'blood_pressure' ? 'mmHg' : this.kind === 'blood_sugar' ? 'mg/dL' : 'kg';
  }

  get recent(): StoredVitalsReading[] {
    return [...this.readings].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  }

  /** Two lines for pressure, one for the others. */
  get bpChart(): Chart | null {
    const points = this.seriesOf('blood_pressure');
    return buildChart([
      points.map((point) => ({ date: point.date, value: point.systolic ?? 0 })),
      points.map((point) => ({ date: point.date, value: point.diastolic ?? 0 })),
    ]);
  }

  get sugarChart(): Chart | null {
    return buildChart([
      this.seriesOf('blood_sugar').map((point) => ({ date: point.date, value: point.value ?? 0 })),
    ]);
  }

  get weightChart(): Chart | null {
    return buildChart([
      this.seriesOf('weight').map((point) => ({ date: point.date, value: point.value ?? 0 })),
    ]);
  }

  /** The last 14 readings of one kind, oldest first. */
  private seriesOf(kind: VitalsKind): StoredVitalsReading[] {
    return this.readings
      .filter((reading) => reading.kind === kind)
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .slice(-14);
  }

  addReading(): void {
    if (!this.canSave) {
      return;
    }

    const reading: StoredVitalsReading = { id: this.newId(), kind: this.kind, date: this.date };

    if (this.kind === 'blood_pressure') {
      reading.systolic = Number(this.systolic);
      reading.diastolic = Number(this.diastolic);
    } else {
      reading.value = Number(this.value);
      if (this.kind === 'blood_sugar') {
        reading.context = this.context;
      }
    }

    this.readings = [...this.readings, reading].slice(-MAX_READINGS);
    this.save();
    this.systolic = null;
    this.diastolic = null;
    this.value = null;
    // A new reading makes the old read out of date.
    this.read = null;
    this.errorKey = '';

    // The backend stores weight (POST /api/weight) and nothing else here, so a
    // weight reading also goes to the account. Pressure and sugar stay local.
    if (reading.kind === 'weight' && typeof reading.value === 'number') {
      this.sendWeight(reading.value);
    } else {
      this.weightSync = 'idle';
    }

    this.cdr.markForCheck();
  }

  /**
   * Sends the weigh-in and keeps the cached profile in step with the goals the
   * backend recalculates. The reading is already saved in this browser either
   * way, so a failure changes the note, never the list.
   */
  private sendWeight(weightKg: number): void {
    this.weightSync = 'sending';
    this.weightSyncBmi = null;
    this.weightSub?.unsubscribe();

    this.weightSub = this.weights
      .logWeight(weightKg)
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        catchError(() => of(null))
      )
      .subscribe((logged) => {
        if (!logged) {
          this.weightSync = 'device';
        } else {
          this.weightSync = 'saved';
          this.weightSyncBmi = logged.bmi;
          this.profileCache.applyWeightLog(logged.weightKg, logged.dailyWaterGoalMl);
        }
        this.cdr.markForCheck();
      });
  }

  removeReading(id: string): void {
    this.readings = this.readings.filter((reading) => reading.id !== id);
    this.save();
    this.read = null;
    this.cdr.markForCheck();
  }

  analyze(): void {
    if (this.isAnalyzing) {
      return;
    }
    if (this.readings.length < 2) {
      this.errorKey = 'vitalsNeedTwo';
      this.cdr.markForCheck();
      return;
    }

    this.errorKey = '';
    this.isAnalyzing = true;
    this.sub?.unsubscribe();

    const profile = this.cachedProfile();

    this.sub = this.ai
      .analyzeVitals({
        readings: this.readings.map(
          (reading): VitalsReadingIn => ({
            kind: reading.kind,
            date: reading.date,
            systolic: reading.systolic,
            diastolic: reading.diastolic,
            value: reading.value,
            context: reading.context,
          })
        ),
        height_cm: profile.heightCm,
        goal: profile.goal,
      })
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        catchError((error: unknown) => {
          this.errorKey = error instanceof HttpErrorResponse ? 'vitalsError' : 'vitalsTimeout';
          return of(null);
        }),
        finalize(() => {
          this.isAnalyzing = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((result) => {
        if (result) {
          this.read = result;
        }
      });
  }

  directionKey(metric: VitalsMetric): string {
    return `vitalsDir_${metric.direction}`;
  }

  directionClass(metric: VitalsMetric): string {
    return `direction-${metric.direction}`;
  }

  metricTitle(metric: VitalsMetric): string {
    return this.pick(metric.title_ar, metric.title_en);
  }

  metricSummary(metric: VitalsMetric): string {
    // Two readings saved on one day give the service no direction, and its note
    // still asks for a second reading, which reads as if nothing was saved.
    if (metric.direction === 'no_trend' && this.readings.length >= 2) {
      return this.t('vitalsNeedDays');
    }
    return this.pick(metric.summary_ar, metric.summary_en);
  }

  /**
   * The service's headline repeats the first metric's summary word for word, so
   * the page printed the same sentence twice. It is shown only when it adds
   * something the metric cards do not already say.
   */
  headline(result: VitalsRead): string {
    const text = this.pick(result.headline_ar, result.headline_en);
    const repeated = (result.metrics ?? []).some(
      (metric) => this.pick(metric.summary_ar, metric.summary_en) === text
    );
    return repeated ? '' : text;
  }

  metricLabel(metric: VitalsMetric): string {
    return this.pick(metric.category.label_ar, metric.category.label_en);
  }

  readingLabel(reading: StoredVitalsReading): string {
    if (reading.kind === 'blood_pressure') {
      return `${reading.systolic}/${reading.diastolic} mmHg`;
    }
    if (reading.kind === 'blood_sugar') {
      return `${reading.value} mg/dL`;
    }
    return `${reading.value} kg`;
  }

  kindLabel(reading: StoredVitalsReading): string {
    return this.t(`vitalsKind_${reading.kind}`);
  }

  private valid(value: number | null, low: number, high: number): boolean {
    return typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
  }

  private today(): string {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  private newId(): string {
    return `v-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  /** Height and goal from the cached profile, when the browser has one. */
  private cachedProfile(): { heightCm: number | null; goal: string | null } {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (!raw) {
        return { heightCm: null, goal: null };
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const height = Number(parsed['heightCm']);
      const goal = typeof parsed['goal'] === 'string' ? parsed['goal'] : null;
      return { heightCm: Number.isFinite(height) && height > 0 ? height : null, goal };
    } catch {
      return { heightCm: null, goal: null };
    }
  }

  private load(): StoredVitalsReading[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed.filter(
        (item): item is StoredVitalsReading =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as StoredVitalsReading).kind === 'string' &&
          typeof (item as StoredVitalsReading).date === 'string'
      );
    } catch {
      return [];
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.readings));
    } catch {
      // A full or blocked storage must not break the card; the read still works.
    }
  }
}
