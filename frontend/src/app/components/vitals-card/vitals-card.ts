import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, catchError, finalize, of, timeout } from 'rxjs';

import { AiService, VitalsMetric, VitalsRead, VitalsReadingIn } from '../../services/ai.service';
import { ProfileCacheService } from '../../services/profile-cache.service';
import { ServerPressure, ServerSugar, ServerWeight, VitalsService } from '../../services/vitals.service';
import { VitalsReminderService } from '../../services/vitals-reminder.service';
import { VitalsCheck, checkBloodPressure, checkBloodSugar } from '../../services/vitals-rules';
import { WeightService } from '../../services/weight.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';
import { Chart, buildChart } from './chart';
import { ConfirmService } from '../../services/confirm.service';
import { dateLabel } from '../../shared/date-label';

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

const PROFILE_KEY = 'healthyLifeProfile';
const REQUEST_TIMEOUT_MS = 180000;
const REMINDER_CHECK_MS = 30 * 60 * 1000;
const SAVED_NOTE_MS = 6000;

/**
 * Vitals card: blood pressure, blood sugar and weight logged in this browser,
 * drawn as a line per metric, and read back by the AI service.
 *
 * Two things sit above the charts and do not wait for the AI:
 *
 *  - the band of the latest pressure and the latest sugar, with the lines that
 *    say what to do about it, checked against the published categories in
 *    vitals-rules.ts every time a reading is saved;
 *  - a daily nudge when the day has no pressure or no sugar in it yet.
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
export class VitalsCard implements OnDestroy, OnInit {
  private readonly ai = inject(AiService);
  private readonly weights = inject(WeightService);
  private readonly profileCache = inject(ProfileCacheService);
  private readonly reminder = inject(VitalsReminderService);
  private readonly store = inject(VitalsService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly confirm = inject(ConfirmService);

  constructor(public translation: TranslationService) {
    this.reminderTimer = setInterval(() => this.remind(), REMINDER_CHECK_MS);
  }

  /** A reading's day as the reader writes dates, not the stored ISO day. */
  dateText(value: string | null | undefined): string {
    return dateLabel(value, this.translation.language());
  }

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

  readings: StoredVitalsReading[] = [];

  /** loading, ready or error, for the list the account returned. */
  state: 'loading' | 'ready' | 'error' = 'loading';

  /** What the account says about today, which drives the reminder banner. */
  hasPressureToday = false;
  hasSugarToday = false;

  ngOnInit(): void {
    void this.loadAll();
  }

  /** Reads pressure, sugar and weight from the account in one go. */
  async loadAll(): Promise<void> {
    this.state = 'loading';
    this.cdr.markForCheck();

    const [pressure, sugar, weight, today] = await Promise.all([
      this.store.listPressure(),
      this.store.listSugar(),
      this.store.listWeight(),
      this.store.today(),
    ]);

    const rows: StoredVitalsReading[] = [];

    for (const row of pressure ?? []) {
      rows.push(this.fromPressure(row));
    }
    for (const row of sugar ?? []) {
      rows.push(this.fromSugar(row));
    }
    for (const row of weight ?? []) {
      rows.push(this.fromWeight(row));
    }

    this.readings = rows;
    this.hasPressureToday = today?.hasPressureToday ?? false;
    this.hasSugarToday = today?.hasSugarToday ?? false;
    this.state = pressure || sugar || weight ? 'ready' : 'error';
    this.cdr.markForCheck();
  }

  /** The reading list the card works with, built from the account's answer. */
  private fromPressure(row: ServerPressure): StoredVitalsReading {
    return {
      id: `bp-${row.id}`,
      kind: 'blood_pressure',
      date: this.dayOf(row.measuredAt),
      systolic: row.systolic,
      diastolic: row.diastolic,
    };
  }

  private fromSugar(row: ServerSugar): StoredVitalsReading {
    const context = row.context === 'after_meal' || row.context === 'random' ? row.context : 'fasting';
    return {
      id: `bs-${row.id}`,
      kind: 'blood_sugar',
      date: this.dayOf(row.measuredAt),
      value: row.value,
      context,
    };
  }

  private fromWeight(row: ServerWeight): StoredVitalsReading {
    return {
      id: `w-${row.id}`,
      kind: 'weight',
      date: this.dayOf(row.recordedAt),
      value: row.weightKg,
    };
  }

  /** The local day of a server timestamp, which arrives as a date-time string. */
  private dayOf(stamp: string): string {
    const text = (stamp ?? '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : this.today();
  }
  read: VitalsRead | null = null;
  isAnalyzing = false;
  errorKey = '';

  /** The kind just saved, so its card can say the number went in. */
  justSaved: VitalsKind | null = null;

  /** True once the reader has turned the daily nudge on in this browser. */
  reminderOn = this.reminder.enabled();
  /** The browser's answer about notifications, or 'unsupported'. */
  reminderPermission: NotificationPermission | 'unsupported' = this.reminder.permission();

  /**
   * How the last weight reading got on: sent to the account, or kept here only.
   * A weight is the one vital the backend stores, so the card says out loud
   * whether the number reached the account instead of implying that it did.
   */
  weightSync: 'idle' | 'sending' | 'saved' | 'device' = 'idle';
  weightSyncBmi: number | null = null;

  private sub?: Subscription;
  private weightSub?: Subscription;
  private reminderTimer?: ReturnType<typeof setInterval>;
  private savedNoteTimer?: ReturnType<typeof setTimeout>;

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.weightSub?.unsubscribe();
    clearInterval(this.reminderTimer);
    clearTimeout(this.savedNoteTimer);
  }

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

  /** The newest pressure reading, or null when none is logged. */
  get latestPressure(): StoredVitalsReading | null {
    return this.latestOf('blood_pressure');
  }

  /** The newest sugar reading, or null when none is logged. */
  get latestSugar(): StoredVitalsReading | null {
    return this.latestOf('blood_sugar');
  }

  /** The band of the newest pressure reading, recomputed on every save. */
  get pressureCheck(): VitalsCheck | null {
    const reading = this.latestPressure;
    if (!reading || typeof reading.systolic !== 'number' || typeof reading.diastolic !== 'number') {
      return null;
    }
    return checkBloodPressure(reading.systolic, reading.diastolic);
  }

  /** The band of the newest sugar reading, recomputed on every save. */
  get sugarCheck(): VitalsCheck | null {
    const reading = this.latestSugar;
    if (!reading || typeof reading.value !== 'number') {
      return null;
    }
    return checkBloodSugar(reading.value, reading.context);
  }

  /** How the newest pressure compares with the one before it. */
  get pressureDelta(): string {
    return this.deltaOf('blood_pressure');
  }

  /** How the newest sugar compares with the one before it. */
  get sugarDelta(): string {
    return this.deltaOf('blood_sugar');
  }

  /** Which of the two daily readings today is still missing, per the account. */
  get missingToday(): VitalsKind[] {
    const missing: VitalsKind[] = [];
    if (!this.hasPressureToday) {
      missing.push('blood_pressure');
    }
    if (!this.hasSugarToday) {
      missing.push('blood_sugar');
    }
    return missing;
  }

  /** The one sentence under the reminder heading. */
  get missingTodayText(): string {
    const missing = this.missingToday;
    if (missing.length === 2) {
      return this.t('vitalsReminderBoth');
    }
    return missing[0] === 'blood_pressure' ? this.t('vitalsReminderBp') : this.t('vitalsReminderSugar');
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

  /** Every reading of one kind, oldest first; a same-day pair keeps its order. */
  private orderedOf(kind: VitalsKind): StoredVitalsReading[] {
    return this.readings
      .filter((reading) => reading.kind === kind)
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  private latestOf(kind: VitalsKind): StoredVitalsReading | null {
    const ordered = this.orderedOf(kind);
    return ordered.length ? ordered[ordered.length - 1] : null;
  }

  private deltaOf(kind: VitalsKind): string {
    const ordered = this.orderedOf(kind);
    if (ordered.length < 2) {
      return '';
    }

    const last = this.numberOf(ordered[ordered.length - 1], kind);
    const before = this.numberOf(ordered[ordered.length - 2], kind);
    if (last === null || before === null) {
      return '';
    }

    const difference = last - before;
    if (difference === 0) {
      return this.t('vitalsDeltaSame');
    }

    const unit = kind === 'blood_pressure' ? 'mmHg' : 'mg/dL';
    const direction = this.t(difference > 0 ? 'vitalsDeltaHigher' : 'vitalsDeltaLower');
    // The isolate marks keep "7 mmHg" left-to-right inside an Arabic sentence,
    // so the unit does not jump to the wrong side of the number.
    return `${direction} \u2066${Math.abs(difference)} ${unit}\u2069`;
  }

  /** The number a reading is compared by: systolic for pressure, the value otherwise. */
  private numberOf(reading: StoredVitalsReading, kind: VitalsKind): number | null {
    const raw = kind === 'blood_pressure' ? reading.systolic : reading.value;
    return typeof raw === 'number' ? raw : null;
  }

  /** The band of one reading, for the dot beside it in the list. '' for weight. */
  severityOf(reading: StoredVitalsReading): string {
    if (reading.kind === 'blood_pressure') {
      if (typeof reading.systolic !== 'number' || typeof reading.diastolic !== 'number') {
        return '';
      }
      return checkBloodPressure(reading.systolic, reading.diastolic).severity;
    }

    if (reading.kind === 'blood_sugar') {
      if (typeof reading.value !== 'number') {
        return '';
      }
      return checkBloodSugar(reading.value, reading.context).severity;
    }

    return '';
  }

  /** What the dot beside a reading means, for a screen reader. */
  severityLabel(reading: StoredVitalsReading): string {
    const severity = this.severityOf(reading);
    return severity ? this.t(`vitalsSeverity_${severity}`) : '';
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

    // A new reading makes the old read out of date.
    this.read = null;
    this.errorKey = '';

    if (reading.kind === 'weight' && typeof reading.value === 'number') {
      this.sendWeight(reading.value);
      this.systolic = null;
      this.diastolic = null;
      this.value = null;
      this.cdr.markForCheck();
      return;
    }

    void this.sendReading(reading);
  }

  /**
   * Sends a pressure or sugar reading to the account. The list is rebuilt from
   * what the server returns, so the number on screen is the stored one.
   */
  private async sendReading(reading: StoredVitalsReading): Promise<void> {
    const measuredAt = `${reading.date}T${this.clockNow()}`;

    const saved =
      reading.kind === 'blood_pressure'
        ? await this.store.logPressure({
            systolic: reading.systolic ?? 0,
            diastolic: reading.diastolic ?? 0,
            measuredAt,
          })
        : await this.store.logSugar({
            value: reading.value ?? 0,
            unit: 'mg/dL',
            context: reading.context ?? 'fasting',
            measuredAt,
          });

    if (!saved) {
      this.errorKey = 'vitalsSaveFailed';
      this.cdr.markForCheck();
      return;
    }

    this.systolic = null;
    this.diastolic = null;
    this.value = null;

    if (reading.kind === 'blood_pressure') {
      this.hasPressureToday = true;
    } else {
      this.hasSugarToday = true;
    }

    this.flashSaved(reading.kind);
    await this.loadAll();
  }

  private clockNow(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }

  /** Marks the saved kind for a moment, so the band under it reads as an answer. */
  private flashSaved(kind: VitalsKind): void {
    this.justSaved = kind;
    clearTimeout(this.savedNoteTimer);
    this.savedNoteTimer = setTimeout(() => {
      this.justSaved = null;
      this.cdr.markForCheck();
    }, SAVED_NOTE_MS);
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
          void this.loadAll();
        }
        this.cdr.markForCheck();
      });
  }

  editingWeightId: string | null = null;
  editingWeight: number | null = null;
  weightMutationBusy = false;
  weightMutationError = '';

  private serverWeightId(reading: StoredVitalsReading): number | null {
    return reading.kind === 'weight' && /^w-[1-9]\d*$/.test(reading.id) ? Number(reading.id.slice(2)) : null;
  }

  canDelete(reading: StoredVitalsReading): boolean {
    return this.serverWeightId(reading) !== null;
  }

  startWeightEdit(reading: StoredVitalsReading): void {
    if (this.weightMutationBusy || !this.canDelete(reading)) return;
    this.weightMutationError = '';
    this.editingWeightId = reading.id;
    this.editingWeight = reading.value ?? null;
  }

  cancelWeightEdit(): void {
    if (this.weightMutationBusy) return;
    this.editingWeightId = null;
    this.editingWeight = null;
    this.weightMutationError = '';
  }

  async saveWeightEdit(reading: StoredVitalsReading): Promise<void> {
    const id = this.serverWeightId(reading);
    if (id === null || this.weightMutationBusy || this.editingWeightId !== reading.id) return;
    const value = this.editingWeight;
    if (value === null || !Number.isFinite(value) || value < 30 || value > 300) {
      this.weightMutationError = 'vitalsWeightEditRange';
      return;
    }
    this.weightMutationBusy = true;
    this.weightMutationError = '';
    const saved = await this.store.updateWeight(id, value);
    if (saved) {
      this.editingWeightId = null;
      this.editingWeight = null;
      this.read = null;
      await this.loadAll();
      void this.profileCache.refresh();
    } else {
      this.weightMutationError = 'vitalsWeightChangeError';
    }
    this.weightMutationBusy = false;
    this.cdr.markForCheck();
  }

  async removeReading(id: string): Promise<void> {
    const reading = this.readings.find(row => row.id === id);
    const weightId = reading ? this.serverWeightId(reading) : null;
    if (weightId === null || this.weightMutationBusy) return;
    if (!(await this.confirm.ask(this.t('vitalsWeightDeleteConfirm')))) return;
    this.weightMutationBusy = true;
    this.weightMutationError = '';
    if (await this.store.removeWeight(weightId)) {
      this.read = null;
      await this.loadAll();
      void this.profileCache.refresh();
    } else {
      this.weightMutationError = 'vitalsWeightChangeError';
    }
    this.weightMutationBusy = false;
    this.cdr.markForCheck();
  }

  /**
   * Turns the daily nudge on or off. Turning it on asks the browser once, and
   * shows one notification straight away so the reader can see it works.
   */
  async toggleReminder(): Promise<void> {
    if (this.reminderOn) {
      this.reminder.disable();
      this.reminderOn = false;
      this.cdr.markForCheck();
      return;
    }

    const on = await this.reminder.enable();
    this.reminderOn = on;
    this.reminderPermission = this.reminder.permission();

    if (on) {
      this.reminder.show(this.t('vitalsReminderOnTitle'), this.t('vitalsReminderOnBody'));
    }

    this.cdr.markForCheck();
  }

  /**
   * One notification a day, on a day that still has a reading missing. The
   * browser only runs this while the app is open; the server-side reminder is
   * the backend's job, and the card says so next to the switch.
   */
  private remind(): void {
    if (!this.missingToday.length) {
      return;
    }

    const today = this.today();
    if (!this.reminder.due(today)) {
      return;
    }

    const shown = this.reminder.show(this.t('vitalsReminderNotifTitle'), this.missingTodayText);
    if (shown) {
      this.reminder.markShown(today);
    }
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

}
