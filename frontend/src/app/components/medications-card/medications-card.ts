import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { DoseReminderService } from '../../services/dose-reminder.service';
import { MedicationsService, SaveMedication, ServerDose } from '../../services/medications.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';

export interface Medication {
  id: string;
  name: string;
  dose: string;
  times: string[];
  note: string;
  remind: boolean;
  /** Today's doses the account has recorded as taken, as "YYYY-MM-DD|id|HH:MM" keys. */
  taken: string[];
}

const NOTIFIED_KEY = 'healthy-life-dose-notified-v1';
const CHECK_MS = 60 * 1000;
/** A dose still counts as due for this long after its time. */
const DUE_WINDOW_MIN = 120;

/**
 * The reader's own medication list and the times they take it, with a nudge
 * when a dose is due.
 *
 * The card keeps the list on the account, reads back the doses marked as taken,
 * and reminds the reader; it never suggests a medicine, a dose or a schedule,
 * and the safety line says the doctor or the pharmacist sets those. A reminder
 * that reaches the reader with the app closed still has to come from the
 * server.
 */
@Component({
  selector: 'app-medications-card',
  standalone: true,
  imports: [CommonModule, FormsModule, HlIcon],
  templateUrl: './medications-card.html',
  styleUrl: './medications-card.css',
})
export class MedicationsCard implements OnDestroy, OnInit {
  private readonly reminders = inject(DoseReminderService);
  private readonly store = inject(MedicationsService);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(public translation: TranslationService) {
    this.timer = setInterval(() => this.checkDue(), CHECK_MS);
  }

  t(key: string): string {
    return this.translation.translate(key);
  }

  meds: Medication[] = [];
  /** loading, ready or error, for the list the account returned. */
  state: 'loading' | 'ready' | 'error' = 'loading';
  draftName = '';
  draftDose = '';
  draftNote = '';
  draftTimes: string[] = ['08:00'];

  notifyOn = false;
  notifyPermission: NotificationPermission | 'unsupported' = this.reminders.permission();
  errorKey = '';

  private timer?: ReturnType<typeof setInterval>;
  private notified: string[] = this.loadNotified();

  ngOnInit(): void {
    void this.loadAll();
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  /** Reads the medicines and the doses already taken from the account. */
  async loadAll(): Promise<void> {
    this.state = 'loading';
    this.cdr.markForCheck();

    const list = await this.store.list();
    if (!list) {
      this.state = 'error';
      this.cdr.markForCheck();
      return;
    }

    this.meds = list.map((row) => ({
      id: String(row.id),
      name: row.name ?? '',
      dose: row.dose ?? '',
      times: row.times ?? [],
      note: row.note ?? '',
      remind: row.remind,
      taken: this.takenKeys(row.takenDoses ?? []),
    }));
    this.state = 'ready';
    this.cdr.markForCheck();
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

  async add(): Promise<void> {
    if (!this.canSave) {
      return;
    }

    const body: SaveMedication = {
      name: this.draftName.trim(),
      dose: this.draftDose.trim(),
      times: [...new Set(this.draftTimes.filter(Boolean))].sort(),
      note: this.draftNote.trim(),
      remind: true,
    };

    const saved = await this.store.create(body);
    if (!saved) {
      this.errorKey = 'medsSaveFailed';
      this.cdr.markForCheck();
      return;
    }

    this.draftName = '';
    this.draftDose = '';
    this.draftNote = '';
    this.draftTimes = ['08:00'];
    this.errorKey = '';
    await this.loadAll();
  }

  async remove(id: string): Promise<void> {
    const done = await this.store.remove(Number(id));
    if (!done) {
      this.errorKey = 'medsSaveFailed';
      this.cdr.markForCheck();
      return;
    }
    await this.loadAll();
  }

  async toggleRemind(medication: Medication): Promise<void> {
    const saved = await this.store.update(Number(medication.id), {
      name: medication.name,
      dose: medication.dose,
      times: medication.times,
      note: medication.note,
      remind: !medication.remind,
    });

    if (!saved) {
      this.errorKey = 'medsSaveFailed';
      this.cdr.markForCheck();
      return;
    }

    this.meds = this.meds.map((item) =>
      item.id === medication.id ? { ...item, remind: saved.remind } : item
    );
    this.cdr.markForCheck();
  }

  isTaken(medication: Medication, time: string): boolean {
    return medication.taken.includes(this.takenKey(medication.id, time));
  }

  async markTaken(medication: Medication, time: string): Promise<void> {
    const key = this.takenKey(medication.id, time);
    if (medication.taken.includes(key)) {
      return;
    }

    const logged = await this.store.logDose(Number(medication.id), this.today(), time);
    if (!logged) {
      this.errorKey = 'medsSaveFailed';
      this.cdr.markForCheck();
      return;
    }

    // The account answers with the doses it now holds, so the mark comes from
    // the record and not from the click.
    const taken = this.takenKeys(logged.takenDoses ?? []);

    this.meds = this.meds.map((item) =>
      item.id === medication.id
        ? { ...item, taken: taken.length > 0 ? taken : [...item.taken, key] }
        : item
    );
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

  /**
   * The account's doses as the keys the card compares against, keeping the
   * ones for today: yesterday's mark says nothing about this morning's dose.
   */
  private takenKeys(doses: ServerDose[]): string[] {
    const today = this.today();

    return doses
      .filter((dose) => dose && dose.date === today && typeof dose.time === 'string')
      .map((dose) => `${today}|${dose.medicationId}|${dose.time}`);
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
