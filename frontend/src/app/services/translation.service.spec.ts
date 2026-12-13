import { TestBed } from '@angular/core/testing';

import { TranslationService } from './translation.service';

describe('TranslationService', () => {
  const storageKey = 'healthyLifeSettings';

  function createService(): TranslationService {
    TestBed.resetTestingModule();
    return TestBed.inject(TranslationService);
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  it('starts in English and left-to-right when nothing is saved', () => {
    const service = createService();

    expect(service.language()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(service.translate('done')).toBe('Done');
  });

  it('switches to Arabic, sets RTL and translates keys', () => {
    const service = createService();

    service.setLanguage('ar');

    expect(service.language()).toBe('ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(service.translate('done')).toBe('تم');
  });

  it('toggles between English and Arabic', () => {
    const service = createService();

    service.toggleLanguage();
    expect(service.language()).toBe('ar');

    service.toggleLanguage();
    expect(service.language()).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('saves the language without erasing other saved settings', () => {
    localStorage.setItem(storageKey, JSON.stringify({ theme: 'dark', waterReminders: false }));
    const service = createService();

    service.setLanguage('ar');

    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    expect(saved.language).toBe('ar');
    expect(saved.theme).toBe('dark');
    expect(saved.waterReminders).toBe(false);
  });

  it('restores the saved language on startup', () => {
    localStorage.setItem(storageKey, JSON.stringify({ language: 'ar' }));

    const service = createService();

    expect(service.language()).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('falls back to English when the saved settings are broken', () => {
    localStorage.setItem(storageKey, '{not valid json');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const service = createService();

    expect(service.language()).toBe('en');
    consoleError.mockRestore();
  });

  it('returns the key itself when a translation is missing', () => {
    const service = createService();

    expect(service.translate('thisKeyDoesNotExist')).toBe('thisKeyDoesNotExist');
  });
});
