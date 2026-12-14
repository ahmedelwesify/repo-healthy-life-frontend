import { HlIcon } from '../../shared/hl-icon';
import { storedSleepGoalHours } from '../../shared/sleep-goal';
import { ChangeDetectorRef, Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { API_BASE } from '../../config/app-config';
import { TranslationService } from '../../services/translation.service';
import { trackByIdentity } from '../../shared/track-by';
import { ConfirmService } from '../../services/confirm.service';
import { dateLabel } from '../../shared/date-label';

interface SleepRecord {
  id: number;
  sleepTime: string;
  wakeTime: string;
  duration: number;
  date: string;
  quality: string;
}

interface SleepDay {
  date: string;
  label: string;
  hours: number;
  height: number;
}

interface SleepSummary {
  averageSleepMinutes?: number;
  dailySleepGoalMinutes?: number;
  recordsCount?: number;
  goalPercent?: number;
  status?: string;
}

interface SleepWeekly {
  averageMinutes?: number | null;
  days: Array<{ date: string; durationMinutes: number | null }>;
}

// The backend's enum, as its own documentation gives it: 1 = Poor, 2 = Average,
// 3 = Good, 4 = Excellent. The label the reader picks is sent as the value the
// backend means by it, so "Excellent" is 4 and never 1.
const QUALITY_TO_API: Record<string, number> = {
  Poor: 1,
  Average: 2,
  Good: 3,
  Excellent: 4,
};
const API_TO_QUALITY: Record<number, string> = {
  1: 'Poor',
  2: 'Average',
  3: 'Good',
  4: 'Excellent',
};

@Component({
  selector: 'app-sleep',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './sleep.html',
  styleUrl: './sleep.css',
})
export class Sleep implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  /** Keeps list rows stable when the data changes. */
  readonly trackByIdentity = trackByIdentity;

  private readonly validQualities = ['Excellent', 'Good', 'Average', 'Poor'];
  private readonly apiBase = API_BASE;
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly confirm = inject(ConfirmService);
  private serverSummary: SleepSummary = {};
  private serverWeekly: SleepWeekly | null = null;
  private readonly http: HttpClient;

  constructor(public translationService: TranslationService, http: HttpClient) {
    this.http = http;
  }

  ngOnInit(): void {
    this.loadSleepData();
  }

  private loadSleepData(onLoaded?: () => void): void {
    this.isLoading = true;
    this.errorMessage = '';
    let pending = 3;
    const finish = (): void => {
      pending -= 1;
      if (pending === 0) {
        this.isLoading = false;
        onLoaded?.();
        this.cdr.markForCheck();
      }
    };

    this.http.get<unknown>(`${this.apiBase}/api/Sleep`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        try {
          this.records = this.parseRecords(response);
          // The form opens on today, and today often already has a record, so the
          // date is loaded into the form instead of leaving a save that refuses.
          this.onDateChange(this.sleepDate);
        } catch {
          this.errorMessage = this.t('sleepApiReadError');
        }
        finish();
      },
      error: error => {
        this.errorMessage = this.getApiErrorMessage(error);
        finish();
      },
    });
    this.http.get<unknown>(`${this.apiBase}/api/Sleep/summary`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        try {
          this.serverSummary = this.parseSummary(response);
        } catch {
          this.errorMessage = this.t('sleepApiReadError');
        }
        finish();
      },
      error: error => {
        this.errorMessage = this.getApiErrorMessage(error);
        finish();
      },
    });
    this.http.get<unknown>(`${this.apiBase}/api/Sleep/weekly`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        try {
          this.serverWeekly = this.parseWeekly(response);
        } catch {
          this.errorMessage = this.t('sleepApiReadError');
        }
        finish();
      },
      error: error => {
        this.errorMessage = this.getApiErrorMessage(error);
        finish();
      },
    });
  }

  private unwrap(value: unknown): unknown {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const envelope = value as Record<string, unknown>;
    if (envelope['succeeded'] === false) throw new Error('API request failed');
    return 'data' in envelope ? envelope['data'] : value;
  }

  private field(record: Record<string, unknown>, name: string): unknown {
    const key = Object.keys(record).find(candidate => candidate.toLowerCase() === name.toLowerCase());
    return key ? record[key] : undefined;
  }

  /**
   * Reads the saved nights. A row the page cannot read is skipped instead of
   * failing the whole list, so one bad record never blanks the history.
   */
  private parseRecords(value: unknown): SleepRecord[] {
    const data = this.unwrap(value);
    if (!Array.isArray(data)) throw new Error('Unrecognized sleep records response');

    const records: SleepRecord[] = [];
    for (const item of data) {
      const record = this.parseRecord(item);
      if (!record) continue;
      records.push(record);
    }

    return records.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  }

  private parseRecord(item: unknown): SleepRecord | null {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const row = item as Record<string, unknown>;
    const id = Number(this.field(row, 'id'));
    const rawDate = this.field(row, 'sleepDate');
    const date = typeof rawDate === 'string' ? rawDate.slice(0, 10) : '';
    const sleepTime = this.normalizeTime(this.field(row, 'bedtime'));
    const wakeTime = this.normalizeTime(this.field(row, 'wakeTime'));
    const rawQuality = this.field(row, 'quality');
    const quality = typeof rawQuality === 'string' ? rawQuality : API_TO_QUALITY[Number(rawQuality)];
    const durationValue = this.field(row, 'durationMinutes');
    const duration = durationValue === undefined || durationValue === null
      ? this.calculateDuration(sleepTime, wakeTime)
      : Number(durationValue) / 60;
    if (!Number.isFinite(id) || !this.isValidDate(date) || !sleepTime || !wakeTime ||
        !Number.isFinite(duration) || duration <= 0 || duration > 24 ||
        !quality || !this.validQualities.includes(quality)) {
      return null;
    }
    return { id, date, sleepTime, wakeTime, duration, quality };
  }

  private normalizeTime(value: unknown): string {
    if (typeof value !== 'string') return '';
    const match = value.match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
    if (!match) return '';
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return hour <= 23 && minute <= 59
      ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
      : '';
  }

  private parseSummary(value: unknown): SleepSummary {
    const data = this.unwrap(value);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid summary');
    const row = data as Record<string, unknown>;
    const result: SleepSummary = {};
    for (const key of ['averageSleepMinutes', 'dailySleepGoalMinutes', 'recordsCount', 'goalPercent'] as const) {
      const raw = this.field(row, key);
      if (raw !== null && raw !== undefined && Number.isFinite(Number(raw)) && Number(raw) >= 0) {
        result[key] = Number(raw);
      }
    }
    const status = this.field(row, 'status');
    if (typeof status === 'string') result.status = status;
    return result;
  }

  private parseWeekly(value: unknown): SleepWeekly {
    const data = this.unwrap(value);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid weekly summary');
    const row = data as Record<string, unknown>;
    const days = this.field(row, 'days');
    if (!Array.isArray(days)) throw new Error('Invalid weekly days');
    return {
      averageMinutes: this.field(row, 'averageMinutes') == null
        ? null : Number(this.field(row, 'averageMinutes')),
      days: days.map(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid day');
        const day = item as Record<string, unknown>;
        const date = this.field(day, 'date');
        const rawMinutes = this.field(day, 'durationMinutes');
        if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(date)) throw new Error('Invalid date');
        const durationMinutes = rawMinutes == null ? null : Number(rawMinutes);
        if (durationMinutes !== null && (!Number.isFinite(durationMinutes) || durationMinutes < 0)) throw new Error('Invalid duration');
        return { date: date.slice(0, 10), durationMinutes };
      }).sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  private isApiFailure(value: unknown): boolean {
    return !!value && typeof value === 'object' && !Array.isArray(value)
      && (value as Record<string, unknown>)['succeeded'] === false;
  }

  /**
   * The message for a failed sleep call.
   *
   * The backend answers in Arabic only, whatever language the app is in, so its
   * own words are shown when the reader is reading Arabic. In English they would
   * be unreadable, so the app's translated line is used instead, and the caller
   * says which case it was.
   */
  private getApiErrorMessage(error: unknown, fallbackKey = 'sleepApiError'): string {
    const status = (error as { status?: number } | null)?.status;

    if (status === 401 || status === 403) {
      return this.t('sleepApiAuthError');
    }

    const backend = this.backendMessage(error);

    if (backend && this.translationService.language() === 'ar') {
      return backend;
    }

    return this.t(fallbackKey);
  }

  /** The backend's own sentence from its envelope, when it sent one. */
  private backendMessage(error: unknown): string {
    const body = (error as { error?: unknown } | null)?.error;

    if (!body || typeof body !== 'object') {
      return '';
    }

    const envelope = body as Record<string, unknown>;
    const errors = Array.isArray(envelope['error']) ? envelope['error'] : [];
    const first = errors.find((line): line is string => typeof line === 'string' && line.trim().length > 0);

    if (first) {
      return first;
    }

    const message = envelope['message'];

    return typeof message === 'string' ? message.trim() : '';
  }

  private saveToApi(id: number | null, body: { sleepDate: string; bedtime: string; wakeTime: string; quality: number }): void {
    const request = id === null
      ? this.http.post<unknown>(`${this.apiBase}/api/Sleep`, body)
      : this.http.put<unknown>(`${this.apiBase}/api/Sleep/${id}`, body);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (this.isApiFailure(response)) {
          this.formError = this.t('sleepApiError');
          this.cdr.markForCheck();
          return;
        }
        this.formMessage = this.t(id === null ? 'sleepSaved' : 'sleepUpdated');
        this.cancelEdit();
        this.loadSleepData();
      },
      error: error => {
        // A create the account refused usually means the day already has a record
        // the page had not seen yet. Reading the list again settles it, so the
        // message names that case instead of saying only that something went wrong.
        if (id === null) {
          this.loadSleepData(() => {
            const existing = this.records.some(record => record.date === this.sleepDate);
            this.formError = this.getApiErrorMessage(error, existing ? 'sleepErrorDuplicateDay' : 'sleepApiError');
            this.cdr.markForCheck();
          });
          return;
        }

        this.formError = this.getApiErrorMessage(error);
        this.cdr.markForCheck();
      },
    });
  }

  private removeFromApi(id: number): void {
    this.http.delete<unknown>(`${this.apiBase}/api/Sleep/${id}`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (this.isApiFailure(response)) {
          this.formError = this.t('sleepApiError');
          this.cdr.markForCheck();
          return;
        }
        this.formMessage = this.t('sleepDeleted');
        this.loadSleepData();
      },
      error: error => {
        this.formError = this.getApiErrorMessage(error);
        this.cdr.markForCheck();
      },
    });
  }

  isLoading = true;
  errorMessage = '';
  formError = '';
  formMessage = '';

  /** A record's day as the reader writes dates, not the stored ISO day. */
  dateText(value: string | null | undefined): string {
    return dateLabel(value, this.translationService.language());
  }

  t(key: string): string {
    return this.translationService.translate(key);
  }

  /**
   * The sleep goal in hours.
   *
   * The goal set in Profile wins, because the person chose it and the backend
   * does not store it. The server's own goal is the fallback for an account
   * that never set one, and 8 hours covers a server that sent nothing.
   */
  get sleepGoal(): number {
    const stored = storedSleepGoalHours();
    if (stored !== null) return stored;

    const serverGoal = this.serverSummary.dailySleepGoalMinutes;
    if (serverGoal !== undefined && Number.isFinite(serverGoal) && serverGoal > 0) {
      return serverGoal / 60;
    }

    return 8;
  }

  sleepTime = '23:00';
  wakeTime = '07:00';
  sleepDate = this.getToday();
  sleepQuality = 'Good';

  records: SleepRecord[] = [];

  /** The server's totals, which count every saved record. */
  private get summary(): SleepSummary {
    return this.serverSummary;
  }

  private get weekly(): SleepWeekly | null {
    return this.serverWeekly;
  }

  editingId: number | null = null;

  getToday(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  calculateDuration(sleep: string, wake: string): number {
    if (!this.isValidTime(sleep) || !this.isValidTime(wake) || sleep === wake) {
      return 0;
    }

    const [sleepHour, sleepMinute] = sleep.split(':').map(Number);
    const [wakeHour, wakeMinute] = wake.split(':').map(Number);

    let minutes =
      wakeHour * 60 + wakeMinute - (sleepHour * 60 + sleepMinute);

    // If wake-up time is earlier, assume the user woke up the next day.
    if (minutes < 0) minutes += 24 * 60;

    return minutes / 60;
  }

  get duration(): number {
    return this.calculateDuration(this.sleepTime, this.wakeTime);
  }

  // Overall average across all saved records.
  get averageDuration(): number {
    const serverAverage = this.summary.averageSleepMinutes;
    if (serverAverage !== undefined && Number.isFinite(serverAverage) && serverAverage >= 0) {
      return serverAverage / 60;
    }
    if (!this.records.length) return 0;

    return this.records.reduce(
      (total, record) => total + record.duration,
      0
    ) / this.records.length;
  }

  get latestRecord(): SleepRecord | null {
    if (!this.records.length) return null;

    return [...this.records].sort((a, b) => {
      const dateCompare = b.date.localeCompare(a.date);
      return dateCompare !== 0 ? dateCompare : b.id - a.id;
    })[0];
  }

  get totalRecords(): number {
    return this.summary.recordsCount ?? this.records.length;
  }

  get goalProgress(): number {
    // The server works its percentage out against its own 480-minute goal, so
    // it only answers the question when no goal of the person's is in force.
    const serverPercent = storedSleepGoalHours() === null ? this.summary.goalPercent : undefined;
    if (serverPercent !== undefined && Number.isFinite(serverPercent) && serverPercent >= 0) {
      return Math.min(serverPercent, 100);
    }
    if (this.sleepGoal <= 0) return 0;
    return Math.min(
      Math.max((this.averageDuration / this.sleepGoal) * 100, 0),
      100
    );
  }

  get goalStatus(): string {
    // The backend's own status word is English only and can disagree with the
    // numbers on screen, so only its "no data" case is used; the rest is worked out here.
    if (this.summary.status === 'NoData') return this.t('sleepNoData');
    if (!this.records.length) return this.t('sleepStartTracking');

    // Use the personal Profile goal, with a one-hour tolerance.
    if (this.averageDuration < this.sleepGoal - 1) {
      return this.t('sleepBelowRange');
    }

    if (this.averageDuration > this.sleepGoal + 1) {
      return this.t('sleepAboveRange');
    }

    return this.t('sleepWithinRange');
  }

  get weeklyData(): SleepDay[] {
    if (this.weekly) {
      const dayKeys = ['sleepDaySun','sleepDayMon','sleepDayTue','sleepDayWed','sleepDayThu','sleepDayFri','sleepDaySat'];
      return this.weekly.days.map(day => {
        const date = day.date.slice(0, 10);
        const parsed = new Date(`${date}T12:00:00`);
        const hours = day.durationMinutes === null ? 0 : day.durationMinutes / 60;
        return {
          date,
          label: this.t(dayKeys[parsed.getDay()]),
          hours,
          height: Math.min((hours / 10) * 100, 100),
        };
      });
    }
    const days: SleepDay[] = [];
    const today = new Date();
    const dayKeys = [
      'sleepDaySun',
      'sleepDayMon',
      'sleepDayTue',
      'sleepDayWed',
      'sleepDayThu',
      'sleepDayFri',
      'sleepDaySat',
    ];

    for (let offset = 6; offset >= 0; offset--) {
      const day = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - offset
      );
      const date = this.formatDate(day);
      const dayRecords = this.records.filter(record => record.date === date);

      const hours = dayRecords.length
        ? dayRecords.reduce((sum, record) => sum + record.duration, 0) /
          dayRecords.length
        : 0;

      days.push({
        date,
        label: this.t(dayKeys[day.getDay()]),
        hours,
        height: Math.min((hours / 10) * 100, 100),
      });
    }

    return days;
  }

  get weeklyAverage(): number {
    if (this.weekly?.averageMinutes !== undefined && this.weekly.averageMinutes !== null) {
      return this.weekly.averageMinutes / 60;
    }
    const recordedDays = this.weeklyData.filter(day => day.hours > 0);
    if (!recordedDays.length) return 0;

    return recordedDays.reduce((sum, day) => sum + day.hours, 0) /
      recordedDays.length;
  }

  async saveSleep(): Promise<void> {
    this.formError = '';
    this.formMessage = '';

    if (!this.sleepTime || !this.wakeTime || !this.sleepDate) {
      this.formError = this.t('sleepErrorRequired');
      return;
    }

    if (
      !this.isValidTime(this.sleepTime) ||
      !this.isValidTime(this.wakeTime) ||
      !this.isValidDate(this.sleepDate)
    ) {
      this.formError = this.t('sleepErrorRequired');
      return;
    }

    if (this.sleepDate > this.getToday()) {
      this.formError = this.t('sleepErrorFuture');
      return;
    }

    const duration = this.duration;
    if (duration <= 0 || duration > 16) {
      this.formError = this.t('sleepErrorDuration');
      return;
    }

    if (!this.validQualities.includes(this.sleepQuality)) {
      this.formError = this.t('sleepErrorRequired');
      return;
    }

    // The night already has a record: ask before replacing it, then replace that
    // record instead of adding a second one for the same date.
    const existing = this.records.find(record => record.date === this.sleepDate);
    let recordId = this.editingId;

    if (existing && existing.id !== recordId) {
      if (!(await this.confirm.ask(this.t('sleepConfirmReplace')))) {
        return;
      }
      recordId = existing.id;
    }

    const apiQuality = QUALITY_TO_API[this.sleepQuality];
    if (!apiQuality) {
      this.formError = this.t('sleepErrorRequired');
      return;
    }
    this.saveToApi(recordId, {
      sleepDate: `${this.sleepDate}T00:00:00`,
      bedtime: `${this.sleepTime}:00`,
      wakeTime: `${this.wakeTime}:00`,
      quality: apiQuality,
    });
  }

  editRecord(record: SleepRecord): void {
    this.editingId = record.id;
    this.sleepDate = record.date;
    this.sleepTime = record.sleepTime;
    this.wakeTime = record.wakeTime;
    this.sleepQuality = record.quality;
    this.formError = '';
    this.formMessage = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * A date that already has a record loads that record into the form, so the
   * button updates it. A date with no record goes back to creating one, and the
   * chosen date is kept so any day can still be logged.
   */
  onDateChange(date: string): void {
    const existing = this.records.find(record => record.date === date);
    if (!existing) {
      this.editingId = null;
      return;
    }
    if (this.editingId !== existing.id) {
      this.editRecord(existing);
    }
  }

  cancelEdit(): void {
    this.editingId = null;
    this.sleepDate = this.getToday();
    this.sleepTime = '23:00';
    this.wakeTime = '07:00';
    this.sleepQuality = 'Good';
  }

  async deleteRecord(id: number): Promise<void> {
    if (!(await this.confirm.ask(this.t('sleepConfirmDelete')))) return;

    this.removeFromApi(id);
  }

  /** A dash where there is no sleep, the way every other card says it. */
  durationText(hours: number): string {
    return hours > 0 ? this.formatDuration(hours) : '—';
  }

  formatDuration(hours: number): string {
    const totalMinutes = Math.round(hours * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h}${this.t('sleepHourShort')} ${m}${this.t('sleepMinuteShort')}`;
  }

  formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private isValidTime(value: string): boolean {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;

    const [hours, minutes] = value.split(':').map(Number);
    return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
  }

  private isValidDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);

    return date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day;
  }

}
