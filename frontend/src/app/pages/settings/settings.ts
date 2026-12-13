import { HlIcon } from '../../shared/hl-icon';
import {
  MEAL_KEYS,
  MealKey,
  MealReminderState,
  ReminderKind,
  ReminderRules,
  ReminderService,
  WaterReminderState,
  cloneReminders,
  readMealReminders,
  readReminders,
  readWaterReminder,
  writeMealReminderEnabled,
  writeWaterReminder,
} from '../../services/reminder.service';
import { MedicationsService, ServerMedication } from '../../services/medications.service';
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
  private readonly medications = inject(MedicationsService);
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

  /** The sleep and exercise reminders, which nothing else defines. */
  reminders: ReminderRules = cloneReminders();

  /** The Water page's reminder, shown here and controlled from here. */
  waterReminder: WaterReminderState = readWaterReminder();

  /** The Nutrition page's per-meal reminders, shown here and controlled here. */
  mealReminders: MealReminderState = readMealReminders();

  /** Every medicine on the account, with its own times and reminder switch. */
  medicines: ServerMedication[] = [];

  /** True once the medicine list has answered, so the row can say "none yet". */
  medicinesLoaded = false;

  /** What the browser said about notifications, so the card can be honest. */
  reminderPermission: NotificationPermission | 'unsupported' = 'default';

  /** The person's own name in Arabic, used by the Arabic coach welcome. */
  nameAr = '';

  saveMessage = '';

  private saveMessageTimeout?: number;
  showResetConfirmation = false;

  constructor() {
    this.loadSettings();
    this.loadMedicines();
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
      this.waterReminder = readWaterReminder();
      this.mealReminders = readMealReminders();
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

  /** Turns the Water page's reminder on or off, writing that page's own record. */
  async toggleWaterReminder(enabled: boolean): Promise<void> {
    this.waterReminder = { ...this.waterReminder, enabled };
    writeWaterReminder(this.waterReminder);

    if (enabled) {
      this.reminderPermission = await this.reminderService.askPermission();
      this.cdr.markForCheck();
    }
  }

  /** Turns one meal's reminder on or off in the record Nutrition reads. */
  async toggleMealReminder(meal: MealKey, enabled: boolean): Promise<void> {
    this.mealReminders = writeMealReminderEnabled(meal, enabled);

    if (enabled) {
      this.reminderPermission = await this.reminderService.askPermission();
      this.cdr.markForCheck();
    }
  }

  /** Turns a medicine's reminder on or off on the medicine itself. */
  async toggleMedicineReminder(medicine: ServerMedication, enabled: boolean): Promise<void> {
    const updated = await this.medications.update(medicine.id, {
      name: medicine.name ?? '',
      dose: medicine.dose ?? '',
      times: medicine.times ?? [],
      note: medicine.note ?? '',
      remind: enabled,
    });

    if (updated) {
      this.medicines = this.medicines.map((item) => (item.id === updated.id ? updated : item));
    }

    if (enabled) {
      this.reminderPermission = await this.reminderService.askPermission();
    }

    this.cdr.markForCheck();
  }

  /** The meal rows in the order the Nutrition page lists them. */
  get mealRows(): MealKey[] {
    return MEAL_KEYS;
  }

  /** "Every 30 minutes", the Water page's own interval. */
  get waterIntervalLabel(): string {
    const minutes = this.waterReminder.intervalMinutes;

    return this.language === 'ar'
      ? `كل ${minutes} دقيقة`
      : `Every ${minutes} minutes`;
  }

  /** The time a meal reminder fires, as Nutrition has it. */
  mealTime(meal: MealKey): string {
    return this.mealReminders.times[meal];
  }

  /** A medicine's own times, or a plain statement that it has none. */
  medicineTimes(medicine: ServerMedication): string {
    const times = medicine.times ?? [];

    if (times.length === 0) {
      return this.language === 'ar' ? 'من غير وقت محدد' : 'No time set';
    }

    return times.join(', ');
  }

  private loadMedicines(): void {
    void this.medications.list().then((list) => {
      this.medicines = list ?? [];
      this.medicinesLoaded = true;
      this.cdr.markForCheck();
    });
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
