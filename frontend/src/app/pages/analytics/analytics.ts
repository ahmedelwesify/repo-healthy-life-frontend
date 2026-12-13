import { HlIcon } from '../../shared/hl-icon';
import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslationService } from '../../services/translation.service';
import { CountUpDirective } from '../../shared/count-up.directive';
import { RevealDirective } from '../../shared/reveal.directive';
import { DailyMetricsService } from '../../services/daily-metrics.service';
import { NutritionEntriesService, ServerNutritionEntry } from '../../services/nutrition-entries.service';
import { VitalsService } from '../../services/vitals.service';

export interface WeightPoint {
  /** The calendar day the reading was stamped with, "yyyy-MM-dd". */
  date: string;
  /** The reading's own clock time, "HH:MM", so a second reading on the same day can be told apart. */
  time: string;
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
  waterGoalMl: 0,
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

  private readonly metrics = inject(DailyMetricsService);
  private readonly entries = inject(NutritionEntriesService);
  private readonly vitals = inject(VitalsService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** Water and sleep as the backend holds them, keyed by local YYYY-MM-DD. */
  private waterByDate = new Map<string, number>();

  /** Cardio minutes per local YYYY-MM-DD, as the backend holds them. */
  private cardioByDate = new Map<string, number>();

  /** True when the cardio endpoint answered, so zero means zero. */
  private cardioFromServer = false;
  private nutritionByDate = new Map<string, ServerNutritionEntry[]>();
  private accountWeights: WeightPoint[] = [];
  nutritionLoading = true;
  nutritionUnavailable = false;
  weightLoading = true;
  weightUnavailable = false;
  private sleepByDate = new Map<string, number | null>();
  /** True when the water read from the API failed: the page says so instead of showing zero. */
  metricsLoading = true;
  cardioUnavailable = false;
  waterUnavailable = false;

  /** True when the water reads answered 400: the profile has no weight yet. */
  waterProfileIncomplete = false;
  /** True when the sleep read from the API failed: the page says so instead of showing zero. */
  sleepUnavailable = false;

  readonly rangeDays = 7;

  days: AnalyticsDay[] = [];
  summary: AnalyticsSummary = { ...EMPTY_SUMMARY };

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

  private async loadServerMetrics(): Promise<void> {
    const dates = this.days.map(day => day.date);
    const refresh = () => {
      this.rebuild();
      this.cdr.markForCheck();
    };
    await Promise.all([
      this.metrics.load(true).then(snapshot => {
        this.waterByDate = snapshot.waterByDate;
        this.waterGoalMl = snapshot.waterGoalMl ?? 0;
        this.cardioByDate = snapshot.cardioByDate;
        this.cardioFromServer = snapshot.loadedCardio;
        this.cardioUnavailable = !snapshot.loadedCardio;
        this.metricsLoading = false;
        this.sleepByDate = snapshot.sleepByDate;
        this.waterProfileIncomplete = snapshot.waterNeedsProfile === true;
        this.waterUnavailable = !snapshot.loadedWater && !snapshot.waterNeedsProfile;
        this.sleepUnavailable = !snapshot.loadedSleep;
        refresh();
      }),
      Promise.all(dates.map(key => this.entries.forDay(new Date(`${key}T12:00:00`)))).then(results => {
        this.nutritionLoading = false;
        this.nutritionUnavailable = results.some(rows => rows === null);
        if (!this.nutritionUnavailable) {
          this.nutritionByDate = new Map(dates.map((key, index) => [key, results[index] ?? []]));
        }
        refresh();
      }),
      // No from/to here on purpose: the server reads `to` as the start of that
      // day, so a reading logged today at 19:00 fell outside the range and the
      // card asked for a second measurement the reader had already entered.
      // The window is applied below, on the days this page actually charts.
      this.vitals.listWeight().then(rows => {
        this.weightLoading = false;
        this.weightUnavailable = rows === null;
        // Every reading in the window is a point. The backend stamps a reading
        // with the moment it was logged, so several readings can share a day;
        // keeping only one per day hid them and left the card asking for a
        // second measurement the reader had already entered.
        const points: WeightPoint[] = [];
        for (const row of rows ?? []) {
          const value = new Date(row.recordedAt ?? row.loggedAt);
          const time = value.getTime();
          if (!Number.isFinite(time) || !Number.isFinite(row.weightKg) || row.weightKg <= 0) continue;
          const key = this.dateKey(value);
          if (!dates.includes(key)) continue;
          points.push({ date: key, time: this.clockKey(value), weightKg: row.weightKg });
        }
        this.accountWeights = points.sort((a, b) =>
          a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date));
        refresh();
      }),
    ]);
  }

  private rebuild(): void {
    this.days = this.loadDays(this.rangeDays);
    this.summary = this.buildSummary(this.days);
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

  loadDays(count: number): AnalyticsDay[] {
    const days: AnalyticsDay[] = [];
    const today = new Date();
    today.setHours(12, 0, 0, 0);

    const locale = this.translation.language() === 'ar' ? 'ar-EG' : undefined;

    for (let offset = count - 1; offset >= 0; offset--) {
      const date = new Date(today);
      date.setDate(date.getDate() - offset);

      const key = this.dateKey(date);

      const dailyFoods = this.nutritionByDate.get(key) ?? [];
      const calories = this.sumMacro(dailyFoods, 'calories');
      const protein = this.sumMacro(dailyFoods, 'protein');
      const carbs = this.sumMacro(dailyFoods, 'carbs');
      const fat = this.sumMacro(dailyFoods, 'fat');

      // Water and sleep only exist on the backend. The old localStorage keys are
      // not written by any page, so reading them would show a confident zero.
      const waterMl = this.waterByDate.get(key) ?? 0;
      const sleepHours = this.sleepByDate.get(key) ?? null;

      const cardioMinutes = this.cardioFromServer
        ? this.cardioByDate.get(key) ?? 0
        : 0;

      const habitsLogged =
        (dailyFoods.length > 0 ? 1 : 0) +
        (waterMl > 0 ? 1 : 0) +
        (sleepHours !== null ? 1 : 0) +
        (cardioMinutes > 0 ? 1 : 0);

      days.push({
        date: key,
        axisLabel: date.toLocaleDateString(locale, { weekday: 'short' }),
        showAxisLabel: true,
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

    return days;
  }

  waterGoalMl = 0;

  private sumMacro(
    foods: ServerNutritionEntry[],
    nutrient: 'calories' | 'protein' | 'carbs' | 'fat'
  ): number {
    return foods.reduce((total, food) => {
      const value = Number(food[nutrient]);

      return total + (Number.isFinite(value) && value > 0 ? value : 0);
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
    const waterGoalDays = this.waterGoalMl > 0 ? days.filter(day => day.waterMl >= this.waterGoalMl).length : 0;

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
    const highest = Math.max(...values.map(value => value ?? 0), 0);

    this.calorieMax = this.niceCeil(highest > 0 ? highest : 1000);

    const built = this.buildSegments(values, 0, this.calorieMax);

    this.calorieSegments = built.segments;
    this.calorieDots = built.dots;
    this.calorieGrid = this.buildGrid(0, this.calorieMax, value =>
      Math.round(value).toLocaleString('en-US')
    );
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
    this.weightPoints = this.accountWeights;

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

    // A second reading on the same day is labelled with its time, so the axis
    // never claims two different days where there was only one.
    const lastLabel = last.date === first.date
      ? this.formatShortTime(last.time)
      : this.formatShortDate(last.date);

    return [
      { x: this.chartX(0, count), label: this.formatShortDate(first.date), anchor: 'start' },
      { x: this.chartX(count - 1, count), label: lastLabel, anchor: 'end' },
    ];
  }

  /** "HH:MM" of a reading, the label a same-day second point gets. */
  private clockKey(value: Date): string {
    return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
  }

  private formatShortTime(time: string): string {
    const [hourText, minuteText] = time.split(':');
    const hour = Number(hourText);
    const minute = Number(minuteText);

    if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
      return time;
    }

    const isPm = hour >= 12;
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    const minutePart = String(minute).padStart(2, '0');

    return this.translation.language() === 'ar'
      ? `${hour12}:${minutePart} ${isPm ? 'م' : 'ص'}`
      : `${hour12}:${minutePart} ${isPm ? 'PM' : 'AM'}`;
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
