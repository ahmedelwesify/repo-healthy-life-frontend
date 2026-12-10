import { Injectable, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

import { TranslationService } from './translation.service';

const BRAND_EN = 'Healthy Life';
const BRAND_AR = 'Healthy Life';

/** Route titles are written in English; this is the Arabic wording of each. */
const AR_TITLES: Record<string, string> = {
  'Sign In': 'تسجيل الدخول',
  'Create Account': 'إنشاء حساب',
  'Verify Email': 'تأكيد البريد الإلكتروني',
  'Reset Password': 'إعادة تعيين كلمة المرور',
  'Complete Profile': 'استكمال الملف الشخصي',
  Dashboard: 'لوحة التحكم',
  Analytics: 'التحليلات',
  Medical: 'طبي',
  Profile: 'ملفي الشخصي',
  Nutrition: 'التغذية',
  Workouts: 'التمارين',
  'Bro Split': 'برو سبليت',
  'Arnold Split': 'أرنولد سبليت',
  'Anterior / Posterior': 'أمامي / خلفي',
  'Push Pull Legs': 'دفع / سحب / أرجل',
  'Upper / Lower': 'علوي / سفلي',
  Cardio: 'الكارديو',
  Water: 'متابعة المياه',
  Sleep: 'النوم',
  Settings: 'الإعدادات',
  'Page not found': 'الصفحة غير موجودة',
};

/** Sets the tab title in the language the app is showing, and follows a language switch. */
@Injectable()
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly translation = inject(TranslationService);
  private current = '';

  constructor() {
    super();
    effect(() => {
      this.translation.language();
      this.apply();
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.current = this.buildTitle(snapshot) ?? '';
    this.apply();
  }

  private apply(): void {
    if (!this.current) {
      return;
    }
    const base = this.current.replace(/\s*·\s*Healthy Life$/, '');
    if (this.translation.language() === 'ar') {
      this.title.setTitle(`${AR_TITLES[base] ?? base} · ${BRAND_AR}`);
    } else {
      this.title.setTitle(`${base} · ${BRAND_EN}`);
    }
  }
}
