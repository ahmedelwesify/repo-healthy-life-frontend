import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AiService, DailyPlan, DailyPlanRequest, DailyPlanSuggestion } from '../../services/ai.service';
import { DailyMetricsService } from '../../services/daily-metrics.service';
import { TranslationService } from '../../services/translation.service';
import { HlIcon } from '../../shared/hl-icon';

/**
 * The plan of the day: a button on the page that opens a drawer over it.
 *
 * Same shape as the coach chat, on the other side of the page. The numbers are
 * the app's own log totals sent to POST /v1/daily-plan; the service decides what
 * is left and what to suggest, so the drawer never does the arithmetic itself.
 */
@Component({
  selector: 'app-plan-drawer',
  standalone: true,
  imports: [CommonModule, HlIcon],
  templateUrl: './plan-drawer.html',
  styleUrl: './plan-drawer.css',
})
export class PlanDrawer {
  private readonly ai = inject(AiService);
  private readonly metrics = inject(DailyMetricsService);
  private readonly translation = inject(TranslationService);
  private readonly cdr = inject(ChangeDetectorRef);

  isOpen = false;
  plan: DailyPlan | null = null;
  isLoading = false;
  failed = false;

  /** Nothing to plan against when no AI service is configured. */
  get aiReady(): boolean {
    return this.ai.configured;
  }

  /**
   * The service's disclaimer is English only, so the app's own translation is
   * used in Arabic. In English the service's wording is shown as it sent it.
   */
  get disclaimerText(): string {
    if (this.translation.language() === 'ar') {
      return this.t('planDisclaimer');
    }

    return this.plan?.disclaimer || this.t('planDisclaimer');
  }

  /** The plan's own sentence, in the language the app is showing. */
  get planMessage(): string {
    return this.inLanguage(this.plan?.message_ar, this.plan?.message_en);
  }

  /** The suggested dish's name, in the language the app is showing. */
  suggestionName(suggestion: DailyPlanSuggestion | null): string {
    return this.inLanguage(suggestion?.name_ar, suggestion?.name_en);
  }

  /** Why the service picked that dish, in the language the app is showing. */
  suggestionReason(suggestion: DailyPlanSuggestion | null): string {
    return this.inLanguage(suggestion?.reason_ar, suggestion?.reason_en);
  }

  /**
   * A remaining figure without its sign. Once the log passes a target the
   * service sends a negative number; the chip then shows how far over it is
   * instead of a negative amount still "left".
   */
  leftOrOver(value: number | null | undefined): number {
    const number = Number(value);

    return Number.isFinite(number) ? Math.abs(number) : 0;
  }

  /** "kcal left" while the figure is positive, "kcal over" once it is not. */
  remainingLabel(value: number | null | undefined, leftKey: string, overKey: string): string {
    return this.t(Number(value) < 0 ? overKey : leftKey);
  }

  /**
   * The service words every sentence twice; pick the one that matches the page.
   * Falls back to the other when the service sent only one of them.
   */
  private inLanguage(arabic: string | undefined, english: string | undefined): string {
    const preferred = this.translation.language() === 'ar' ? arabic : english;

    return preferred || english || arabic || '';
  }

  t(key: string): string {
    return this.translation.translate(key);
  }

  toggle(): void {
    this.isOpen ? this.close() : void this.open();
  }

  async open(): Promise<void> {
    this.isOpen = true;
    this.cdr.markForCheck();
    await this.load();
  }

  close(): void {
    this.isOpen = false;
    this.cdr.markForCheck();
  }

  /** Read on every open: the log may have changed since the last look. */
  private async load(): Promise<void> {
    if (!this.ai.configured || this.isLoading) {
      return;
    }

    this.isLoading = true;
    this.failed = false;
    this.cdr.markForCheck();

    try {
      const request = await this.buildRequest();

      if (!request) {
        this.failed = true;
        return;
      }

      this.plan = await firstValueFrom(this.ai.dailyPlan(request));
    } catch {
      this.failed = true;
    } finally {
      this.isLoading = false;
      this.cdr.markForCheck();
    }
  }

  private async buildRequest(): Promise<DailyPlanRequest | null> {
    const profile = this.readStorage<Record<string, unknown>>('healthyLifeProfile');
    const weight = Number(profile?.['currentWeightKg'] ?? profile?.['targetWeightKg']);
    const height = Number(profile?.['heightCm']);
    const age = this.ageFrom(String(profile?.['dateOfBirth'] ?? ''));

    if (!Number.isFinite(weight) || weight <= 0 ||
        !Number.isFinite(height) || height <= 0 || age === null) {
      return null;
    }

    const logged = await this.todayTotals();

    return {
      weight_kg: weight,
      height_cm: height,
      age_years: age,
      sex: Number(profile?.['gender']) === 2 ? 'female' : 'male',
      activity_level: ACTIVITY_LEVELS[Number(profile?.['activityLevel'])] ?? 'moderate',
      goal: PLAN_GOALS[Number(profile?.['goal'])] ?? 'lose',
      water_target_ml: this.waterGoalMl(),
      day: this.todayKey(),
      logged,
    };
  }

  /** Today's log as the pages already show it: the local meal log and the API's water. */
  private async todayTotals() {
    const today = this.todayKey();
    const foods = (this.readStorage<Array<Record<string, unknown>>>('healthy-life-nutrition-log-v1') ?? [])
      .filter((food) => food && this.isToday(String(food['loggedAt'] ?? ''), today));
    const nutrients = foods.map((food) => (food['nutrients'] ?? {}) as Record<string, unknown>);
    const sum = (key: string) => Math.round(
      nutrients.reduce((total, item) => {
        const value = Number(item[key]);
        return total + (Number.isFinite(value) && value > 0 ? value : 0);
      }, 0)
    );

    let water = 0;

    try {
      const snapshot = await this.metrics.load(true);
      water = snapshot.waterByDate.get(today) ?? 0;
    } catch {
      water = 0;
    }

    return {
      kcal: sum('calories'),
      protein_g: sum('protein'),
      carbs_g: sum('carbs'),
      fat_g: sum('fat'),
      water_ml: Math.round(water),
      meals: foods.length,
    };
  }

  private waterGoalMl(): number {
    const goals = this.readStorage<Record<string, unknown>>('healthyLifeGoals');
    const profile = this.readStorage<Record<string, unknown>>('healthyLifeProfile');
    const liters = Number(goals?.['waterGoal'] ?? profile?.['waterGoal'] ?? 2.5);

    return Number.isFinite(liters) && liters > 0 ? Math.round(liters * 1000) : 2500;
  }

  private todayKey(): string {
    const now = new Date();

    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
  }

  private isToday(value: string, today: string): boolean {
    if (!value) {
      return false;
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value === today;
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return false;
    }

    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-') === today;
  }

  /** Whole years from a YYYY-MM-DD birth date, or null when it is not one. */
  private ageFrom(birthDate: string): number | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);

    if (!match) {
      return null;
    }

    const today = new Date();
    let age = today.getFullYear() - Number(match[1]);

    if (today.getMonth() + 1 < Number(match[2]) ||
        (today.getMonth() + 1 === Number(match[2]) && today.getDate() < Number(match[3]))) {
      age -= 1;
    }

    return age > 0 && age < 120 ? age : null;
  }

  private readStorage<T>(key: string): T | null {
    try {
      const saved = localStorage.getItem(key);

      return saved ? (JSON.parse(saved) as T) : null;
    } catch {
      return null;
    }
  }
}

/** The profile cache's numbers to the words the AI service asks for. */
const ACTIVITY_LEVELS: Record<number, string> = {
  1: 'sedentary',
  2: 'light',
  3: 'moderate',
  4: 'active',
  5: 'very_active',
};

const PLAN_GOALS: Record<number, 'lose' | 'maintain' | 'gain'> = {
  1: 'lose',
  2: 'maintain',
  3: 'gain',
};
