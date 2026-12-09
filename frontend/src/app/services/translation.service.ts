import { Injectable, signal } from '@angular/core';

import { ar } from '../i18n/ar';
import { en } from '../i18n/en';

export type Language = 'en' | 'ar';

@Injectable({
  providedIn: 'root',
})
export class TranslationService {
  private readonly storageKey = 'healthyLifeSettings';

  readonly language = signal<Language>(this.loadLanguage());

  private readonly translations: Record<Language, Record<string, string>> = { en, ar };;

  constructor() {
    this.applyDocumentLanguage();
  }

  setLanguage(language: Language): void {
    this.language.set(language);
    this.applyDocumentLanguage();
    this.saveLanguage(language);
  }

  toggleLanguage(): void {
    this.setLanguage(this.language() === 'en' ? 'ar' : 'en');
  }

  translate(key: string): string {
    return (
      this.translations[this.language()][key] ??
      this.translations.en[key] ??
      key
    );
  }

  private applyDocumentLanguage(): void {
    const language = this.language();

    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }

  private loadLanguage(): Language {
    try {
      const saved = localStorage.getItem(this.storageKey);

      if (saved) {
        const settings = JSON.parse(saved);
        return settings.language === 'ar' ? 'ar' : 'en';
      }
    } catch (error) {
      console.error('Unable to load language:', error);
    }

    return 'en';
  }

  private saveLanguage(language: Language): void {
    try {
      const saved = localStorage.getItem(this.storageKey);
      const settings = saved ? JSON.parse(saved) : {};

      localStorage.setItem(
        this.storageKey,
        JSON.stringify({
          ...settings,
          language,
        }),
      );
    } catch (error) {
      console.error('Unable to save language:', error);
    }
  }
}
