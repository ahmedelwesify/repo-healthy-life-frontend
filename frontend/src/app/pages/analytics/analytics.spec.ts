import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { NutritionEntriesService, ServerNutritionEntry } from '../../services/nutrition-entries.service';
import { VitalsService, ServerWeight } from '../../services/vitals.service';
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

function food(id: number, calories: number, protein: number, carbs: number, fat: number, date: string): ServerNutritionEntry {
  return { id, foodId: id, foodName: 'Food', foodNameAr: null, mealType: 'lunch', mealTypeId: null,
    grams: 100, calories, protein, carbs, fat, date, eatenAt: null };
}

describe('Analytics', () => {
  let fixture: ComponentFixture<Analytics>;
  let component: Analytics;
  let metrics: FakeDailyMetrics;
  let accountFoods: ServerNutritionEntry[];
  let accountWeights: ServerWeight[];
  let failNutrition: boolean;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(Analytics);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve));
    // Draw once the account reads and their follow-up rebuilds have completed.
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
    sessionStorage.clear();
    metrics = new FakeDailyMetrics();
    accountFoods = [];
    accountWeights = [];
    failNutrition = false;

    await TestBed.configureTestingModule({
      imports: [Analytics],
      providers: [
        provideRouter([]),
        { provide: DailyMetricsService, useValue: metrics },
        { provide: NutritionEntriesService, useValue: { forDay: async (day: Date) =>
          failNutrition ? null : accountFoods.filter(row => new Date(`${row.date}T12:00:00`).getTime() === day.getTime()) } },
        { provide: VitalsService, useValue: { listWeight: async () => accountWeights } },
      ],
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
    accountFoods = [food(1, 500, 10, 90, 5, dateKey(0)), food(2, 300, 40, 0, 8, dateKey(0))];
    localStorage.setItem('healthy-life-nutrition-log-v1', JSON.stringify([{ nutrients: { calories: 9000 }, loggedAt: dateKey(0) }]));
    serverMetrics({ [dateKey(0)]: 2000 }, { [dateKey(0)]: 7.5 }, { [dateKey(0)]: 30 });
    metrics.snapshot.waterGoalMl = 2000;
    localStorage.setItem('healthyLifeGoals', JSON.stringify({ waterGoal: 9 }));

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

  it('reports only the seven days the weekly endpoints cover', async () => {
    accountFoods = [food(1, 900, 20, 60, 20, dateKey(10))];
    await create();
    expect(component.days.length).toBe(7);
    expect(component.summary.daysWithMeals).toBe(0);
    expect(fixture.nativeElement.textContent).not.toContain(component.t('anaRange30'));
  });

  it('does not treat a failed account read as an empty food log', async () => {
    failNutrition = true;
    await create();
    expect(component.nutritionUnavailable).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(component.t('dashLoadFailed'));
    expect(fixture.nativeElement.textContent).not.toContain(component.t('anaNoCalories'));
  });

  it('leaves a gap in the calorie line for days without meals', async () => {
    accountFoods = [food(1, 600, 20, 60, 20, dateKey(4)), food(2, 700, 20, 60, 20, dateKey(0))];

    await create();

    expect(component.calorieSegments.length).toBe(2);
    expect(component.calorieSegments[0].line.startsWith('M')).toBe(true);
    expect(component.calorieSegments[0].area).toBe('');
    expect(component.calorieDots.length).toBe(2);
    expect(component.calorieGrid.length).toBe(5);
  });

  it('builds one connected segment when every day has meals', async () => {
    accountFoods = [0, 1, 2, 3, 4, 5, 6].map(offset =>
      food(offset, 500 + offset * 10, 20, 60, 20, dateKey(offset))
    );

    await create();

    expect(component.calorieSegments.length).toBe(1);
    expect(component.calorieSegments[0].area.length).toBeGreaterThan(0);
    expect(component.calorieDots.length).toBe(7);
  });

  it('charts every account weigh-in in the window, including two on one day', async () => {
    const record = (id: number, offset: number, stamp: string, weightKg: number) => ({
      id, weightKg, recordedAt: `${dateKey(offset)}T${stamp}`, loggedAt: '',
    });
    accountWeights = [record(2, 0, '12:00:00', 80), record(1, 5, '12:00:00', 82.5),
      record(3, 0, '08:00:00', 81), record(4, 10, '12:00:00', 84)];
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ currentWeightKg: 110 }));
    await create();
    // Two readings on today are two points now: the backend stamps both with
    // today, so dropping one per day hid a reading the reader had entered.
    expect(component.weightPoints.length).toBe(3);
    expect(component.weightPoints[1].time).toBe('08:00');
    expect(component.currentWeightKg).toBe(80);
    expect(component.weightChangeKg).toBe(-2.5);
    expect(component.weightSegments.length).toBe(1);
    expect(localStorage.getItem('healthy-life-weight-history-v1')).toBeNull();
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
    metrics.snapshot.waterGoalMl = 2400;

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
