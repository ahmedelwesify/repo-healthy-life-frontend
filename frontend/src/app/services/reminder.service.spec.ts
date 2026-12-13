import { TestBed } from '@angular/core/testing';

import {
  ReminderService,
  cloneReminders,
  dueReminders,
  readMealReminders,
  readReminders,
  readWaterReminder,
  writeMealReminderEnabled,
  writeWaterReminder,
} from './reminder.service';
import { TranslationService } from './translation.service';

/**
 * The reminders fire on the minute they are set for, once a day, and only when
 * the switch is on. These are the cases that decide whether a reminder can
 * surprise someone, so they are checked without a browser.
 */
describe('Reminders', () => {
  const at = (hour: number, minute: number) => new Date(2026, 11, 12, hour, minute, 0);

  function rules(overrides: Partial<Record<'sleep' | 'exercise', { enabled: boolean; time: string }>> = {}) {
    const base = cloneReminders();
    return { ...base, ...overrides } as typeof base;
  }

  it('is due only in its own minute', () => {
    const sleep = rules({ sleep: { enabled: true, time: '22:30' } });

    expect(dueReminders(sleep, at(22, 30), {})).toEqual(['sleep']);
    expect(dueReminders(sleep, at(22, 31), {})).toEqual([]);
    expect(dueReminders(sleep, at(22, 29), {})).toEqual([]);
  });

  it('never fires when the switch is off', () => {
    const off = rules({ sleep: { enabled: false, time: '22:30' } });

    expect(dueReminders(off, at(22, 30), {})).toEqual([]);
  });

  it('fires once a day and again the next day', () => {
    const sleep = rules({ sleep: { enabled: true, time: '22:30' } });

    expect(dueReminders(sleep, at(22, 30), { sleep: '2026-12-12' })).toEqual([]);
    expect(dueReminders(sleep, new Date(2026, 11, 13, 22, 30), { sleep: '2026-12-12' })).toEqual(['sleep']);
  });

  it('keeps a time it cannot read out of the clock', () => {
    const parsed = readReminders({ sleep: { enabled: true, time: '25:99' } });

    expect(parsed.sleep.enabled).toBe(true);
    expect(parsed.sleep.time).toBe('22:30');
  });

  it('reads a saved reminder back out of the settings', () => {
    const parsed = readReminders({ sleep: { enabled: true, time: '23:15' } });

    expect(parsed.sleep).toEqual({ enabled: true, time: '23:15' });
    expect(parsed.exercise.enabled).toBe(false);
  });

  it('raises the in-app card from what Settings stored', () => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(
      'healthyLifeSettings',
      JSON.stringify({ reminders: { sleep: { enabled: true, time: '22:30' } } }),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    TestBed.inject(TranslationService).setLanguage('en');

    const service = TestBed.inject(ReminderService);
    service.tick(at(22, 30));

    expect(service.notice()?.kind).toBe('sleep');

    // The same minute again, and an hour later, both stay quiet.
    service.dismiss();
    service.tick(at(22, 30));
    expect(service.notice()).toBeNull();
    service.tick(at(23, 30));
    expect(service.notice()).toBeNull();
  });

  it('says nothing when no reminder is switched on', () => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('healthyLifeSettings', JSON.stringify({ reminders: {} }));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const service = TestBed.inject(ReminderService);
    service.tick(at(10, 0));

    expect(service.notice()).toBeNull();
  });

  it('reads and writes the Water page record Settings shows', () => {
    localStorage.clear();
    sessionStorage.clear();
    writeWaterReminder({ enabled: true, intervalMinutes: 30 });

    expect(readWaterReminder()).toEqual({ enabled: true, intervalMinutes: 30 });
    expect(JSON.parse(localStorage.getItem('healthyLifeWaterReminders') ?? '{}')).toEqual({
      enabled: true,
      intervalMinutes: 30,
    });
  });

  it('turns one meal reminder off without touching the others', () => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('healthyLifeMealReminders', JSON.stringify({
      enabled: { breakfast: true, lunch: true, dinner: false, snack: false },
      times: { breakfast: '08:00', lunch: '14:00', dinner: '20:00', snack: '17:00' },
    }));

    const after = writeMealReminderEnabled('lunch', false);

    expect(after.enabled.lunch).toBe(false);
    expect(after.enabled.breakfast).toBe(true);
    expect(after.times.lunch).toBe('14:00');
    expect(readMealReminders().enabled.lunch).toBe(false);
  });
});
