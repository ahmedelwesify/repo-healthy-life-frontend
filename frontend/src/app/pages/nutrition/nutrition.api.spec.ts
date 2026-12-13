import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TranslationService } from '../../services/translation.service';
import { Nutrition } from './nutrition';

describe('Nutrition meal plan API', () => {
  let component: Nutrition;
  let fixture: ReturnType<typeof TestBed.createComponent<Nutrition>>;
  let http: HttpTestingController;
  let translation: TranslationService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [Nutrition],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    translation = TestBed.inject(TranslationService);
    fixture = TestBed.createComponent(Nutrition);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    // ngOnInit also reads today's totals from the account; these specs are
    // about the search and the plan, so that read is answered and dropped.
    http.match((req) => req.url.endsWith('/api/nutrition/today-summary'))
      .forEach((request) => request.flush({ succeeded: true, data: { consumedCalories: 0 } }));
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
    translation.setLanguage('en');
  });

  it('links the first-run profile prompt to Complete Profile', () => {
    fixture.detectChanges();
    http.expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'))
      .flush({}, { status: 404, statusText: 'Not Found' });
    const notice = fixture.nativeElement.querySelector('.profile-notice');
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.querySelector('a').getAttribute('href')).toBe('/complete-profile');
  });

  it('treats a 404 as the clean no-plan state', () => {
    fixture.detectChanges();
    const request = http.expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'));
    request.flush({ message: 'not found' }, { status: 404, statusText: 'Not Found' });
    expect(component.generated).toBe(false);
    expect(component.plan).toEqual([]);
    expect(component.planError).toBe('');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      translation.translate('nutritionGeneratePlan'),
    );
    expect(fixture.nativeElement.textContent).not.toContain(
      translation.translate('nutritionApiError'),
    );
  });

  it('flattens the confirmed nested server plan, prefers returned totals, and shows its notice', () => {
    fixture.detectChanges();
    const request = http.expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'));
    request.flush({
      succeeded: true,
      message: 'ok',
      error: null,
      data: {
        targetCalories: 3299,
        plannedCalories: 818.5,
        notice: 'خطة تجريبية',
        createdAt: '2026-12-06T16:53:18',
        consumedCalories: 0,
        remainingCalories: 3299,
        proteinConsumed: 0,
        carbsConsumed: 0,
        fatConsumed: 0,
        proteinTarget: 224,
        carbsTarget: 395,
        fatTarget: 92,
        meals: [
          {
            mealType: 'Breakfast',
            scheduledTime: '08:00',
            remindMe: false,
            items: [
              {
                id: 31,
                foodItemId: 13,
                foodName: 'Apple',
                quantityInGrams: 300,
                calories: 156,
                protein: 0.9,
                carbs: 42,
                fat: 0.6,
                isEaten: true,
              },
            ],
          },
          {
            mealType: 'Lunch',
            scheduledTime: '14:00',
            remindMe: false,
            items: [
              {
                id: 32,
                foodItemId: 1,
                foodName: 'Rice',
                quantityInGrams: 100,
                calories: 130,
                protein: 2.7,
                carbs: 28,
                fat: 0.3,
                isEaten: false,
              },
            ],
          },
          {
            mealType: 'Snack',
            scheduledTime: '17:00',
            remindMe: false,
            items: [
              {
                id: 33,
                foodItemId: 12,
                foodName: 'Bananas',
                quantityInGrams: 100,
                calories: 89,
                protein: 1.1,
                carbs: 22.8,
                fat: 0.3,
                isEaten: false,
              },
            ],
          },
          {
            mealType: 'Dinner',
            scheduledTime: '20:00',
            remindMe: false,
            items: [
              {
                id: 34,
                foodItemId: 5,
                foodName: 'Beans',
                quantityInGrams: 100,
                calories: 127,
                protein: 8,
                carbs: 22,
                fat: 0.5,
                isEaten: false,
              },
            ],
          },
        ],
      },
    });
    expect(component.plan).toEqual([
      {
        id: 31,
        meal: 'Breakfast',
        time: '08:00',
        food: 'Apple',
        quantity: 300,
        calories: 156,
        protein: 0.9,
        carbs: 42,
        fat: 0.6,
        eaten: true,
      },
      {
        id: 32,
        meal: 'Lunch',
        time: '14:00',
        food: 'Rice',
        quantity: 100,
        calories: 130,
        protein: 2.7,
        carbs: 28,
        fat: 0.3,
        eaten: false,
      },
      {
        id: 33,
        meal: 'Snack',
        time: '17:00',
        food: 'Bananas',
        quantity: 100,
        calories: 89,
        protein: 1.1,
        carbs: 22.8,
        fat: 0.3,
        eaten: false,
      },
      {
        id: 34,
        meal: 'Dinner',
        time: '20:00',
        food: 'Beans',
        quantity: 100,
        calories: 127,
        protein: 8,
        carbs: 22,
        fat: 0.5,
        eaten: false,
      },
    ]);
    expect(component.groupedPlan.map((group) => group.meal)).toEqual([
      'Breakfast',
      'Lunch',
      'Snack',
      'Dinner',
    ]);
    expect(component.mealLabel(component.groupedPlan[2].meal)).toBe(
      translation.translate('nutritionSnack'),
    );
    expect(component.generated).toBe(true);
    expect(component.dailyTarget).toBe(3299);
    expect(component.proteinTarget).toBe(224);
    expect(component.consumedCalories).toBe(0);
    expect(component.caloriesRemaining).toBe(3299);
    expect(component.planNotice).toBe('خطة تجريبية');
    expect(localStorage.getItem('healthy-life-nutrition-plan-v1')).toContain(
      '"notice":"خطة تجريبية"',
    );
  });

  it('puts the plan total, the target and the gap in one line in both directions and both languages', () => {
    fixture.detectChanges();
    const request = http.expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'));
    request.flush({
      succeeded: true,
      message: 'ok',
      error: null,
      data: {
        targetCalories: 3299,
        plannedCalories: 502,
        notice: 'الخطة بتغطي 502 من 3299 سعر.',
        createdAt: '2026-12-06T16:53:18',
        meals: [
          {
            mealType: 'Breakfast',
            scheduledTime: '08:00',
            remindMe: false,
            items: [
              { id: 41, foodItemId: 13, foodName: 'Apple', quantityInGrams: 300, calories: 156, protein: 0.9, carbs: 42, fat: 0.6, isEaten: false },
              { id: 42, foodItemId: 1, foodName: 'Rice', quantityInGrams: 100, calories: 130, protein: 2.7, carbs: 28, fat: 0.3, isEaten: false },
              { id: 43, foodItemId: 12, foodName: 'Bananas', quantityInGrams: 100, calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, isEaten: false },
              { id: 44, foodItemId: 5, foodName: 'Beans', quantityInGrams: 100, calories: 127, protein: 8, carbs: 22, fat: 0.5, isEaten: false },
            ],
          },
        ],
      },
    });

    expect(component.planTotalCalories).toBe(502);
    expect(component.planSummaryLine).toBe(
      translation.translate('nutritionPlanSummaryShort')
        .replace('{total}', '502')
        .replace('{target}', '3,299')
        .replace('{gap}', '2,797'),
    );
    expect(component.planSummaryLine).toContain('below the target');
    // The backend sentence is Arabic only, so the app's own translated line is shown.
    expect(component.displayPlanNotice).toBe(component.planSummaryLine);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('2,797');

    // A plan heavier than the target has to read as above it, not as a shortfall.
    component.plan = component.plan.map((item) => ({ ...item, calories: 1500 }));
    expect(component.planTotalCalories).toBe(6000);
    expect(component.planSummaryLine).toContain('2,701');
    expect(component.planSummaryLine).toContain('above the target');

    translation.setLanguage('ar');
    expect(component.planSummaryLine).toBe(
      translation.translate('nutritionPlanSummaryOver')
        .replace('{total}', '6,000')
        .replace('{target}', '3,299')
        .replace('{gap}', '2,701'),
    );
    expect(component.displayPlanNotice).toBe(component.planSummaryLine);
    expect(component.displayPlanNotice).not.toContain('الخطة بتغطي');
  });

  it('says up front when the plan cannot reach the target at its portion caps', () => {
    fixture.detectChanges();
    const request = http.expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'));
    request.flush({
      succeeded: true,
      message: 'ok',
      error: null,
      data: {
        targetCalories: 2924,
        plannedCalories: 2000,
        notice: null,
        createdAt: '2026-12-13T20:45:00',
        meals: [
          {
            mealType: 'Breakfast',
            scheduledTime: '08:00',
            remindMe: false,
            items: [
              { id: 230, foodItemId: 3, foodName: 'Eggs', quantityInGrams: 250, calories: 500, protein: 40, carbs: 3, fat: 35, isEaten: false },
              { id: 231, foodItemId: 4, foodName: 'Bread', quantityInGrams: 138, calories: 500, protein: 12, carbs: 60, fat: 6, isEaten: false },
            ],
          },
          {
            mealType: 'Lunch',
            scheduledTime: '14:00',
            remindMe: false,
            items: [
              { id: 232, foodItemId: 2, foodName: 'Chicken', quantityInGrams: 300, calories: 500, protein: 90, carbs: 0, fat: 11, isEaten: false },
              { id: 233, foodItemId: 1, foodName: 'Rice', quantityInGrams: 350, calories: 500, protein: 9, carbs: 98, fat: 1, isEaten: false },
            ],
          },
        ],
      },
    });

    expect(component.generated).toBe(true);
    expect(component.planTotalCalories).toBe(2000);
    expect(component.dailyTarget).toBe(2924);
    // The gap is the target minus the rows, and the line says why it exists.
    expect(component.planPortionLimitNotice).toContain('924');
    expect(component.planPortionLimitNotice).toContain('2,924');
    expect(component.planPortionLimitNotice).toContain('largest portion');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('924');

    // A plan that reaches the target says nothing at all.
    component.plan = component.plan.map((item) => ({ ...item, calories: 800 }));
    expect(component.planTotalCalories).toBe(3200);
    expect(component.planPortionLimitNotice).toBe('');

    // Landing exactly on the target is not a shortfall either.
    component.plan = component.plan.map((item) => ({ ...item, calories: 731 }));
    expect(component.planTotalCalories).toBe(2924);
    expect(component.planPortionLimitNotice).toBe('');

    translation.setLanguage('ar');
    component.plan = component.plan.map((item) => ({ ...item, calories: 500 }));
    expect(component.planPortionLimitNotice).toBe(
      translation.translate('nutritionPlanPortionLimit')
        .replace('{gap}', '924')
        .replace('{target}', '2,924'),
    );
    expect(component.planPortionLimitNotice).toContain('أقصى حصة');
  });

  it('posts selected backend IDs without date or userId and reports 400/415 clearly', async () => {
    component.favoriteBreakfast = ['Eggs', 'Bread'];
    component.favoriteLunch = ['Chicken', 'Rice'];
    component.favoriteDinner = ['Eggs', 'Potatoes'];
    component.favoriteSnack = ['Bananas', 'Yogurt'];
    component.breakfastTime = '07:30';
    component.lunchTime = '12:45';
    component.dinnerTime = '19:10';
    component.snackTime = '16:25';
    component.breakfastReminder = true;
    component.lunchReminder = false;
    component.dinnerReminder = true;
    component.snackReminder = true;
    component.profile = {
      dateOfBirth: '2004-09-20',
      heightCm: 180,
      currentWeightKg: 80,
      targetWeightKg: 75,
      gender: 1,
      activityLevel: 3,
      goal: 1,
    };
    component.planLoading = false;
    fixture.detectChanges();
    const initialPlanGet = http.expectOne(
      (req) => req.url.endsWith('/api/nutrition/meal-plan') && req.method === 'GET',
    );
    initialPlanGet.flush({}, { status: 404, statusText: 'Not Found' });
    const pending = component.generatePlan();
    await Promise.resolve();
    const getPlan = http.match(
      (req) => req.url.endsWith('/api/nutrition/meal-plan') && req.method === 'GET',
    );
    getPlan.forEach((req) => req.flush({}, { status: 404, statusText: 'Not Found' }));
    const expectedFoods = [
      { query: 'Eggs', id: 3, name: 'Eggs' },
      { query: 'Bread', id: 4, name: 'Bread' },
      { query: 'Chicken', id: 2, name: 'Chicken' },
      { query: 'Rice', id: 1, name: 'Rice' },
      { query: 'Bananas', id: 12, name: 'Bananas' },
      { query: 'Yogurt', id: 7, name: 'Yogurt' },
      { query: 'Potatoes', id: 10, name: 'Potato' },
    ];
    const grouped: Record<string, (typeof expectedFoods)[number][]> = {};
    for (const food of expectedFoods) (grouped[food.query] ??= []).push(food);
    for (const query of Object.keys(grouped)) {
      const matching = http.match(
        (req) => req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === query,
      );
      expect(matching).toHaveLength(grouped[query].length);
      matching.forEach((lookup, index) =>
        lookup.flush(
          query === 'Potatoes'
            ? []
            : [
                {
                  id: grouped[query][index].id,
                  name: grouped[query][index].name,
                  category: 'Breakfast',
                  caloriesPer100g: 100,
                  proteinPer100g: 10,
                  carbsPer100g: 10,
                  fatPer100g: 10,
                },
              ],
        ),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const fallbackGroups = [{ query: 'Potatoe', id: 10, name: 'Potato' }];
    for (const food of fallbackGroups) {
      const lookup = http.expectOne(
        (req) =>
          req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === food.query,
      );
      lookup.flush([]);
      await new Promise((resolve) => setTimeout(resolve, 0));
      http
        .expectOne(
          (req) =>
            req.url.endsWith('/api/FoodSearch/foods') && req.params.get('query') === 'Potato',
        )
        .flush([
          {
            id: food.id,
            name: food.name,
            category: 'Lunch',
            caloriesPer100g: 87,
            proteinPer100g: 1.9,
            carbsPer100g: 20,
            fatPer100g: 0.1,
          },
        ]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    for (let i = 0; i < 5; i++) await Promise.resolve();
    const lateGet = http.match(
      (req) => req.url.endsWith('/api/nutrition/meal-plan') && req.method === 'GET',
    );
    lateGet.forEach((req) => req.flush({}, { status: 404, statusText: 'Not Found' }));
    const request = http.expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan/generate'));
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      breakfast: { foodItemIds: [3, 4], mealTime: '07:30:00', isReminderEnabled: true },
      lunch: { foodItemIds: [2, 1], mealTime: '12:45:00', isReminderEnabled: false },
      dinner: { foodItemIds: [3, 10], mealTime: '19:10:00', isReminderEnabled: true },
      snack: { foodItemIds: [12, 7], mealTime: '16:25:00', isReminderEnabled: true },
    });
    expect(request.request.body).not.toHaveProperty('date');
    expect(request.request.body).not.toHaveProperty('userId');
    request.flush({}, { status: 400, statusText: 'Bad Request' });
    await pending;
    expect(component.planError).toBe(translation.translate('nutritionApiValidationError'));
    expect(component.message).toBe('');
  });

  it('recalculates targets after a weight change and preserves that override after reload', () => {
    const profile = {
      dateOfBirth: '2004-09-20',
      heightCm: 180,
      currentWeightKg: 80,
      targetWeightKg: 75,
      gender: 1,
      activityLevel: 3,
      goal: 1,
    };
    localStorage.setItem('healthyLifeProfile', JSON.stringify(profile));
    component.loadProfile();
    component.planSummary.targetCalories = 3200;
    component.planSummary.proteinTarget = 224;
    component.planSummary.carbsTarget = 395;
    component.planSummary.fatTarget = 92;
    component.weightInput = 70;

    component.updateWeight();
    const saved = http.expectOne(request => request.url.endsWith('/api/Profile'));
    expect(saved.request.method).toBe('PUT');
    expect(saved.request.body).toEqual({
      gender: 1,
      heightCm: 180,
      targetWeightKg: 75,
      currentWeightKg: 70,
      activityLevel: 3,
      goal: 1,
    });
    saved.flush({ succeeded: true, message: 'ok', error: null, data: null });

    expect(component.dailyTarget).not.toBe(3200);
    // 2.0 g per kg, the backend's constant, not the old 1.6 fallback.
    expect(component.proteinTarget).toBe(140);
    expect(localStorage.getItem('healthy-life-nutrition-local-weight-targets-v1')).toBe('true');

    const reloaded = TestBed.createComponent(Nutrition).componentInstance;
    reloaded.loadProfile();
    reloaded.planSummary.targetCalories = 3200;
    reloaded.planSummary.proteinTarget = 224;
    expect(reloaded.dailyTarget).not.toBe(3200);
    expect(reloaded.proteinTarget).toBe(140);
  });

  it('sends the eaten checkbox value and rolls back when the endpoint rejects it', () => {
    component.plan = [
      {
        id: 29,
        meal: 'Breakfast',
        time: '',
        food: 'Eggs',
        quantity: 100,
        calories: 155,
        protein: 13,
        carbs: 1.1,
        fat: 11,
        eaten: false,
      },
    ];
    component.toggleEaten(29, true);
    const request = http.expectOne((req) =>
      req.url.endsWith('/api/nutrition/meal-plan/items/29/eaten'),
    );
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ isEaten: true });
    request.flush({}, { status: 415, statusText: 'Unsupported Media Type' });
    expect(component.plan[0].eaten).toBe(false);
    expect(component.planError).toBe(translation.translate('nutritionApiValidationError'));
  });
});
