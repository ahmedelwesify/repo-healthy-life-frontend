import { HlIcon } from '../../shared/hl-icon';
import {
  ReminderKind,
  ReminderRules,
  ReminderService,
  cloneReminders,
  readReminders,
} from '../../services/reminder.service';
import { ChangeDetectorRef, Component, HostListener, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  TranslationService,
  Language,
} from '../../services/translation.service';

type Theme = 'light' | 'dark';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, HlIcon],
  templateUrl: './settings.html',
  styleUrl: './settings.css',
})
export class Settings implements OnDestroy {
  readonly translation = inject(TranslationService);

  /** The service that raises a reminder while the app is open. */
  private readonly reminderService = inject(ReminderService);
  private readonly cdr = inject(ChangeDetectorRef);

  theme: Theme = 'light';
  language: Language = 'en';

  emailNotifications = true;
  waterReminders = true;
  sleepReminders = true;
  workoutReminders = false;
  weeklyReports = true;

  profileVisibility: 'private' | 'public' = 'private';

  /** Off means the microphone in Nutrition refuses to start. */
  voiceLogging = true;

  /** The water, sleep and exercise reminders, with their times. */
  reminders: ReminderRules = cloneReminders();

  /** What the browser said about notifications, so the card can be honest. */
  reminderPermission: NotificationPermission | 'unsupported' = 'default';

  /** The person's own name in Arabic, used by the Arabic coach welcome. */
  nameAr = '';

  saveMessage = '';

  private saveMessageTimeout?: number;
  showResetConfirmation = false;

  constructor() {
    this.loadSettings();
    this.nameAr = this.readNameAr();

    // Keep the selected language synchronized with the shared service.
    this.language = this.translation.language();

    this.reminderPermission = this.reminderService.permission();

    this.applyTheme();
    this.translation.setLanguage(this.language);
  }

  ngOnDestroy(): void {
    if (this.saveMessageTimeout) {
      window.clearTimeout(this.saveMessageTimeout);
      this.saveMessageTimeout = undefined;
    }
  }

  loadSettings(): void {
    try {
      const saved = localStorage.getItem('healthyLifeSettings');

      if (!saved) {
        return;
      }

      const settings = JSON.parse(saved);

      this.theme = settings.theme === 'dark' ? 'dark' : 'light';
      this.language = settings.language === 'ar' ? 'ar' : 'en';

      this.emailNotifications = settings.emailNotifications ?? true;
      this.waterReminders = settings.waterReminders ?? true;
      this.sleepReminders = settings.sleepReminders ?? true;
      this.workoutReminders = settings.workoutReminders ?? false;
      this.weeklyReports = settings.weeklyReports ?? true;

      this.profileVisibility =
        settings.profileVisibility === 'public' ? 'public' : 'private';

      this.voiceLogging = settings.voiceLogging !== false;

      this.reminders = readReminders(settings.reminders);
    } catch (error) {
      console.error('Unable to load saved settings:', error);
    }
  }

  saveSettings(): void {
    const settings = {
      theme: this.theme,
      language: this.language,
      emailNotifications: this.emailNotifications,
      waterReminders: this.waterReminders,
      sleepReminders: this.sleepReminders,
      workoutReminders: this.workoutReminders,
      weeklyReports: this.weeklyReports,
      profileVisibility: this.profileVisibility,
      voiceLogging: this.voiceLogging,
      reminders: this.reminders,
    };

    try {
      localStorage.setItem('healthyLifeSettings', JSON.stringify(settings));

      this.applyTheme();
      this.translation.setLanguage(this.language);

      this.saveMessage =
        this.language === 'ar'
          ? 'اتحفظت الإعدادات على الجهاز.'
          : 'Your settings are saved on this device.';

      this.saveMessageTimeout = window.setTimeout(() => {
        this.saveMessage = '';
      }, 3000);
    } catch (error) {
      console.error('Unable to save settings:', error);

      this.saveMessage =
        this.language === 'ar'
          ? 'تعذر حفظ الإعدادات. حاول مرة أخرى.'
          : 'Unable to save settings. Please try again.';
    }
  }

  /**
   * Keeps the Arabic name in the local profile the app already reads.
   *
   * Nothing is sent to the backend: the profile cache is a plain object in
   * localStorage, so the name is merged into it and survives a reload. An
   * empty value removes the field, which puts the Latin saved name back in
   * charge of the greeting.
   */
  setNameAr(value: string): void {
    this.nameAr = value;

    try {
      const raw = localStorage.getItem('healthyLifeProfile');
      const profile = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      const trimmed = value.trim();

      if (trimmed) {
        profile['nameAr'] = trimmed;
      } else {
        delete profile['nameAr'];
      }

      localStorage.setItem('healthyLifeProfile', JSON.stringify(profile));
    } catch (error) {
      console.error('Unable to save the Arabic name:', error);
    }
  }

  private readNameAr(): string {
    try {
      const raw = localStorage.getItem('healthyLifeProfile');
      const profile = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;

      return String(profile?.['nameAr'] ?? '').trim();
    } catch {
      return '';
    }
  }

  toggleTheme(): void {
    this.theme = this.theme === 'light' ? 'dark' : 'light';
    this.applyTheme();
    this.saveSettings();
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.applyTheme();
    this.saveSettings();
  }

  private applyTheme(): void {
    document.documentElement.setAttribute('data-theme', this.theme);
  }

  setLanguage(language: Language): void {
    this.language = language;
    this.translation.setLanguage(language);
    this.saveSettings();
  }

  resetSettings(): void {
    this.theme = 'light';
    this.language = 'en';

    this.emailNotifications = true;
    this.waterReminders = true;
    this.sleepReminders = true;
    this.workoutReminders = false;
    this.weeklyReports = true;

    this.profileVisibility = 'private';
    this.voiceLogging = true;
    this.reminders = cloneReminders();
    this.showResetConfirmation = false;

    this.saveSettings();
  }

  cancelReset(): void {
    this.showResetConfirmation = false;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.showResetConfirmation) {
      this.cancelReset();
    }
  }

  confirmReset(): void {
    this.resetSettings();
  }

  /**
   * Turns one reminder on or off.
   *
   * Asking for notification permission is part of turning one on, because the
   * browser only shows that prompt in answer to something the reader did. A
   * refused permission does not turn the reminder off: the in-app card still
   * fires, and the card says plainly that the browser is blocking the rest.
   */
  async toggleReminder(kind: ReminderKind, enabled: boolean): Promise<void> {
    this.reminders[kind].enabled = enabled;

    // Saved before the browser is asked: the in-app reminder works without
    // permission, and a prompt that is ignored or never answered must not
    // leave a switch that looks on but was never stored.
    this.saveSettings();

    if (enabled) {
      this.reminderPermission = await this.reminderService.askPermission();
      this.cdr.markForCheck();
    }
  }

  /** A new time is saved as soon as it is picked. */
  onReminderTimeChange(): void {
    this.saveSettings();
  }
}
