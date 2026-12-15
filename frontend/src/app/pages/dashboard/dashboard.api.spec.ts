import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Dashboard } from './dashboard';
import {
  DashboardData,
  DashboardResult,
  DashboardService,
} from '../../services/dashboard.service';

/**
 * The Dashboard reads one GET /api/dashboard and shows it as the backend guide
 * describes it. These tests feed the service's own result into the page and
 * check the parts the guide is explicit about: units, goals from the server,
 * percentages that pass 100, and a day with no data staying empty.
 */
describe('Dashboard against the dashboard API', () => {
  function create(result: DashboardResult, seed?: () => void): Promise<Dashboard> {
    // The sleep goal is a local preference, so a spec never inherits another's.
    localStorage.clear();
    sessionStorage.clear();
    if (seed) seed();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [
        provideRouter([]),
        { provide: DashboardService, useValue: { load: () => Promise.resolve(result) } },
      ],
    });

    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();

    return fixture.whenStable().then(() => {
      fixture.detectChanges();
      return fixture.componentInstance;
    });
  }

  function payload(overrides: Partial<DashboardData> = {}): DashboardData {
    return {
      date: '2026-12-10',
      nutrition: {
        targetCalories: 2337,
        consumedCalories: 582.9,
        entriesCount: 2,
        proteinConsumed: 34.3,
        carbsConsumed: 56,
        fatConsumed: 24.2,
        proteinTarget: 176,
        carbsTarget: 262,
        fatTarget: 65,
        proteinPercent: 23.7,
        carbsPercent: 38.7,
        fatPercent: 37.6,
        meals: [
          { foodName: 'Eggs', mealType: 'Breakfast', calories: 291.4 },
          { foodName: 'Bread', mealType: 'Breakfast', calories: 291.5 },
        ],
      },
      water: {
        entriesCount: 2,
        dailyGoalMl: 3080,
        consumedMl: 750,
        remainingMl: 2330,
        percentCompleted: 24.4,
      },
      cardio: { isDone: true, durationMinutes: 45 },
      sleep: {
        hasRecord: true,
        sleepDate: '2026-12-10',
        durationMinutes: 480,
        goalMinutes: 480,
        goalPercent: 100,
      },
      weekly: {
        days: [
          { date: '2026-12-04', calories: null, waterMl: 0, cardioMinutes: null },
          { date: '2026-12-10', calories: 582.9, waterMl: 750, cardioMinutes: 45 },
        ],
        caloriesTotal: 582.9,
        waterTotalMl: 750,
        cardioTotalMinutes: 45,
        dailyGoalMl: 3080,
      },
      ...overrides,
    };
  }

  it('shows the server numbers with the guide\'s units', async () => {
    const dashboard = await create({ data: payload(), message: null, profileIncomplete: false });

    expect(dashboard.serverDate).toBe('2026-12-10');
    expect(dashboard.todayCalories).toBe(582.9);
    expect(dashboard.mealsCount).toBe(2);
    expect(dashboard.todayMeals.length).toBe(2);
    expect(dashboard.todayWaterMl).toBe(750);
    // Water arrives in millilitres and the goal is the server's, not 2500.
    expect(dashboard.waterGoalMl).toBe(3080);
    // Sleep arrives in minutes.
    expect(dashboard.todaySleepHours).toBe(8);
    expect(dashboard.sleepGoalHours).toBe(8);
    expect(dashboard.todayCardioMinutes).toBe(45);
  });

  it('follows the sleep goal set in Profile, with the server goal as the fallback', async () => {
    // No preference saved: the server's 480 minutes stands.
    let dashboard = await create({ data: payload(), message: null, profileIncomplete: false });
    expect(dashboard.sleepGoalHours).toBe(8);

    // A goal set in Profile wins, and the percentage is worked out against it
    // rather than the server's, which was measured against 8 hours.
    dashboard = await create(
      { data: payload(), message: null, profileIncomplete: false },
      () => localStorage.setItem('healthyLifeGoals', JSON.stringify({ sleepGoal: 10 })),
    );
    expect(dashboard.sleepGoalHours).toBe(10);
    // 8 hours slept against a 10 hour goal.
    expect(dashboard.sleepPercent).toBe(80);
    expect(dashboard.sleepProgress).toBe(80);
  });

  it('keeps the server percentage above 100 but stops the bar at 100', async () => {
    const data = payload();
    data.water.percentCompleted = 140;
    data.sleep.goalPercent = 125;

    const dashboard = await create({ data, message: null, profileIncomplete: false });

    expect(dashboard.waterPercent).toBe(140);
    expect(dashboard.waterProgress).toBe(100);
    expect(dashboard.sleepPercent).toBe(125);
    expect(dashboard.sleepProgress).toBe(100);
  });

  it('does not count a record saved for another day as today\'s sleep', async () => {
    // The backend's sleep block carries the latest saved record. On the 15th it
    // still answers with the 14th's, which is not today's sleep.
    const data = payload();
    data.sleep = {
      hasRecord: true,
      sleepDate: '2026-12-09',
      durationMinutes: 480,
      goalMinutes: 480,
      goalPercent: 100,
    };

    const dashboard = await create({ data, message: null, profileIncomplete: false });

    expect(dashboard.todaySleepHours).toBeNull();
    expect(dashboard.sleepPercent).toBe(0);
    expect(dashboard.sleepProgress).toBe(0);
    // The goal itself is still shown: it is the target, not a logged value.
    expect(dashboard.sleepGoalHours).toBe(8);
  });

  it('shows no sleep when sleep.hasRecord is false', async () => {
    const data = payload();
    data.sleep = {
      hasRecord: false,
      sleepDate: null,
      durationMinutes: null,
      goalMinutes: 480,
      goalPercent: null,
    };

    const dashboard = await create({ data, message: null, profileIncomplete: false });

    expect(dashboard.todaySleepHours).toBeNull();
    expect(dashboard.sleepPercent).toBe(0);
    expect(dashboard.sleepProgress).toBe(0);
  });

  it('leaves a day with no data empty in the weekly charts', async () => {
    const dashboard = await create({ data: payload(), message: null, profileIncomplete: false });

    const empty = dashboard.weeklyData[0];
    const today = dashboard.weeklyData[1];

    expect(empty.calories).toBeNull();
    expect(empty.cardioMinutes).toBeNull();
    expect(empty.waterMl).toBe(0);
    expect(dashboard.getCaloriesBarHeight(empty.calories)).toBe(0);
    expect(dashboard.getCardioBarHeight(empty.cardioMinutes)).toBe(0);
    expect(dashboard.getCaloriesBarHeight(today.calories)).toBe(100);
  });

  it('shows the backend message when the profile is not complete', async () => {
    const dashboard = await create({
      data: null,
      message: 'برجاء إكمال بيانات البروفايل أولاً',
      profileIncomplete: true,
    });

    expect(dashboard.profileIncomplete).toBe(true);
    expect(dashboard.loadError).toContain('البروفايل');
    // A missing profile is not a failed read: the cards keep their empty state.
    expect(dashboard.waterUnavailable).toBe(false);
    expect(dashboard.sleepUnavailable).toBe(false);
  });

  it('says the read failed instead of showing zeros', async () => {
    const dashboard = await create({ data: null, message: null, profileIncomplete: false });

    expect(dashboard.waterUnavailable).toBe(true);
    expect(dashboard.sleepUnavailable).toBe(true);
  });
});
