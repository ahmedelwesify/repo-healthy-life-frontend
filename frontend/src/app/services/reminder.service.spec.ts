import { TestBed } from '@angular/core/testing';

import {
  ReminderService,
  cloneReminders,
  dueReminders,
  readReminders,
} from './reminder.service';
import { TranslationService } from './translation.service';

/**
 * The reminders fire on the minute they are set for, once a day, and only when
 * the switch is on. These are the cases that decide whether a reminder can
 * surprise someone, so they are checked without a browser.
 */
describe('Reminders', () => {
  const at = (hour: number, minute: number) => new Date(2026, 11, 12, hour, minute, 0);

  function rules(overrides: Partial<Record<'water' | 'sleep' | 'exercise', { enabled: boolean; time: string }>> = {}) {
    const base = cloneReminders();
    return { ...base, ...overrides } as typeof base;
  }

  it('is due only in its own minute', () => {
    const water = rules({ water: { enabled: true, time: '10:00' } });

    expect(dueReminders(water, at(10, 0), {})).toEqual(['water']);
    expect(dueReminders(water, at(10, 1), {})).toEqual([]);
    expect(dueReminders(water, at(9, 59), {})).toEqual([]);
  });

  it('never fires when the switch is off', () => {
    const off = rules({ water: { enabled: false, time: '10:00' } });

    expect(dueReminders(off, at(10, 0), {})).toEqual([]);
  });

  it('fires once a day and again the next day', () => {
    const water = rules({ water: { enabled: true, time: '10:00' } });

    expect(dueReminders(water, at(10, 0), { water: '2026-12-12' })).toEqual([]);
    expect(dueReminders(water, new Date(2026, 11, 13, 10, 0), { water: '2026-12-12' })).toEqual(['water']);
  });

  it('keeps a time it cannot read out of the clock', () => {
    const parsed = readReminders({ water: { enabled: true, time: '25:99' } });

    expect(parsed.water.enabled).toBe(true);
    expect(parsed.water.time).toBe('10:00');
  });

  it('reads a saved reminder back out of the settings', () => {
    const parsed = readReminders({ sleep: { enabled: true, time: '23:15' } });

    expect(parsed.sleep).toEqual({ enabled: true, time: '23:15' });
    expect(parsed.water.enabled).toBe(false);
  });

  it('raises the in-app card from what Settings stored', () => {
    localStorage.clear();
    localStorage.setItem(
      'healthyLifeSettings',
      JSON.stringify({ reminders: { water: { enabled: true, time: '10:00' } } }),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    TestBed.inject(TranslationService).setLanguage('en');

    const service = TestBed.inject(ReminderService);
    service.tick(at(10, 0));

    expect(service.notice()?.kind).toBe('water');
    expect(service.notice()?.title).toBe('Time for water');

    // The same minute again, and an hour later, both stay quiet.
    service.dismiss();
    service.tick(at(10, 0));
    expect(service.notice()).toBeNull();
    service.tick(at(11, 0));
    expect(service.notice()).toBeNull();
  });

  it('says nothing when no reminder is switched on', () => {
    localStorage.clear();
    localStorage.setItem('healthyLifeSettings', JSON.stringify({ reminders: {} }));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const service = TestBed.inject(ReminderService);
    service.tick(at(10, 0));

    expect(service.notice()).toBeNull();
  });
});
