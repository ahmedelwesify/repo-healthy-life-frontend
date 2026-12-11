import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Analytics } from './analytics';
import { DailyMetricsService, DailyMetricsSnapshot } from '../../services/daily-metrics.service';

/**
 * Water and sleep live on the backend now, so the spec supplies them the same
 * way the page receives them instead of writing the dead localStorage keys.
 */
class FakeDailyMetrics {
  snapshot: DailyMetricsSnapshot = {
    waterByDate: new Map<string, number>(),
    sleepByDate: new Map<string, number | null>(),
    loadedWater: true,
    loadedSleep: true,
    cardioByDate: new Map<string, number>(),
    loadedCardio: false,
    nutritionByDate: new Map<string, number>(),
    loadedNutrition: false,
  };

  load(): Promise<DailyMetricsSnapshot> {
    return Promise.resolve(this.snapshot);
  }

  invalidate(): void {
    this.snapshot = {
      waterByDate: new Map<string, number>(),
      sleepByDate: new Map<string, number | null>(),
      loadedWater: this.snapshot.loadedWater,
      loadedSleep: this.snapshot.loadedSleep,
      cardioByDate: this.snapshot.cardioByDate,
      loadedCardio: this.snapshot.loadedCardio,
      nutritionByDate: this.snapshot.nutritionByDate,
      loadedNutrition: this.snapshot.loadedNutrition,
    };
  }
}

function dateKey(offsetDays: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - offsetDays);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function food(name: string, calories: number, protein: number, carbs: number, fat: number, loggedAt: string) {
  return {
    id: `food-${name}-${loggedAt}`,
    foodId: `f-${name}`,
    name,
    brand: 'test',
    image: null,
    quantity: 1,
    meal: 'Lunch',
    nutrients: { calories, protein, carbs, fat, fiber: null, sugar: null },
    loggedAt,
  };
}

describe('Analytics', () => {
  let fixture: ComponentFixture<Analytics>;
  let component: Analytics;
  let metrics: FakeDailyMetrics;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(Analytics);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    // The water and sleep read resolves after the first render, so draw again.
    fixture.detectChanges();
  }

  /** Water, sleep and cardio as the API reports them, keyed by local YYYY-MM-DD. */
  function serverMetrics(
    water: Record<string, number> = {},
    sleep: Record<string, number> = {},
    cardio: Record<string, number> = {}
  ): void {
    metrics.snapshot = {
      waterByDate: new Map(Object.entries(water)),
      sleepByDate: new Map(Object.entries(sleep)),
      loadedWater: true,
      loadedSleep: true,
      cardioByDate: new Map(Object.entries(cardio)),
      loadedCardio: true,
      nutritionByDate: new Map<string, number>(),
      loadedNutrition: true,
    };
  }

  beforeEach(async () => {
    localStorage.clear();
    metrics = new FakeDailyMetrics();

    await TestBed.configureTestingModule({
      imports: [Analytics],
      providers: [provideRouter([]), { provide: DailyMetricsService, useValue: metrics }],
    }).compileComponents();
  });

  it('should create', async () => {
    await create();

    expect(component).toBeTruthy();
  });

  it('shows empty summaries when nothing has been logged', async () => {
    await create();

    expect(component.days.length).toBe(7);
    expect(component.summary.daysWithMeals).toBe(0);
    expect(component.summary.avgCalories).toBe(0);
    expect(component.summary.waterAvgMl).toBe(0);
    expect(component.summary.sleepAvgHours).toBeNull();
    expect(component.summary.daysTracked).toBe(0);
    expect(component.calorieSegments.length).toBe(0);
    expect(component.hasMacroData).toBe(false);
  });

  it('aggregates the entries logged for each day', async () => {
    localStorage.setItem(
      'healthy-life-nutrition-log-v1',
      JSON.stringify([
        food('Rice', 500, 10, 90, 5, dateKey(0)),
        food('Chicken', 300, 40, 0, 8, dateKey(0)),
        food('Old meal', 900, 20, 60, 20, dateKey(10)),
      ])
    );

    serverMetrics({ [dateKey(0)]: 2000 }, { [dateKey(0)]: 7.5 }, { [dateKey(0)]: 30 });

    localStorage.setItem('healthyLifeGoals', JSON.stringify({ waterGoal: 2, sleepGoal: 8 }));

    await create();

    const today = component.days[component.days.length - 1];

    expect(today.calories).toBe(800);
    expect(today.mealsLogged).toBe(2);
    expect(today.waterMl).toBe(2000);
    expect(today.sleepHours).toBe(7.5);
    expect(today.cardioMinutes).toBe(30);
    expect(today.habitsLogged).toBe(4);

    expect(component.summary.avgCalories).toBe(800);
    expect(component.summary.daysWithMeals).toBe(1);
    expect(component.summary.waterGoalDays).toBe(1);
    expect(component.summary.waterGoalPct).toBe(14);
    expect(component.summary.sleepNights).toBe(1);
    expect(component.summary.cardioTotalMinutes).toBe(30);
    expect(component.summary.daysTracked).toBe(1);
    expect(component.hasMacroData).toBe(true);
  });

  it('excludes entries older than the selected range', async () => {
    localStorage.setItem(
      'healthy-life-nutrition-log-v1',
      JSON.stringify([food('Old meal', 900, 20, 60, 20, dateKey(10))])
    );

    await create();

    expect(component.summary.daysWithMeals).toBe(0);
    expect(component.summary.highestCalories).toBe(0);
  });

  it('switches between the 7 and 30 day ranges', async () => {
    localStorage.setItem(
      'healthy-life-nutrition-log-v1',
      JSON.stringify([food('Meal', 600, 20, 60, 20, dateKey(20))])
    );

    await create();

    expect(component.rangeDays).toBe(7);
    expect(component.days.length).toBe(7);
    expect(component.summary.daysWithMeals).toBe(0);

    component.setRange(30);

    expect(component.days.length).toBe(30);
    expect(component.summary.daysWithMeals).toBe(1);

    component.setRange(7);

    expect(component.days.length).toBe(7);
  });

  it('leaves a gap in the calorie line for days without meals', async () => {
    localStorage.setItem(
      'healthy-life-nutrition-log-v1',
      JSON.stringify([
        food('Meal', 600, 20, 60, 20, dateKey(4)),
        food('Meal', 700, 20, 60, 20, dateKey(0)),
      ])
    );

    await create();

    expect(component.calorieSegments.length).toBe(2);
    expect(component.calorieSegments[0].line.startsWith('M')).toBe(true);
    expect(component.calorieSegments[0].area).toBe('');
    expect(component.calorieDots.length).toBe(2);
    expect(component.calorieGrid.length).toBe(5);
  });

  it('builds one connected segment when every day has meals', async () => {
    const log = [0, 1, 2, 3, 4, 5, 6].map(offset =>
      food(`Meal ${offset}`, 500 + offset * 10, 20, 60, 20, dateKey(offset))
    );

    localStorage.setItem('healthy-life-nutrition-log-v1', JSON.stringify(log));

    await create();

    expect(component.calorieSegments.length).toBe(1);
    expect(component.calorieSegments[0].area.length).toBeGreaterThan(0);
    expect(component.calorieDots.length).toBe(7);
  });

  it('compares the selected period with the one before it', async () => {
    const log = [
      food('This week', 1000, 20, 60, 20, dateKey(0)),
      food('Last week', 500, 20, 60, 20, dateKey(8)),
    ];

    localStorage.setItem('healthy-life-nutrition-log-v1', JSON.stringify(log));

    await create();

    expect(component.summary.avgCalories).toBe(1000);
    expect(component.previousSummary.avgCalories).toBe(500);
    expect(component.calorieChangePct).toBe(100);
    expect(component.formatPercent(component.calorieChangePct)).toBe('+100%');
  });

  it('records the profile weight once per day', async () => {
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ currentWeightKg: 82.4 }));

    await create();

    const stored = JSON.parse(localStorage.getItem('healthy-life-weight-history-v1') ?? '[]');

    expect(stored.length).toBe(1);
    expect(stored[0].weightKg).toBe(82.4);
    expect(component.currentWeightKg).toBe(82.4);
    expect(component.weightChangeKg).toBeNull();
    expect(component.weightPoints.length).toBe(1);
  });

  it('charts weight when two days are recorded', async () => {
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ currentWeightKg: 80 }));
    localStorage.setItem(
      'healthy-life-weight-history-v1',
      JSON.stringify([
        { date: dateKey(5), weightKg: 82.5 },
        { date: dateKey(2), weightKg: 81.4 },
      ])
    );

    await create();

    expect(component.weightPoints.length).toBe(3);
    expect(component.weightChangeKg).toBe(-2.5);
    expect(component.weightSegments.length).toBe(1);
    expect(component.weightGrid.length).toBe(5);
    expect(component.weightMax).toBeGreaterThan(component.weightMin);
  });

  it('does not duplicate today\'s weight snapshot', async () => {
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ currentWeightKg: 80 }));

    await create();
    await create();

    const stored = JSON.parse(localStorage.getItem('healthy-life-weight-history-v1') ?? '[]');

    expect(stored.length).toBe(1);
  });

  it('counts habit levels per day', async () => {
    serverMetrics({ [dateKey(1)]: 500 });

    await create();

    const yesterday = component.days[component.days.length - 2];

    expect(component.habitLevel(yesterday)).toBe(1);
    expect(component.habitLevel(component.days[0])).toBe(0);
  });

  it('keeps the water scale above both the goal and the biggest day', async () => {
    localStorage.setItem('healthyLifeGoals', JSON.stringify({ waterGoal: 2 }));
    serverMetrics({ [dateKey(0)]: 3000 });

    await create();

    expect(component.waterMax).toBeGreaterThanOrEqual(3000);
    expect(component.waterGoalBottom).toBeGreaterThan(0);
    expect(component.waterGoalBottom).toBeLessThanOrEqual(100);
    expect(component.waterBarHeight(component.days[6])).toBeGreaterThan(0);
  });

  it('uses a narrower chart viewBox on small screens', async () => {
    await create();

    const wide = component.chart.width;

    component.isCompact = true;

    expect(component.chart.width).toBeLessThan(wide);
    expect(component.chart.height).toBeGreaterThan(0);
  });

  it('says water and sleep could not be loaded instead of showing zero', async () => {
    metrics.snapshot = {
      waterByDate: new Map<string, number>(),
      sleepByDate: new Map<string, number | null>(),
      loadedWater: false,
      loadedSleep: false,
      cardioByDate: new Map<string, number>(),
      loadedCardio: false,
      nutritionByDate: new Map<string, number>(),
      loadedNutrition: false,
    };

    await create();

    expect(component.waterUnavailable).toBe(true);
    expect(component.sleepUnavailable).toBe(true);
    expect(component.summary.waterAvgMl).toBe(0);

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain(component.t('dashLoadFailed'));
    expect(text).toContain(component.t('dashLoadFailedHint'));
  });

  it('handles malformed storage without throwing', async () => {
    localStorage.setItem('healthy-life-nutrition-log-v1', 'not-json');
    localStorage.setItem('healthyLifeGoals', 'null');

    await create();

    expect(component.days.length).toBe(7);
    expect(component.summary.daysWithMeals).toBe(0);
  });
});
