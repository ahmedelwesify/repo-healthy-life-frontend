import { ApplicationRef, Injectable, inject, signal } from '@angular/core';

import { TranslationService } from './translation.service';

export type ReminderKind = 'sleep' | 'exercise';

export interface ReminderRule {
  enabled: boolean;
  /** Local wall-clock time, HH:MM, in the reader's own timezone. */
  time: string;
}

export type ReminderRules = Record<ReminderKind, ReminderRule>;

/** Off by default: nothing fires until the reader turns a reminder on. */
export const DEFAULT_REMINDERS: ReminderRules = {
  sleep: { enabled: false, time: '22:30' },
  exercise: { enabled: false, time: '18:00' },
};

const SETTINGS_KEY = 'healthyLifeSettings';
const FIRED_KEY = 'healthyLifeRemindersFired';
const TICK_MS = 20000;

export interface ReminderNotice {
  kind: ReminderKind;
  title: string;
  body: string;
}

/** A copy the Settings page can edit without touching the defaults. */
export function cloneReminders(source: ReminderRules = DEFAULT_REMINDERS): ReminderRules {
  return {
    sleep: { ...source.sleep },
    exercise: { ...source.exercise },
  };
}

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Reads the reminders out of the stored settings.
 *
 * Anything unrecognised falls back to the default for that reminder, so a
 * half-written or older settings object cannot leave a reminder on with a
 * time the clock can never match.
 */
export function readReminders(raw: unknown): ReminderRules {
  const source = (raw ?? {}) as Partial<Record<ReminderKind, Partial<ReminderRule>>>;
  const rules = cloneReminders();

  for (const kind of ['sleep', 'exercise'] as ReminderKind[]) {
    const saved = source[kind];
    if (!saved) {
      continue;
    }

    rules[kind].enabled = saved.enabled === true;
    if (typeof saved.time === 'string' && TIME_PATTERN.test(saved.time)) {
      rules[kind].time = saved.time;
    }
  }

  return rules;
}

/**
 * The Water page's own reminder.
 *
 * Settings does not keep a second copy of it: the switch and the interval on
 * this page and the ones on the Water page are the same stored value, so the
 * two can never disagree. The Water page owns the timer that fires it.
 */
export const WATER_REMINDER_KEY = 'healthyLifeWaterReminders';

export interface WaterReminderState {
  enabled: boolean;
  /** Minutes between nudges. */
  intervalMinutes: number;
}

export const DEFAULT_WATER_REMINDER: WaterReminderState = { enabled: false, intervalMinutes: 60 };

export function readWaterReminder(): WaterReminderState {
  try {
    const raw = localStorage.getItem(WATER_REMINDER_KEY);
    if (!raw) {
      return { ...DEFAULT_WATER_REMINDER };
    }

    const saved = JSON.parse(raw) as { enabled?: unknown; intervalMinutes?: unknown };
    const interval = Number(saved.intervalMinutes);

    return {
      enabled: saved.enabled === true,
      intervalMinutes: Number.isFinite(interval) && interval >= 5 && interval <= 480
        ? Math.round(interval)
        : DEFAULT_WATER_REMINDER.intervalMinutes,
    };
  } catch {
    return { ...DEFAULT_WATER_REMINDER };
  }
}

export function writeWaterReminder(state: WaterReminderState): void {
  try {
    localStorage.setItem(WATER_REMINDER_KEY, JSON.stringify({
      enabled: state.enabled,
      intervalMinutes: state.intervalMinutes,
    }));
  } catch {
    // A browser that refuses storage leaves the switch as it was drawn.
  }
}

/**
 * The Nutrition page's per-meal reminders, stored under the same key that page
 * already writes, so a switch here and a switch there are one value.
 */
export const MEAL_REMINDER_KEY = 'healthyLifeMealReminders';

export type MealKey = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export const MEAL_KEYS: MealKey[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export interface MealReminderState {
  enabled: Record<MealKey, boolean>;
  times: Record<MealKey, string>;
}

const DEFAULT_MEAL_TIMES: Record<MealKey, string> = {
  breakfast: '08:00',
  lunch: '14:00',
  dinner: '20:00',
  snack: '17:00',
};

export function readMealReminders(): MealReminderState {
  const state: MealReminderState = {
    enabled: { breakfast: false, lunch: false, dinner: false, snack: false },
    times: { ...DEFAULT_MEAL_TIMES },
  };

  try {
    const raw = localStorage.getItem(MEAL_REMINDER_KEY);
    if (!raw) {
      return state;
    }

    const saved = JSON.parse(raw) as {
      enabled?: Partial<Record<MealKey, unknown>>;
      times?: Partial<Record<MealKey, unknown>>;
    };

    for (const meal of MEAL_KEYS) {
      state.enabled[meal] = saved.enabled?.[meal] === true;
      const time = saved.times?.[meal];
      if (typeof time === 'string' && TIME_PATTERN.test(time)) {
        state.times[meal] = time;
      }
    }
  } catch {
    return state;
  }

  return state;
}

/** Turns one meal's reminder on or off without disturbing the other three. */
export function writeMealReminderEnabled(meal: MealKey, enabled: boolean): MealReminderState {
  const state = readMealReminders();
  state.enabled[meal] = enabled;

  try {
    localStorage.setItem(MEAL_REMINDER_KEY, JSON.stringify({ enabled: state.enabled, times: state.times }));
  } catch {
    // As above: the page keeps showing what was clicked.
  }

  return state;
}

/** Local calendar day, the key a reminder remembers it already fired on. */
export function localDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${now.getFullYear()}-${month}-${day}`;
}

export function clockTime(now: Date): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Which reminders are due right now.
 *
 * A reminder is due when it is switched on, the clock reads exactly its time,
 * and it has not already fired today. Matching the whole minute rather than
 * "at or past" keeps a reminder from arriving late: opening the app at 20:00
 * does not replay the 10:00 water reminder.
 */
export function dueReminders(
  rules: ReminderRules,
  now: Date,
  firedOn: Partial<Record<ReminderKind, string>>,
): ReminderKind[] {
  const today = localDay(now);
  const time = clockTime(now);

  return (['sleep', 'exercise'] as ReminderKind[]).filter(
    (kind) => rules[kind].enabled && rules[kind].time === time && firedOn[kind] !== today,
  );
}

function readFired(): Partial<Record<ReminderKind, string>> {
  try {
    const raw = localStorage.getItem(FIRED_KEY);

    return raw ? (JSON.parse(raw) as Partial<Record<ReminderKind, string>>) : {};
  } catch {
    return {};
  }
}

function writeFired(fired: Partial<Record<ReminderKind, string>>): void {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(fired));
  } catch {
    // A reminder that cannot be remembered may fire twice; it must not throw.
  }
}

/**
 * The reminders the reader set in Settings, while the app is open.
 *
 * A browser notification needs the page to be running, so this is a reminder,
 * not a push: the Settings card says so in one line instead of promising
 * something a closed tab cannot do. The same tick also raises an in-app card,
 * so a reader who never granted notification permission still sees the nudge.
 *
 * The rules are re-read from storage on every tick, so switching a reminder on
 * or off in Settings takes effect without telling this service.
 */
@Injectable({ providedIn: 'root' })
export class ReminderService {
  private readonly translation = inject(TranslationService);
  private readonly appRef = inject(ApplicationRef);

  /** The reminder card currently on screen, or null. */
  readonly notice = signal<ReminderNotice | null>(null);

  private timer?: number;
  private hideTimer?: number;

  /** granted, denied, default (not asked yet) or unsupported. */
  permission(): NotificationPermission | 'unsupported' {
    return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  }

  /** Asks the browser once, and reports what it answered. */
  async askPermission(): Promise<NotificationPermission | 'unsupported'> {
    const current = this.permission();
    if (current !== 'default') {
      return current;
    }

    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  }

  start(): void {
    if (this.timer) {
      return;
    }

    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  stop(): void {
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
    this.dismiss();
  }

  dismiss(): void {
    if (this.hideTimer) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = undefined;
    }
    this.notice.set(null);
    this.render();
  }

  /** One pass of the clock. Public so a test can drive it without waiting. */
  tick(now: Date = new Date()): void {
    const rules = this.storedRules();
    const fired = readFired();
    const due = dueReminders(rules, now, fired);

    if (!due.length) {
      return;
    }

    const today = localDay(now);
    for (const kind of due) {
      fired[kind] = today;
    }
    writeFired(fired);

    const notice = this.message(due[0]);
    this.notice.set(notice);
    this.render();
    this.showBrowserNotification(notice);

    // The card clears itself so a forgotten tab does not keep a stale nudge.
    if (this.hideTimer) {
      window.clearTimeout(this.hideTimer);
    }
    this.hideTimer = window.setTimeout(() => {
      this.notice.set(null);
      this.render();
    }, 60000);
  }

  /**
   * Draws the card.
   *
   * The reminder arrives from a timer, which is outside the change-detection
   * pass a click or a page load starts, so the new value has to be drawn here
   * or it waits for something else on the page to redraw. Seen on the live
   * site: the card was raised and never painted.
   */
  private render(): void {
    try {
      this.appRef.tick();
    } catch {
      // Already inside a change-detection pass: the value will be drawn by it.
    }
  }

  private storedRules(): ReminderRules {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      const settings = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};

      return readReminders(settings['reminders']);
    } catch {
      return cloneReminders();
    }
  }

  private showBrowserNotification(notice: ReminderNotice): void {
    if (this.permission() !== 'granted') {
      return;
    }

    try {
      new Notification(notice.title, { body: notice.body, tag: `healthy-life-${notice.kind}` });
    } catch {
      // The in-app card already carries the reminder.
    }
  }

  private message(kind: ReminderKind): ReminderNotice {
    const ar = this.translation.language() === 'ar';

    switch (kind) {
      case 'sleep':
        return {
          kind,
          title: ar ? 'وقت النوم' : 'Time to wind down',
          body: ar ? 'اقفل الشاشة ونام بدري عشان توصل لهدف نومك.' : 'Close the screen early so you can reach your sleep goal.',
        };
      default:
        return {
          kind,
          title: ar ? 'وقت التمرين' : 'Time to move',
          body: ar ? 'التمرين بتاعك مستنيك.' : 'Your workout is waiting.',
        };
    }
  }
}
