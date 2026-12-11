import { Injectable } from '@angular/core';

const STORAGE_KEY = 'healthy-life-vitals-reminder-v1';

interface ReminderState {
  enabled: boolean;
  /** Local YYYY-MM-DD of the last notification shown, so one day brings one. */
  lastShown: string;
}

/**
 * The daily "log your pressure and sugar" nudge, while the app is open.
 *
 * A browser notification needs the page to be running, so this is a reminder,
 * not a push: it fires when the reader opens the app on a day they have not
 * logged yet, and it never fires twice on the same day. A notification that
 * arrives with the app closed has to come from the server; the card says so
 * next to the switch instead of promising something this cannot do.
 *
 * Everything here is guarded, because Notification does not exist in every
 * browser and does not exist at all in the test runner.
 */
@Injectable({ providedIn: 'root' })
export class VitalsReminderService {
  /** True when the reader turned the nudge on. */
  enabled(): boolean {
    return this.load().enabled;
  }

  /** granted, denied, default (not asked yet), or unsupported. */
  permission(): NotificationPermission | 'unsupported' {
    if (!this.supported()) {
      return 'unsupported';
    }

    return Notification.permission;
  }

  /**
   * Asks the browser for permission and remembers the choice.
   * Returns true when the nudge is now on.
   */
  async enable(): Promise<boolean> {
    if (!this.supported()) {
      return false;
    }

    let permission = Notification.permission;
    if (permission === 'default') {
      try {
        permission = await Notification.requestPermission();
      } catch {
        return false;
      }
    }

    if (permission !== 'granted') {
      return false;
    }

    this.save({ ...this.load(), enabled: true });
    return true;
  }

  disable(): void {
    this.save({ ...this.load(), enabled: false });
  }

  /** True when a notification for this day has not been shown yet. */
  due(today: string): boolean {
    const state = this.load();
    return state.enabled && state.lastShown !== today && this.permission() === 'granted';
  }

  /** Shows one notification. Returns true when the browser accepted it. */
  show(title: string, body: string): boolean {
    if (!this.supported() || Notification.permission !== 'granted') {
      return false;
    }

    try {
      new Notification(title, { body, tag: 'healthy-life-vitals' });
      return true;
    } catch {
      // Some browsers only allow notifications from a service worker; the
      // in-app banner still does its job, so nothing breaks here.
      return false;
    }
  }

  /** Records that this day's notification has been shown. */
  markShown(today: string): void {
    this.save({ ...this.load(), lastShown: today });
  }

  private supported(): boolean {
    return typeof Notification !== 'undefined';
  }

  private load(): ReminderState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as Partial<ReminderState>) : null;
      return {
        enabled: parsed?.enabled === true,
        lastShown: typeof parsed?.lastShown === 'string' ? parsed.lastShown : '',
      };
    } catch {
      return { enabled: false, lastShown: '' };
    }
  }

  private save(state: ReminderState): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // A blocked storage must not break the card.
    }
  }
}
