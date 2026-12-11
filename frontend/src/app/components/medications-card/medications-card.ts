import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { DoseReminderService } from '../../services/dose-reminder.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';

export interface Medication {
  id: string;
  name: string;
  dose: string;
  times: string[];
  note: string;
  remind: boolean;
  /** Local "YYYY-MM-DD|HH:MM" keys already marked as taken. */
  taken: string[];
}

const STORAGE_KEY = 'healthy-life-medications-v1';
const NOTIFIED_KEY = 'healthy-life-dose-notified-v1';
const CHECK_MS = 60 * 1000;
/** A dose still counts as due for this long after its time. */
const DUE_WINDOW_MIN = 120;

/**
 * The reader's own medication list and the times they take it, with a nudge
 * when a dose is due.
 *
 * The card stores what the reader typed and reminds them; it never suggests a
 * medicine, a dose or a schedule, and the safety line says the doctor or the
 * pharmacist sets those. Everything here is in this browser until the backend
 * has a place for it, so a reminder with the app closed has to come from the
 * server.
 */
@Component({
  selector: 'app-medications-card',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './medications-card.html',
  styleUrl: './medications-card.css',
})
export class MedicationsCard implements OnDestroy {
  private readonly reminders = inject(DoseReminderService);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {
    this.timer = setInterval(() => this.checkDue(), CHECK_MS);
  }

  t(key: string): string {
    return this.translation.translate(key);
  }

  meds: Medication[] = this.load();
  draftName = '';
  draftDose = '';
  draftNote = '';
  draftTimes: string[] = ['08:00'];

  notifyOn = false;
  notifyPermission: NotificationPermission | 'unsupported' = this.reminders.permission();
  errorKey = '';

  private timer?: ReturnType<typeof setInterval>;
  private notified: string[] = this.loadNotified();

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  addTime(): void {
    if (this.draftTimes.length >= 6) {
      return;
    }
    this.draftTimes = [...this.draftTimes, '20:00'];
  }

  removeTime(index: number): void {
    this.draftTimes = this.draftTimes.filter((_, position) => position !== index);
  }

  setTime(index: number, value: string): void {
    this.draftTimes = this.draftTimes.map((time, position) => (position === index ? value : time));
  }

  get canSave(): boolean {
    return this.draftName.trim().length > 0 && this.draftTimes.some((time) => !!time);
  }

  add(): void {
    if (!this.canSave) {
      return;
    }

    const medication: Medication = {
      id: this.newId(),
      name: this.draftName.trim(),
      dose: this.draftDose.trim(),
      times: [...new Set(this.draftTimes.filter(Boolean))].sort(),
      note: this.draftNote.trim(),
      remind: true,
      taken: [],
    };

    this.meds = [...this.meds, medication].sort((a, b) => a.name.localeCompare(b.name));
    this.draftName = '';
    this.draftDose = '';
    this.draftNote = '';
    this.draftTimes = ['08:00'];
    this.errorKey = '';
    this.save();
    this.cdr.markForCheck();
  }

  remove(id: string): void {
    this.meds = this.meds.filter((medication) => medication.id !== id);
    this.save();
    this.cdr.markForCheck();
  }

  toggleRemind(medication: Medication): void {
    this.meds = this.meds.map((item) =>
      item.id === medication.id ? { ...item, remind: !item.remind } : item
    );
    this.save();
    this.cdr.markForCheck();
  }

  isTaken(medication: Medication, time: string): boolean {
    return medication.taken.includes(this.takenKey(medication.id, time));
  }

  markTaken(medication: Medication, time: string): void {
    const key = this.takenKey(medication.id, time);
    this.meds = this.meds.map((item) =>
      item.id === medication.id && !item.taken.includes(key)
        ? { ...item, taken: [...item.taken, key].slice(-60) }
        : item
    );
    this.save();
    this.cdr.markForCheck();
  }

  /** Doses whose time has come and are still unmarked. */
  get dueNow(): { medication: Medication; time: string }[] {
    const now = this.minutesNow();
    const due: { medication: Medication; time: string }[] = [];

    for (const medication of this.meds) {
      for (const time of medication.times) {
        const at = this.minutesOf(time);
        if (at === null) {
          continue;
        }
        if (now >= at && now - at <= DUE_WINDOW_MIN && !this.isTaken(medication, time)) {
          due.push({ medication, time });
        }
      }
    }

    return due;
  }

  /** The next time a dose is due, today or tomorrow morning. */
  get nextDose(): { medication: Medication; time: string; tomorrow: boolean } | null {
    const now = this.minutesNow();
    const all: { medication: Medication; time: string; at: number }[] = [];

    for (const medication of this.meds) {
      for (const time of medication.times) {
        const at = this.minutesOf(time);
        if (at !== null) {
          all.push({ medication, time, at });
        }
      }
    }

    if (!all.length) {
      return null;
    }

    const upcoming = all.filter((row) => row.at > now).sort((a, b) => a.at - b.at)[0];
    if (upcoming) {
      return { medication: upcoming.medication, time: upcoming.time, tomorrow: false };
    }

    const first = [...all].sort((a, b) => a.at - b.at)[0];
    return { medication: first.medication, time: first.time, tomorrow: true };
  }

  async enableNotifications(): Promise<void> {
    const on = await this.reminders.enable();
    this.notifyOn = on;
    this.notifyPermission = this.reminders.permission();
    if (!on) {
      this.errorKey = 'medsNotifyDenied';
    }
    this.cdr.markForCheck();
  }

  /**
   * One notification per dose per day. The browser only runs this while the
   * app is open; the server-side reminder is the backend's job.
   */
  private checkDue(): void {
    const due = this.dueNow;
    if (!due.length) {
      return;
    }

    const today = this.today();
    let changed = false;

    for (const { medication, time } of due) {
      if (!medication.remind) {
        continue;
      }
      const key = `${today}|${medication.id}|${time}`;
      if (this.notified.includes(key)) {
        continue;
      }
      const shown = this.reminders.show(
        this.t('medsNotifTitle'),
        `${medication.name}${medication.dose ? ' - ' + medication.dose : ''} · ${time}`
      );
      if (shown) {
        this.notified = [...this.notified, key].slice(-200);
        changed = true;
      }
    }

    if (changed) {
      this.saveNotified();
    }
  }

  private takenKey(medicationId: string, time: string): string {
    return `${this.today()}|${medicationId}|${time}`;
  }

  private minutesNow(): number {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  private minutesOf(time: string): number | null {
    const match = /^(\d{1,2}):(\d{2})$/.exec(time ?? '');
    if (!match) {
      return null;
    }
    return Number(match[1]) * 60 + Number(match[2]);
  }

  private today(): string {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  private newId(): string {
    return `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  }

  private load(): Medication[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed
        .filter(
          (row): row is Medication =>
            !!row && typeof row === 'object' && typeof (row as Medication).name === 'string'
        )
        .map((row) => ({
          id: row.id || this.newId(),
          name: row.name,
          dose: typeof row.dose === 'string' ? row.dose : '',
          times: Array.isArray(row.times) ? row.times.filter((time) => typeof time === 'string') : [],
          note: typeof row.note === 'string' ? row.note : '',
          remind: row.remind !== false,
          taken: Array.isArray(row.taken) ? row.taken.filter((key) => typeof key === 'string') : [],
        }));
    } catch {
      return [];
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.meds));
    } catch {
      // A blocked storage must not break the card.
    }
  }

  private loadNotified(): string[] {
    try {
      const raw = localStorage.getItem(NOTIFIED_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      return Array.isArray(parsed) ? parsed.filter((key) => typeof key === 'string') : [];
    } catch {
      return [];
    }
  }

  private saveNotified(): void {
    try {
      localStorage.setItem(NOTIFIED_KEY, JSON.stringify(this.notified));
    } catch {
      // Ignore: the in-app banner still shows the dose.
    }
  }
}
