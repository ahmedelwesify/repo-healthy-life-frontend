import { HlIcon } from '../../shared/hl-icon';
import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslationService } from '../../services/translation.service';
import { CountUpDirective } from '../../shared/count-up.directive';
import { RevealDirective } from '../../shared/reveal.directive';
import { DailyMetricsService } from '../../services/daily-metrics.service';

interface StoredNutritionFood {
  id: string;
  foodId: string;
  name: string;
  brand: string;
  image: string | null;
  quantity: number;
  meal: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
  nutrients: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number | null;
    sugar: number | null;
  };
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

interface StoredProfile {
  currentWeightKg?: number | null;
  weight?: number | null;
}

export interface WeightPoint {
  date: string;
  weightKg: number;
}

export interface AnalyticsDay {
  date: string;
  axisLabel: string;
  showAxisLabel: boolean;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  mealsLogged: number;
  waterMl: number;
  waterLogged: boolean;
  sleepHours: number | null;
  cardioMinutes: number;
  habitsLogged: number;
}

export interface AnalyticsSummary {
  days: number;
  avgCalories: number;
  daysWithMeals: number;
  highestCalories: number;
  waterAvgMl: number;
  waterGoalMl: number;
  waterGoalDays: number;
  waterGoalPct: number;
  sleepAvgHours: number | null;
  sleepNights: number;
  cardioTotalMinutes: number;
  cardioDays: number;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  consistencyPct: number;
  daysTracked: number;
}

interface ChartPoint {
  x: number;
  y: number;
  value: number;
}

interface ChartSegment {
  line: string;
  area: string;
}

interface ChartGridLine {
  y: number;
  label: string;
}

const EMPTY_SUMMARY: AnalyticsSummary = {
  days: 0,
  avgCalories: 0,
  daysWithMeals: 0,
  highestCalories: 0,
  waterAvgMl: 0,
  waterGoalMl: 2500,
  waterGoalDays: 0,
  waterGoalPct: 0,
  sleepAvgHours: null,
  sleepNights: 0,
  cardioTotalMinutes: 0,
  cardioDays: 0,
  proteinPct: 0,
  carbsPct: 0,
  fatPct: 0,
  consistencyPct: 0,
  daysTracked: 0,
};

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [RouterLink, CountUpDirective, RevealDirective, HlIcon],
  templateUrl: './analytics.html',
  styleUrl: './analytics.css',
})
export class Analytics implements OnInit, OnDestroy {

  readonly translation = inject(TranslationService);

  t(key: string): string {
    return this.translation.translate(key);
  }

  private readonly nutritionKey = 'healthy-life-nutrition-log-v1';
  private readonly sleepKey = 'healthy-life-sleep-records';
  private readonly cardioKey = 'healthyLifeCardioActivities';
  private readonly waterKeyPrefix = 'healthyLifeWaterEntries_';
  private readonly goalsKey = 'healthyLifeGoals';
  private readonly profileKey = 'healthyLifeProfile';
  private readonly weightHistoryKey = 'healthy-life-weight-history-v1';

  private readonly metrics = inject(DailyMetricsService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** Water and sleep as the backend holds them, keyed by local YYYY-MM-DD. */
  private waterByDate = new Map<string, number>();
  private sleepByDate = new Map<string, number | null>();
  private waterFromServer = false;
  private sleepFromServer = false;

  readonly rangeOptions = [
    { days: 7, key: 'anaRange7' },
    { days: 30, key: 'anaRange30' },
  ];

  rangeDays = 7;

  days: AnalyticsDay[] = [];
  summary: AnalyticsSummary = { ...EMPTY_SUMMARY };
  previousSummary: AnalyticsSummary = { ...EMPTY_SUMMARY };

  weightPoints: WeightPoint[] = [];
  currentWeightKg: number | null = null;
  weightChangeKg: number | null = null;

  private readonly wideChart = {
    width: 760,
    height: 280,
    left: 46,
    right: 18,
    top: 18,
    bottom: 34,
  };

  private readonly narrowChart = {
    width: 440,
    height: 300,
    left: 44,
    right: 12,
    top: 16,
    bottom: 38,
  };

  isCompact = false;

  get chart(): { width: number; height: number; left: number; right: number; top: number; bottom: number } {
    return this.isCompact ? this.narrowChart : this.wideChart;
  }

  private compactQuery: MediaQueryList | null = null;

  private readonly onViewportChange = (event: MediaQueryListEvent): void => {
    if (event.matches === this.isCompact) {
      return;
    }

    this.isCompact = event.matches;
    this.rebuild();
  };

  calorieMax = 1;
  calorieGrid: ChartGridLine[] = [];
  calorieSegments: ChartSegment[] = [];
  calorieDots: ChartPoint[] = [];
  calorieGoalY: number | null = null;

  waterMax = 1;
  waterGoalBottom = 0;

  weightMin = 0;
  weightMax = 1;
  weightGrid: ChartGridLine[] = [];
  weightSegments: ChartSegment[] = [];
  weightDots: ChartPoint[] = [];

  macroGradient = '';

  ngOnInit(): void {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.compactQuery = window.matchMedia('(max-width: 720px)');
      this.isCompact = this.compactQuery.matches;
      this.compactQuery.addEventListener('change', this.onViewportChange);
    }

    this.rebuild();
    void this.loadServerMetrics();
  }

  ngOnDestroy(): void {
    this.compactQuery?.removeEventListener('change', this.onViewportChange);
  }

  setRange(days: number): void {
    if (days === this.rangeDays) {
      return;
    }

    this.rangeDays = days;
    this.rebuild();
  }

  /**
   * Water and sleep live on the backend, so the charts read them from the API
   * instead of the localStorage keys nothing writes any more.
   */
  private async loadServerMetrics(): Promise<void> {
    const snapshot = await this.metrics.load();

    if (!snapshot.loadedWater && !snapshot.loadedSleep) {
      return;
    }

    this.waterByDate = snapshot.waterByDate;
    this.sleepByDate = snapshot.sleepByDate;
    this.waterFromServer = snapshot.loadedWater;
    this.sleepFromServer = snapshot.loadedSleep;

    this.rebuild();
    this.cdr.markForCheck();
  }

  // =====================================
  // Rebuild
  // =====================================

  private rebuild(): void {
    const loaded = this.loadDays(this.rangeDays * 2);

    this.days = loaded.slice(this.rangeDays);
    const previous = loaded.slice(0, this.rangeDays);

    this.summary = this.buildSummary(this.days);
    this.previousSummary = this.buildSummary(previous);

    this.loadWeight();

    this.buildCalorieChart();
    this.buildWaterChart();
    this.buildWeightChart();
    this.buildMacroChart();
  }

  // =====================================
  // Date Helpers
  // =====================================

  private dateKey(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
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

    return this.dateKey(date) === dateKey;
  }

  // =====================================
  // LocalStorage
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

  private writeStorage(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.error('Unable to save analytics data:', error);
    }
  }

  // =====================================
  // Day Loading
  // =====================================

  loadDays(count: number): AnalyticsDay[] {
    const nutrition = this.readStorage<StoredNutritionFood[]>(this.nutritionKey);
    const sleep = this.readStorage<SleepRecord[]>(this.sleepKey);
    const cardio = this.readStorage<CardioActivity[]>(this.cardioKey);
    const goals = this.readStorage<UserGoals>(this.goalsKey);
    const profile = this.readStorage<UserGoals>(this.profileKey);

    const waterGoalLiters = Number(goals?.waterGoal ?? profile?.waterGoal ?? 2.5);
    const waterGoalMl =
      Number.isFinite(waterGoalLiters) && waterGoalLiters > 0
        ? Math.round(waterGoalLiters * 1000)
        : 2500;

    const nutritionLog = Array.isArray(nutrition) ? nutrition : [];
    const sleepRecords = Array.isArray(sleep) ? sleep : [];
    const cardioRecords = Array.isArray(cardio) ? cardio : [];

    const days: AnalyticsDay[] = [];
    const today = new Date();
    today.setHours(12, 0, 0, 0);

    const locale = this.translation.language() === 'ar' ? 'ar-EG' : undefined;

    for (let offset = count - 1; offset >= 0; offset--) {
      const date = new Date(today);
      date.setDate(date.getDate() - offset);

      const key = this.dateKey(date);
      const index = count - 1 - offset;

      const dailyFoods = nutritionLog.filter(food =>
        food &&
        typeof food.loggedAt === 'string' &&
        this.isDateOnKey(food.loggedAt, key) &&
        food.nutrients
      );

      const calories = dailyFoods.reduce((total, food) => {
        const value = Number(food.nutrients.calories);

        return total + (Number.isFinite(value) && value > 0 ? value : 0);
      }, 0);

      const protein = this.sumMacro(dailyFoods, 'protein');
      const carbs = this.sumMacro(dailyFoods, 'carbs');
      const fat = this.sumMacro(dailyFoods, 'fat');

      const waterEntries = this.readStorage<WaterEntry[]>(`${this.waterKeyPrefix}${key}`);
      const waterMl = this.waterFromServer
        ? this.waterByDate.get(key) ?? 0
        : this.sumWater(waterEntries);

      let sleepHours: number | null;

      if (this.sleepFromServer) {
        sleepHours = this.sleepByDate.get(key) ?? null;
      } else {
        const sleepRecord = sleepRecords.find(record => record?.date === key);
        const sleepDuration = sleepRecord ? Number(sleepRecord.duration) : NaN;
        sleepHours =
          Number.isFinite(sleepDuration) && sleepDuration > 0 && sleepDuration <= 24
            ? sleepDuration
            : null;
      }

      const cardioMinutes = cardioRecords
        .filter(activity => activity?.date === key)
        .reduce((total, activity) => {
          const duration = Number(activity.duration);

          return total + (Number.isFinite(duration) && duration > 0 ? duration : 0);
        }, 0);

      const habitsLogged =
        (dailyFoods.length > 0 ? 1 : 0) +
        (waterMl > 0 ? 1 : 0) +
        (sleepHours !== null ? 1 : 0) +
        (cardioMinutes > 0 ? 1 : 0);

      days.push({
        date: key,
        axisLabel:
          this.rangeDays === 7
            ? date.toLocaleDateString(locale, { weekday: 'short' })
            : `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`,
        showAxisLabel: this.rangeDays === 7 || index % 5 === 0 || index === count - 1,
        calories,
        protein,
        carbs,
        fat,
        mealsLogged: dailyFoods.length,
        waterMl,
        waterLogged: waterMl > 0,
        sleepHours,
        cardioMinutes,
        habitsLogged,
      });
    }

    this.waterGoalMl = waterGoalMl;

    return days;
  }

  waterGoalMl = 2500;

  private sumMacro(
    foods: StoredNutritionFood[],
    nutrient: 'protein' | 'carbs' | 'fat'
  ): number {
    return foods.reduce((total, food) => {
      const value = Number(food.nutrients?.[nutrient]);

      return total + (Number.isFinite(value) && value > 0 ? value : 0);
    }, 0);
  }

  private sumWater(entries: WaterEntry[] | null): number {
    if (!Array.isArray(entries)) {
      return 0;
    }

    return entries.reduce((total, entry) => {
      const amount = Number(entry?.amountMl);

      return total + (Number.isFinite(amount) && amount > 0 ? amount : 0);
    }, 0);
  }

  // =====================================
  // Summary
  // =====================================

  buildSummary(days: AnalyticsDay[]): AnalyticsSummary {
    if (days.length === 0) {
      return { ...EMPTY_SUMMARY };
    }

    const withMeals = days.filter(day => day.mealsLogged > 0);
    const caloriesTotal = withMeals.reduce((total, day) => total + day.calories, 0);

    const waterTotal = days.reduce((total, day) => total + day.waterMl, 0);
    const waterGoalDays = days.filter(day => day.waterMl >= this.waterGoalMl).length;

    const sleepDays = days.filter(day => day.sleepHours !== null);
    const sleepTotal = sleepDays.reduce((total, day) => total + (day.sleepHours ?? 0), 0);

    const cardioDays = days.filter(day => day.cardioMinutes > 0);
    const cardioTotal = days.reduce((total, day) => total + day.cardioMinutes, 0);

    const protein = days.reduce((total, day) => total + day.protein, 0);
    const carbs = days.reduce((total, day) => total + day.carbs, 0);
    const fat = days.reduce((total, day) => total + day.fat, 0);

    const proteinCalories = protein * 4;
    const carbsCalories = carbs * 4;
    const fatCalories = fat * 9;
    const macroCalories = proteinCalories + carbsCalories + fatCalories;

    const proteinPct = macroCalories > 0 ? Math.round((proteinCalories / macroCalories) * 100) : 0;
    const carbsPct = macroCalories > 0 ? Math.round((carbsCalories / macroCalories) * 100) : 0;
    const fatPct = macroCalories > 0 ? Math.max(0, 100 - proteinPct - carbsPct) : 0;

    const daysTracked = days.filter(day => day.habitsLogged > 0).length;

    return {
      days: days.length,
      avgCalories: withMeals.length > 0 ? Math.round(caloriesTotal / withMeals.length) : 0,
      daysWithMeals: withMeals.length,
      highestCalories: withMeals.reduce((highest, day) => Math.max(highest, day.calories), 0),
      waterAvgMl: Math.round(waterTotal / days.length),
      waterGoalMl: this.waterGoalMl,
      waterGoalDays,
      waterGoalPct: Math.round((waterGoalDays / days.length) * 100),
      sleepAvgHours: sleepDays.length > 0 ? sleepTotal / sleepDays.length : null,
      sleepNights: sleepDays.length,
      cardioTotalMinutes: Math.round(cardioTotal),
      cardioDays: cardioDays.length,
      proteinPct,
      carbsPct,
      fatPct,
      consistencyPct: Math.round((daysTracked / days.length) * 100),
      daysTracked,
    };
  }

  // =====================================
  // Period comparison
  // =====================================

  private changePercent(current: number, previous: number): number | null {
    if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) {
      return null;
    }

    return Math.round(((current - previous) / previous) * 100);
  }

  get calorieChangePct(): number | null {
    if (this.summary.daysWithMeals === 0 || this.previousSummary.daysWithMeals === 0) {
      return null;
    }

    return this.changePercent(this.summary.avgCalories, this.previousSummary.avgCalories);
  }

  get waterChangePct(): number | null {
    if (this.summary.waterAvgMl <= 0 || this.previousSummary.waterAvgMl <= 0) {
      return null;
    }

    return this.changePercent(this.summary.waterAvgMl, this.previousSummary.waterAvgMl);
  }

  get sleepChangePct(): number | null {
    if (this.summary.sleepAvgHours === null || this.previousSummary.sleepAvgHours === null) {
      return null;
    }

    return this.changePercent(this.summary.sleepAvgHours, this.previousSummary.sleepAvgHours);
  }

  // =====================================
  // Chart geometry
  // =====================================

  private chartX(index: number, count: number): number {
    const innerWidth = this.chart.width - this.chart.left - this.chart.right;

    if (count <= 1) {
      return this.chart.left + innerWidth / 2;
    }

    return this.chart.left + (innerWidth * index) / (count - 1);
  }

  private chartY(value: number, min: number, max: number): number {
    const innerHeight = this.chart.height - this.chart.top - this.chart.bottom;

    if (max <= min) {
      return this.chart.top + innerHeight;
    }

    const clamped = Math.max(min, Math.min(value, max));

    return this.chart.top + innerHeight - ((clamped - min) / (max - min)) * innerHeight;
  }

  private niceCeil(value: number): number {
    if (!Number.isFinite(value) || value <= 0) {
      return 1;
    }

    const exponent = Math.floor(Math.log10(value));
    const base = Math.pow(10, exponent);
    const normalized = value / base;
    const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    const step = steps.find(candidate => normalized <= candidate + 1e-9) ?? 10;

    return step * base;
  }

  private buildSegments(
    values: Array<number | null>,
    min: number,
    max: number
  ): { segments: ChartSegment[]; dots: ChartPoint[] } {
    const segments: ChartSegment[] = [];
    const dots: ChartPoint[] = [];
    const baseline = this.chart.height - this.chart.bottom;

    let current: ChartPoint[] = [];

    const flush = (): void => {
      if (current.length === 0) {
        return;
      }

      const line = current
        .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
        .join(' ');

      const area =
        current.length > 1
          ? `${line} L${current[current.length - 1].x.toFixed(1)} ${baseline} L${current[0].x.toFixed(1)} ${baseline} Z`
          : '';

      segments.push({ line, area });
      current = [];
    };

    values.forEach((value, index) => {
      if (value === null || !Number.isFinite(value)) {
        flush();
        return;
      }

      const point = {
        x: this.chartX(index, values.length),
        y: this.chartY(value, min, max),
        value,
      };

      current.push(point);
      dots.push(point);
    });

    flush();

    return { segments, dots };
  }

  private buildGrid(min: number, max: number, format: (value: number) => string): ChartGridLine[] {
    const lines: ChartGridLine[] = [];
    const steps = 4;

    for (let index = 0; index <= steps; index++) {
      const value = min + ((max - min) * index) / steps;

      lines.push({
        y: this.chartY(value, min, max),
        label: format(value),
      });
    }

    return lines;
  }

  // =====================================
  // Calorie chart
  // =====================================

  private buildCalorieChart(): void {
    const values = this.days.map(day => (day.mealsLogged > 0 ? day.calories : null));
    const goal = this.daysWithCalorieGoal();

    const highest = Math.max(goal ?? 0, ...values.map(value => value ?? 0), 0);

    this.calorieMax = this.niceCeil(highest > 0 ? highest : 1000);

    const built = this.buildSegments(values, 0, this.calorieMax);

    this.calorieSegments = built.segments;
    this.calorieDots = built.dots;
    this.calorieGrid = this.buildGrid(0, this.calorieMax, value =>
      Math.round(value).toLocaleString('en-US')
    );
    this.calorieGoalY =
      goal !== null && goal > 0 ? this.chartY(goal, 0, this.calorieMax) : null;
  }

  /**
   * The calorie goal drawn on the chart.
   *
   * Nothing ever wrote targetCalories or dailyCalorieGoal, so the line could
   * not appear. The goal is computed from the same profile the Nutrition page
   * uses (Mifflin-St Jeor with the activity factor and the +/-500 goal shift),
   * so both pages show one number.
   */
  private daysWithCalorieGoal(): number | null {
    const profile = this.readStorage<{
      dateOfBirth?: string;
      heightCm?: number;
      currentWeightKg?: number;
      gender?: number;
      activityLevel?: number;
      goal?: number;
    }>(this.profileKey);

    if (!profile) {
      return null;
    }

    const height = Number(profile.heightCm);
    const weight = Number(profile.currentWeightKg);
    const gender = Number(profile.gender);
    const activityLevel = Number(profile.activityLevel);
    const goal = Number(profile.goal);
    const age = this.ageFromBirthDate(profile.dateOfBirth);

    const activityFactors: Record<number, number> = { 1: 1.2, 2: 1.375, 3: 1.55, 4: 1.725, 5: 1.9 };
    const multiplier = activityFactors[activityLevel];

    if (!(height > 0) || !(weight > 0) || (gender !== 1 && gender !== 2) || multiplier === undefined || age < 0) {
      return null;
    }

    const bmr = 10 * weight + 6.25 * height - 5 * age + (gender === 1 ? 5 : -161);
    const tdee = bmr * multiplier;
    const target = goal === 1 ? tdee - 500 : goal === 3 ? tdee + 500 : tdee;

    return target > 0 ? Math.round(target) : null;
  }

  private ageFromBirthDate(value: string | undefined): number {
    if (!value) {
      return -1;
    }

    const birthDate = new Date(`${value.slice(0, 10)}T00:00:00`);

    if (Number.isNaN(birthDate.getTime())) {
      return -1;
    }

    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const birthdayNotReached =
      today.getMonth() < birthDate.getMonth() ||
      (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate());

    return birthdayNotReached ? age - 1 : age;
  }

  get calorieAxisLabels(): Array<{ x: number; label: string; show: boolean }> {
    return this.days.map((day, index) => ({
      x: this.chartX(index, this.days.length),
      label: day.axisLabel,
      show: day.showAxisLabel,
    }));
  }

  // =====================================
  // Water chart
  // =====================================

  private buildWaterChart(): void {
    const highest = Math.max(
      this.waterGoalMl,
      ...this.days.map(day => day.waterMl),
      0
    );

    this.waterMax = this.niceCeil(highest > 0 ? highest : 1000);

    this.waterGoalBottom =
      this.waterMax > 0 ? Math.min(100, (this.waterGoalMl / this.waterMax) * 100) : 0;
  }

  waterBarHeight(day: AnalyticsDay): number {
    if (this.waterMax <= 0 || day.waterMl <= 0) {
      return 0;
    }

    return Math.max((day.waterMl / this.waterMax) * 100, 2);
  }

  get waterAxisLabels(): Array<{ label: string; show: boolean }> {
    return this.days.map(day => ({ label: day.axisLabel, show: day.showAxisLabel }));
  }

  get waterScaleLabel(): string {
    return (this.waterMax / 1000).toFixed(1);
  }

  // =====================================
  // Weight
  // =====================================

  private loadWeight(): void {
    const raw = this.readStorage<WeightPoint[]>(this.weightHistoryKey);

    const history: WeightPoint[] = Array.isArray(raw)
      ? raw.filter(
          point =>
            point &&
            typeof point.date === 'string' &&
            Number.isFinite(Number(point.weightKg)) &&
            Number(point.weightKg) >= 20 &&
            Number(point.weightKg) <= 300
        ).map(point => ({ date: point.date, weightKg: Number(point.weightKg) }))
      : [];

    const profile = this.readStorage<StoredProfile>(this.profileKey);
    const current = Number(profile?.currentWeightKg ?? profile?.weight);

    let changed = false;

    if (Number.isFinite(current) && current >= 20 && current <= 300) {
      const todayKey = this.dateKey();
      const last = history[history.length - 1];

      if (!last) {
        history.push({ date: todayKey, weightKg: current });
        changed = true;
      } else if (last.date === todayKey) {
        if (Math.abs(last.weightKg - current) > 0.05) {
          history[history.length - 1] = { date: todayKey, weightKg: current };
          changed = true;
        }
      } else {
        // The last entry is from an earlier day, so today's weight is a new point.
        history.push({ date: todayKey, weightKg: current });
        changed = true;
      }
    }

    const trimmed = history.sort((a, b) => a.date.localeCompare(b.date)).slice(-365);

    if (changed) {
      this.writeStorage(this.weightHistoryKey, trimmed);
    }

    const rangeStart = this.days.length > 0 ? this.days[0].date : this.dateKey();

    this.weightPoints = trimmed.filter(point => point.date >= rangeStart);

    const lastPoint = this.weightPoints[this.weightPoints.length - 1];
    this.currentWeightKg = lastPoint ? lastPoint.weightKg : null;

    if (this.weightPoints.length >= 2) {
      const first = this.weightPoints[0].weightKg;
      const latest = this.weightPoints[this.weightPoints.length - 1].weightKg;

      this.weightChangeKg = Math.round((latest - first) * 10) / 10;
    } else {
      this.weightChangeKg = null;
    }
  }

  private buildWeightChart(): void {
    const values = this.weightPoints.map(point => point.weightKg);

    if (values.length === 0) {
      this.weightSegments = [];
      this.weightDots = [];
      this.weightGrid = [];
      this.weightMin = 0;
      this.weightMax = 1;

      return;
    }

    const lowest = Math.min(...values);
    const highest = Math.max(...values);
    const spread = Math.max(highest - lowest, 1.5);
    const padding = Math.max(0.4, spread * 0.25);

    this.weightMin = Math.max(0, Math.floor((lowest - padding) * 10) / 10);
    this.weightMax = Math.ceil((highest + padding) * 10) / 10;

    if (this.weightMax <= this.weightMin) {
      this.weightMax = this.weightMin + 1;
    }

    const built = this.buildSegments(values, this.weightMin, this.weightMax);

    this.weightSegments = built.segments;
    this.weightDots = built.dots;
    this.weightGrid = this.buildGrid(this.weightMin, this.weightMax, value =>
      value.toFixed(1)
    );
  }

  get weightAxisLabels(): Array<{ x: number; label: string; anchor: 'start' | 'middle' | 'end' }> {
    const count = this.weightPoints.length;

    if (count === 0) {
      return [];
    }

    const first = this.weightPoints[0];
    const last = this.weightPoints[count - 1];

    if (count === 1) {
      return [
        {
          x: this.chartX(0, 1),
          label: this.formatShortDate(first.date),
          anchor: 'middle',
        },
      ];
    }

    return [
      { x: this.chartX(0, count), label: this.formatShortDate(first.date), anchor: 'start' },
      { x: this.chartX(count - 1, count), label: this.formatShortDate(last.date), anchor: 'end' },
    ];
  }

  private formatShortDate(dateKey: string): string {
    const [year, month, day] = dateKey.split('-').map(Number);
    const date = new Date(year, (month ?? 1) - 1, day ?? 1);

    if (Number.isNaN(date.getTime())) {
      return dateKey;
    }

    return date.toLocaleDateString(
      this.translation.language() === 'ar' ? 'ar-EG' : undefined,
      { day: 'numeric', month: 'short' }
    );
  }

  // =====================================
  // Macro donut
  // =====================================

  private buildMacroChart(): void {
    const proteinEnd = this.summary.proteinPct;
    const carbsEnd = proteinEnd + this.summary.carbsPct;

    this.macroGradient = `conic-gradient(
      #2c3362 0% ${proteinEnd}%,
      #d9a25a ${proteinEnd}% ${carbsEnd}%,
      #6f99b8 ${carbsEnd}% 100%
    )`;
  }

  get hasMacroData(): boolean {
    return this.summary.proteinPct + this.summary.carbsPct + this.summary.fatPct > 0;
  }

  // =====================================
  // Habit consistency
  // =====================================

  get consistencyDays(): AnalyticsDay[] {
    return this.days;
  }

  habitLevel(day: AnalyticsDay): number {
    return Math.min(day.habitsLogged, 4);
  }

  habitTitle(day: AnalyticsDay): string {
    return `${day.date} — ${day.habitsLogged}/4`;
  }

  // =====================================
  // Formatting
  // =====================================

  formatPercent(value: number | null): string {
    if (value === null) {
      return '';
    }

    const sign = value > 0 ? '+' : '';

    return `${sign}${value}%`;
  }

  formatHours(value: number | null): string {
    return value === null ? '—' : value.toFixed(1);
  }
}
