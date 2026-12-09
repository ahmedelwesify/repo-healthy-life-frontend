import { HlIcon } from '../../shared/hl-icon';

import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslationService } from '../../services/translation.service';
import { AiService, DailyPlan, DailyPlanRequest } from '../../services/ai.service';
import { DailyMetricsService } from '../../services/daily-metrics.service';
import { CountUpDirective } from '../../shared/count-up.directive';
import { RevealDirective } from '../../shared/reveal.directive';
import {
  WorkoutSessionService,
  workoutSplitLabelKey,
  workoutSplitRoute,
} from '../../services/workout-session.service';

interface Nutrients {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
}

interface StoredNutritionFood {
  id: string;
  foodId: string;
  name: string;
  brand: string;
  image: string | null;
  quantity: number;
  meal: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
  nutrients: Nutrients;
  loggedAt: string;
}

interface DashboardMeal {
  id: string;
  name: string;
  meal: string;
  calories: number;
  loggedAt: string;
}

interface WaterEntry {
  id: number;
  amountMl: number;
  createdAt: string;
}

interface SleepRecord {
  id: number;
  sleepTime: string;
  wakeTime: string;
  duration: number;
  date: string;
  quality: string;
}

interface CardioActivity {
  id: number;
  exerciseName: string;
  duration: number;
  distance: number | null;
  calories: number | null;
  date: string;
}

interface UserGoals {
  waterGoal?: number;
  sleepGoal?: number;
}

/**
 * The profile fields the daily plan needs, as the profile cache stores them.
 * Numbers, not labels: the cache keeps the API's own enums.
 */
interface PlanProfile {
  dateOfBirth?: string;
  heightCm?: number;
  currentWeightKg?: number;
  targetWeightKg?: number;
  gender?: number;
  activityLevel?: number;
  goal?: number;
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

interface WeeklyDay {
  date: string;
  dayLabel: string;
  calories: number;
  waterMl: number;
  sleepHours: number | null;
  cardioMinutes: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, CountUpDirective, RevealDirective, HlIcon, DecimalPipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard implements OnInit, OnDestroy {

  readonly translation = inject(TranslationService);
  private readonly workoutSessions = inject(WorkoutSessionService);
  private readonly metrics = inject(DailyMetricsService);
  private readonly ai = inject(AiService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** Water and sleep as the backend holds them, keyed by local YYYY-MM-DD. */
  private waterByDate = new Map<string, number>();
  private sleepByDate = new Map<string, number | null>();
  private waterFromServer = false;
  private sleepFromServer = false;

  /** True when the backend could not be read, so the card says so instead of 0. */
  waterUnavailable = false;
  sleepUnavailable = false;

  t(key: string): string {
    return this.translation.translate(key);
  }
  readonly Math = Math;

  // =====================================
  // Today's Nutrition
  // =====================================

  todayCalories = 0;
  todayProtein = 0;
  todayCarbs = 0;
  todayFat = 0;

  todayMeals: DashboardMeal[] = [];

  // =====================================
  // Today's Water
  // =====================================

  todayWaterMl = 0;
  waterGoalMl = 2500;

  // =====================================
  // Today's Sleep
  // =====================================

  todaySleepHours: number | null = null;
  sleepGoalHours = 8;

  // =====================================
  // Today's Plan
  // =====================================

  plan: DailyPlan | null = null;
  isLoadingPlan = false;
  planFailed = false;

  /** The plan needs a live AI service behind it, same gate as the other AI cards. */
  get planReady(): boolean {
    return this.ai.configured;
  }

  /**
   * The service's disclaimer is English only, so the app's own translation is
   * used in Arabic. In English the service's wording is shown as it sent it.
   */
  get planDisclaimerText(): string {
    if (this.translation.language() === 'ar') {
      return this.t('planDisclaimer');
    }

    return this.plan?.disclaimer || this.t('planDisclaimer');
  }

  // =====================================
  // Today's Cardio
  // =====================================

  todayCardioMinutes = 0;

  // =====================================
  // Weekly Overview
  // =====================================

  weeklyData: WeeklyDay[] = [];

  weeklyCaloriesMax = 0;
  weeklyWaterMax = 0;
  weeklySleepMax = 0;

  // =====================================
  // Macronutrients Chart
  // =====================================

  proteinPercentage = 0;
  carbsPercentage = 0;
  fatPercentage = 0;

  // =====================================
  // Initialization
  // =====================================

  /** True while the water and sleep cards wait for the backend read. */
  metricsLoading = true;

  /** 0 to 1 ramp that draws the macro ring from zero. */
  private ringReveal = 1;
  private ringFrame = 0;

  ngOnInit(): void {
    this.loadDashboardData();
    this.startRingReveal();
    void this.loadServerMetrics().then(() => this.loadDailyPlan());
  }

  ngOnDestroy(): void {
    if (this.ringFrame) {
      cancelAnimationFrame(this.ringFrame);
      this.ringFrame = 0;
    }
  }

  /**
   * Water and sleep are saved on the backend, so the cards read them from the
   * API instead of the localStorage keys nothing writes any more.
   */
  private async loadServerMetrics(): Promise<void> {
    try {
      const snapshot = await this.metrics.load();

      this.waterUnavailable = !snapshot.loadedWater;
      this.sleepUnavailable = !snapshot.loadedSleep;

      if (!snapshot.loadedWater && !snapshot.loadedSleep) {
        return;
      }

      this.waterByDate = snapshot.waterByDate;
      this.sleepByDate = snapshot.sleepByDate;
      this.waterFromServer = snapshot.loadedWater;
      this.sleepFromServer = snapshot.loadedSleep;

      this.loadWaterData();
      this.loadSleepData();
      this.loadWeeklyData();
    } finally {
      this.metricsLoading = false;
      this.cdr.markForCheck();
    }
  }

  /**
   * Sweeps the macro ring from zero. The ring is a conic gradient built in
   * TypeScript, so the ramp drives the gradient itself rather than a CSS
   * property the browser would have to interpolate.
   */
  private startRingReveal(): void {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      this.ringReveal = 1;
      return;
    }

    const duration = 240;
    const startedAt = performance.now();
    this.ringReveal = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      this.ringReveal = 1 - Math.pow(1 - progress, 2);
      this.cdr.markForCheck();

      if (progress < 1) {
        this.ringFrame = requestAnimationFrame(step);
        return;
      }

      this.ringReveal = 1;
      this.ringFrame = 0;
      this.cdr.markForCheck();
    };

    this.ringFrame = requestAnimationFrame(step);
  }

  private loadDashboardData(): void {
    this.loadNutritionData();
    this.loadWaterData();
    this.loadSleepData();
    this.loadCardioData();
    this.loadWeeklyData();
    this.loadWorkoutData();
  }

  // =====================================
  // Today's Workout
  // =====================================

  workoutTrainedToday = false;
  workoutInProgress = false;
  workoutHeadline = '';
  workoutMetaLine = '';
  workoutRoute = '/workouts';

  private loadWorkoutData(): void {
    const records = this.workoutSessions.todayRecords;
    const active = this.workoutSessions.activeSession;
    const record = records.length > 0 ? records[records.length - 1] : null;
    const source = record ?? active;

    if (!source) {
      this.workoutTrainedToday = false;
      this.workoutInProgress = false;
      this.workoutHeadline = this.t('dashTrainingNone');
      this.workoutMetaLine = this.t('dashTrainingNoneHint');
      this.workoutRoute = '/workouts';

      return;
    }

    const splitLabel = this.t(workoutSplitLabelKey(source.split));
    const dayLabel = source.dayTitleKey ? this.t(source.dayTitleKey) : '';
    const title = dayLabel ? `${splitLabel} · ${dayLabel}` : splitLabel;

    this.workoutRoute = workoutSplitRoute(source.split);
    this.workoutTrainedToday = !!record;
    this.workoutInProgress = !record;

    if (record) {
      const parts: string[] = [];

      if (records.length > 1) {
        parts.push(`${records.length} ${this.t('dashTrainingSessions')}`);
      }

      parts.push(title);
      parts.push(
        `${record.completedExercises.length} / ${record.exercises.length} ${this.t('dashTrainingExercises')}`,
      );

      const finishedAt = this.timeLabel(record.finishedAt);

      if (finishedAt) {
        parts.push(`${this.t('dashTrainingFinishedAt')} ${finishedAt}`);
      }

      this.workoutHeadline = this.t('dashTrainedToday');
      this.workoutMetaLine = parts.join(' · ');

      return;
    }

    this.workoutHeadline = this.t('dashTrainingInProgress');
    this.workoutMetaLine = `${title} · ${this.t('sessionStartedAt')} ${this.timeLabel(source.startedAt)}`;
  }

  private timeLabel(value: string): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return '';
    }

    return date.toLocaleTimeString(
      this.translation.language() === 'ar' ? 'ar-EG' : 'en-GB',
      { hour: '2-digit', minute: '2-digit' },
    );
  }

  // =====================================
  // Date Helpers
  // =====================================

  private getDateKey(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  private getTodayKey(): string {
    return this.getDateKey();
  }

  private isToday(dateValue: string): boolean {
    return this.isDateOnKey(dateValue, this.getTodayKey());
  }

  private isDateOnKey(value: string, dateKey: string): boolean {
    if (!value) {
      return false;
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value === dateKey;
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return false;
    }

    return this.getDateKey(date) === dateKey;
  }

  // =====================================
  // LocalStorage Helper
  // =====================================

  private readStorage<T>(key: string): T | null {
    try {
      const saved = localStorage.getItem(key);

      if (!saved) {
        return null;
      }

      return JSON.parse(saved) as T;
    } catch {
      return null;
    }
  }

  // =====================================
  // Nutrition Data
  // =====================================

  private loadNutritionData(): void {
    const savedFoods = this.readStorage<StoredNutritionFood[]>(
      'healthy-life-nutrition-log-v1'
    );

    if (!Array.isArray(savedFoods)) {
      this.resetNutritionData();
      return;
    }

    const todayFoods = savedFoods.filter(food =>
      food &&
      typeof food.id === 'string' &&
      typeof food.name === 'string' &&
      typeof food.loggedAt === 'string' &&
      this.isToday(food.loggedAt) &&
      food.nutrients
    );

    this.todayMeals = todayFoods
      .filter(food =>
        Number.isFinite(Number(food.nutrients.calories))
      )
      .map(food => ({
        id: food.id,
        name: food.name,
        meal: food.meal,
        calories: Number(food.nutrients.calories),
        loggedAt: food.loggedAt,
      }));

    this.todayCalories = this.todayMeals.reduce(
      (total, meal) => total + meal.calories,
      0
    );

    this.todayProtein = this.sumNutrient(todayFoods, 'protein');
    this.todayCarbs = this.sumNutrient(todayFoods, 'carbs');
    this.todayFat = this.sumNutrient(todayFoods, 'fat');

    this.updateMacroPercentages();
  }

  /**
   * Asks the AI service what is left of today's targets.
   *
   * The profile is read from the same cache the rest of the page uses and the
   * log totals are the ones already on screen, so the card cannot disagree with
   * the dashboard. Without a usable profile there is nothing honest to send, so
   * the card stays away instead of guessing a weight.
   */
  private async loadDailyPlan(): Promise<void> {
    if (!this.ai.configured || this.isLoadingPlan) {
      return;
    }

    const request = this.buildPlanRequest(
      this.readStorage<PlanProfile>('healthyLifeProfile')
    );

    if (!request) {
      return;
    }

    this.isLoadingPlan = true;
    this.planFailed = false;
    this.cdr.markForCheck();

    try {
      this.plan = await firstValueFrom(this.ai.dailyPlan(request));
    } catch {
      this.planFailed = true;
    } finally {
      this.isLoadingPlan = false;
      this.cdr.markForCheck();
    }
  }

  private buildPlanRequest(profile: PlanProfile | null): DailyPlanRequest | null {
    const weight = Number(profile?.currentWeightKg ?? profile?.targetWeightKg);
    const height = Number(profile?.heightCm);
    const age = this.ageFrom(profile?.dateOfBirth);

    if (!Number.isFinite(weight) || weight <= 0 ||
        !Number.isFinite(height) || height <= 0 || age === null) {
      return null;
    }

    return {
      weight_kg: weight,
      height_cm: height,
      age_years: age,
      sex: Number(profile?.gender) === 2 ? 'female' : 'male',
      activity_level: ACTIVITY_LEVELS[Number(profile?.activityLevel)] ?? 'moderate',
      goal: PLAN_GOALS[Number(profile?.goal)] ?? 'lose',
      water_target_ml: this.waterGoalMl,
      day: this.getTodayKey(),
      logged: {
        kcal: Math.round(this.todayCalories),
        protein_g: Math.round(this.todayProtein),
        carbs_g: Math.round(this.todayCarbs),
        fat_g: Math.round(this.todayFat),
        water_ml: Math.round(this.todayWaterMl),
        meals: this.todayMeals.length,
      },
    };
  }

  /** Whole years from a YYYY-MM-DD birth date, or null when it is not one. */
  private ageFrom(birthDate: string | undefined): number | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(birthDate ?? ''));

    if (!match) {
      return null;
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const today = new Date();
    let age = today.getFullYear() - year;

    if (today.getMonth() + 1 < month ||
        (today.getMonth() + 1 === month && today.getDate() < day)) {
      age -= 1;
    }

    return age > 0 && age < 120 ? age : null;
  }

  private sumNutrient(
    foods: StoredNutritionFood[],
    nutrient: 'protein' | 'carbs' | 'fat'
  ): number {
    return foods.reduce((total, food) => {
      const value = Number(food.nutrients?.[nutrient]);

      return total + (
        Number.isFinite(value) && value > 0 ? value : 0
      );
    }, 0);
  }

  private resetNutritionData(): void {
    this.todayMeals = [];

    this.todayCalories = 0;
    this.todayProtein = 0;
    this.todayCarbs = 0;
    this.todayFat = 0;

    this.updateMacroPercentages();
  }

  // =====================================
  // Water Data
  // =====================================

  private loadWaterData(): void {
    const todayKey = this.getTodayKey();

    // Water is saved on the backend now and nothing writes the old
    // localStorage keys any more, so a local read would only ever be zero.
    // When the read failed the card says so instead of showing that zero.
    this.todayWaterMl = this.waterFromServer
      ? this.waterByDate.get(todayKey) ?? 0
      : 0;

    const goals = this.readStorage<UserGoals>(
      'healthyLifeGoals'
    );

    const profile = this.readStorage<UserGoals>(
      'healthyLifeProfile'
    );

    const goalLiters = Number(
      goals?.waterGoal ?? profile?.waterGoal ?? 2.5
    );

    this.waterGoalMl =
      Number.isFinite(goalLiters) && goalLiters > 0
        ? Math.round(goalLiters * 1000)
        : 2500;
  }

  private calculateWaterTotal(
    entries: WaterEntry[] | null
  ): number {
    if (!Array.isArray(entries)) {
      return 0;
    }

    return entries.reduce((total, entry) => {
      const amount = Number(entry?.amountMl);

      return total + (
        Number.isFinite(amount) && amount > 0
          ? amount
          : 0
      );
    }, 0);
  }

  // =====================================
  // Sleep Data
  // =====================================

  private loadSleepData(): void {
    // Same as water: sleep lives on the backend, so there is nothing to fall
    // back to locally. A failed read is reported by the card, not as "no sleep".
    this.todaySleepHours = this.sleepFromServer
      ? this.sleepByDate.get(this.getTodayKey()) ?? null
      : null;

    const goals = this.readStorage<UserGoals>(
      'healthyLifeGoals'
    );

    const profile = this.readStorage<UserGoals>(
      'healthyLifeProfile'
    );

    const goal = Number(
      goals?.sleepGoal ?? profile?.sleepGoal ?? 8
    );

    this.sleepGoalHours =
      Number.isFinite(goal) && goal > 0
        ? goal
        : 8;
  }

  // =====================================
  // Cardio Data
  // =====================================

  private loadCardioData(): void {
    const activities = this.readStorage<CardioActivity[]>(
      'healthyLifeCardioActivities'
    );

    if (!Array.isArray(activities)) {
      this.todayCardioMinutes = 0;
      return;
    }

    this.todayCardioMinutes = activities
      .filter(activity =>
        activity &&
        activity.date === this.getTodayKey()
      )
      .reduce((total, activity) => {
        const duration = Number(activity.duration);

        return total + (
          Number.isFinite(duration) && duration > 0
            ? duration
            : 0
        );
      }, 0);
  }

  // =====================================
  // Weekly Data
  // =====================================

  private loadWeeklyData(): void {
    const days: WeeklyDay[] = [];

    const nutritionRecords = this.readStorage<StoredNutritionFood[]>(
      'healthy-life-nutrition-log-v1'
    );

    const sleepRecords = this.readStorage<SleepRecord[]>(
      'healthy-life-sleep-records'
    );

    const cardioActivities = this.readStorage<CardioActivity[]>(
      'healthyLifeCardioActivities'
    );

    for (let i = 6; i >= 0; i--) {
      const date = new Date();

      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - i);

      const dateKey = this.getDateKey(date);

      // Water
      const waterMl = this.waterFromServer
        ? this.waterByDate.get(dateKey) ?? 0
        : this.calculateWaterTotal(
            this.readStorage<WaterEntry[]>(`healthyLifeWaterEntries_${dateKey}`)
          );

      // Calories
      const dailyFoods = Array.isArray(nutritionRecords)
        ? nutritionRecords.filter(food =>
            food &&
            typeof food.loggedAt === 'string' &&
            this.isDateOnKey(food.loggedAt, dateKey) &&
            food.nutrients
          )
        : [];

      const calories = dailyFoods.reduce((total, food) => {
        const value = Number(food.nutrients.calories);

        return total + (
          Number.isFinite(value) && value > 0
            ? value
            : 0
        );
      }, 0);

      // Sleep
      let sleepHours: number | null;

      if (this.sleepFromServer) {
        sleepHours = this.sleepByDate.get(dateKey) ?? null;
      } else {
        const sleepRecord = Array.isArray(sleepRecords)
          ? sleepRecords.find(
              record => record?.date === dateKey
            )
          : undefined;

        const sleepDuration = sleepRecord
          ? Number(sleepRecord.duration)
          : null;

        sleepHours =
          sleepDuration !== null &&
          Number.isFinite(sleepDuration) &&
          sleepDuration >= 0
            ? sleepDuration
            : null;
      }

      // Cardio
      const cardioMinutes = Array.isArray(cardioActivities)
        ? cardioActivities
            .filter(activity =>
              activity?.date === dateKey
            )
            .reduce((total, activity) => {
              const duration = Number(activity.duration);

              return total + (
                Number.isFinite(duration) && duration > 0
                  ? duration
                  : 0
              );
            }, 0)
        : 0;

      days.push({
        date: dateKey,
        dayLabel: date.toLocaleDateString(this.translation.language() === 'ar' ? 'ar-EG' : undefined, {
          weekday: 'short',
        }),
        calories,
        waterMl,
        sleepHours,
        cardioMinutes,
      });
    }

    this.weeklyData = days;

    this.weeklyCaloriesMax = Math.max(
      ...days.map(day => day.calories),
      1
    );

    this.weeklyWaterMax = Math.max(
      ...days.map(day => day.waterMl),
      1
    );

    this.weeklySleepMax = Math.max(
      ...days.map(day => day.sleepHours ?? 0),
      1
    );
  }

  // =====================================
  // Progress Calculations
  // =====================================

  get waterProgress(): number {
    if (this.waterGoalMl <= 0) {
      return 0;
    }

    return Math.min(
      Math.round(
        (this.todayWaterMl / this.waterGoalMl) * 100
      ),
      100
    );
  }

  get sleepProgress(): number {
    if (
      this.sleepGoalHours <= 0 ||
      this.todaySleepHours === null
    ) {
      return 0;
    }

    return Math.min(
      Math.round(
        (this.todaySleepHours / this.sleepGoalHours) * 100
      ),
      100
    );
  }

  // =====================================
  // Weekly Totals
  // =====================================

  get weeklyWaterTotal(): number {
    return this.weeklyData.reduce(
      (total, day) => total + day.waterMl,
      0
    );
  }

  get weeklyCardioTotal(): number {
    return this.weeklyData.reduce(
      (total, day) => total + day.cardioMinutes,
      0
    );
  }

  get weeklySleepAverage(): number | null {
    const recordedDays = this.weeklyData.filter(
      day => day.sleepHours !== null
    );

    if (recordedDays.length === 0) {
      return null;
    }

    const total = recordedDays.reduce(
      (sum, day) => sum + (day.sleepHours ?? 0),
      0
    );

    return total / recordedDays.length;
  }

  get weeklyCaloriesTotal(): number {
    return this.weeklyData.reduce(
      (total, day) => total + day.calories,
      0
    );
  }

  // =====================================
  // Chart Helpers
  // =====================================

  getCaloriesBarHeight(calories: number): number {
    if (this.weeklyCaloriesMax <= 0) {
      return 0;
    }

    return Math.max(
      (calories / this.weeklyCaloriesMax) * 100,
      calories > 0 ? 3 : 0
    );
  }

  getWaterBarHeight(waterMl: number): number {
    if (this.weeklyWaterMax <= 0) {
      return 0;
    }

    return Math.max(
      (waterMl / this.weeklyWaterMax) * 100,
      waterMl > 0 ? 3 : 0
    );
  }

  getSleepBarHeight(hours: number | null): number {
    if (hours === null || this.weeklySleepMax <= 0) {
      return 0;
    }

    return Math.max(
      (hours / this.weeklySleepMax) * 100,
      hours > 0 ? 3 : 0
    );
  }

  // =====================================
  // Macronutrients Chart
  // =====================================

  updateMacroPercentages(): void {
    const proteinCalories = this.todayProtein * 4;
    const carbsCalories = this.todayCarbs * 4;
    const fatCalories = this.todayFat * 9;

    const total =
      proteinCalories +
      carbsCalories +
      fatCalories;

    if (total <= 0) {
      this.proteinPercentage = 0;
      this.carbsPercentage = 0;
      this.fatPercentage = 0;
      return;
    }

    this.proteinPercentage = Math.round(
      (proteinCalories / total) * 100
    );

    this.carbsPercentage = Math.round(
      (carbsCalories / total) * 100
    );

    this.fatPercentage =
      100 -
      this.proteinPercentage -
      this.carbsPercentage;
  }

  get macroChartGradient(): string {
    const proteinEnd = this.proteinPercentage * this.ringReveal;
    const carbsEnd =
      proteinEnd + this.carbsPercentage * this.ringReveal;

    return `conic-gradient(
      #2c3362 0% ${proteinEnd}%,
      #d9a25a ${proteinEnd}% ${carbsEnd}%,
      #6f99b8 ${carbsEnd}% 100%
    )`;
  }
}
