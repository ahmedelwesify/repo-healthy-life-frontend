import { HlIcon } from '../../shared/hl-icon';
import { ChangeDetectorRef, Component, HostListener, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  TranslationService,
  Language,
} from '../../services/translation.service';
import { AuthService } from '../../services/auth.service';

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

  /** Which password fields are shown in clear text. */
  showPassword: Record<string, boolean> = {};

  togglePasswordVisibility(field: string): void {
    this.showPassword[field] = !this.showPassword[field];
    this.cdr.markForCheck();
  }

  /** The person's own name in Arabic, used by the Arabic coach welcome. */
  nameAr = '';

  saveMessage = '';

  /** The change-password form. */
  currentPassword = '';
  newPassword = '';
  confirmPassword = '';
  changingPassword = false;
  passwordMessage = '';
  passwordState: 'idle' | 'error' | 'done' = 'idle';

  private saveMessageTimeout?: number;
  private readonly auth = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);
  showResetConfirmation = false;

  constructor() {
    this.loadSettings();
    this.nameAr = this.readNameAr();

    // Keep the selected language synchronized with the shared service.
    this.language = this.translation.language();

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

  /** True when the form has everything it needs and the two new passwords match. */
  get canChangePassword(): boolean {
    return (
      this.currentPassword.length > 0 &&
      this.newPassword.length >= 8 &&
      this.newPassword === this.confirmPassword
    );
  }

  /** The line under the form: what is missing, or what went wrong. */
  get passwordHint(): string {
    const ar = this.language === 'ar';
    // What is wrong with the form right now comes before what the last attempt
    // said: an old refusal must not hide the field the reader is fixing.
    if (this.newPassword && this.newPassword.length < 8) {
      return ar ? 'كلمة المرور الجديدة لازم 8 حروف على الأقل.' : 'The new password needs at least 8 characters.';
    }
    if (this.confirmPassword && this.newPassword !== this.confirmPassword) {
      return ar ? 'كلمتا المرور مش زي بعض.' : 'The two passwords do not match.';
    }
    if (this.passwordState === 'done') {
      return ar ? 'تم تغيير كلمة المرور.' : 'Your password has been changed.';
    }
    if (this.passwordState === 'error') {
      return ar
        ? 'مقدرناش نغيّر كلمة المرور. اتأكد من كلمة المرور الحالية وجرب تاني.'
        : 'Could not change the password. Check the current password and try again.';
    }
    return '';
  }

  /** A new attempt clears what the last one said. */
  onPasswordInput(): void {
    if (this.passwordState !== 'idle') {
      this.passwordState = 'idle';
      this.cdr.markForCheck();
    }
  }

  async changePassword(): Promise<void> {
    if (!this.canChangePassword || this.changingPassword) {
      return;
    }

    this.changingPassword = true;
    this.passwordState = 'idle';
    this.cdr.markForCheck();

    const changed = await this.auth.changePassword(
      this.currentPassword,
      this.newPassword,
      this.confirmPassword,
    );

    this.changingPassword = false;
    this.passwordState = changed ? 'done' : 'error';

    if (changed) {
      this.currentPassword = '';
      this.newPassword = '';
      this.confirmPassword = '';
    }

    this.cdr.markForCheck();
  }
}
