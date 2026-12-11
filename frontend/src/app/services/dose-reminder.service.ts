import { Injectable } from '@angular/core';

/**
 * Browser notifications for a dose that is due, while the app is open.
 *
 * The real reminder for a closed app has to come from the server; this only
 * covers the case where the reader has the site open, and the card says so
 * next to the switch instead of promising more.
 */
@Injectable({ providedIn: 'root' })
export class DoseReminderService {
  supported(): boolean {
    return typeof Notification !== 'undefined';
  }

  permission(): NotificationPermission | 'unsupported' {
    return this.supported() ? Notification.permission : 'unsupported';
  }

  /** Asks once, then remembers the browser's answer. */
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

    return permission === 'granted';
  }

  show(title: string, body: string): boolean {
    if (!this.supported() || Notification.permission !== 'granted') {
      return false;
    }

    try {
      new Notification(title, { body, tag: 'healthy-life-dose' });
      return true;
    } catch {
      return false;
    }
  }
}
