import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TranslationService } from '../../services/translation.service';
import { Nutrition } from './nutrition';

describe('Nutrition food log API', () => {
  let component: Nutrition;
  let fixture: ReturnType<typeof TestBed.createComponent<Nutrition>>;
  let http: HttpTestingController;
  let translation: TranslationService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    // A signed-in session, so the food log has a token to send.
    localStorage.setItem('healthyLifeAuth', JSON.stringify({ token: 'test-token', userId: 'user-1' }));
    TestBed.configureTestingModule({
      imports: [Nutrition],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    translation = TestBed.inject(TranslationService);
    fixture = TestBed.createComponent(Nutrition);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    // ngOnInit also reads today's totals and the saved profile; these specs are
    // about the food log, so whatever is still open is answered and dropped.
    http.match((req) => req.url.endsWith('/api/nutrition/today-summary'))
      .forEach((request) => request.flush({ succeeded: true, data: { consumedCalories: 0 } }));
    http.match((req) => req.url.endsWith('/api/Profile'))
      .forEach((request) => request.flush({ succeeded: true, message: 'ok', error: null, data: null }));
    http.match((req) => req.url.endsWith('/api/nutrition/entries'))
      .forEach((request) => request.flush({ succeeded: true, message: 'ok', error: null, data: [] }));
    http.verify();
    localStorage.clear();
    translation.setLanguage('en');
  });

  /** ngOnInit's own two reads, answered the way the live backend answers them. */
  function openPage(): void {
    fixture.detectChanges();
    http.expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan'))
      .flush({ message: 'not found' }, { status: 404, statusText: 'Not Found' });
    http.expectOne((req) => req.url.endsWith('/api/nutrition/today-summary'))
      .flush({ succeeded: true, message: 'ok', error: null, data: { consumedCalories: 0 } });
    http.match((req) => req.url.endsWith('/api/Profile'))
      .forEach((request) => request.flush({ succeeded: true, message: 'ok', error: null, data: null }));
    http.match((req) => req.url.endsWith('/api/nutrition/entries'))
      .forEach((request) => request.flush({ succeeded: true, message: 'ok', error: null, data: [] }));
  }

  function pickAFood(): void {
    component.selectedFood = {
      id: 12,
      name: 'Foul medames',
      brand: '',
      image: null,
      nutrients: { calories: 110, protein: 7, carbs: 15, fat: 2, fiber: null, sugar: null },
    };
    component.quantity = 200;
    component.selectedMeal = 'Breakfast';
  }

  it('saves a food the reader logs to the account, in the shape the backend takes', async () => {
    openPage();
    pickAFood();

    component.addFoodToLog();

    const post = http.expectOne((req) => req.url.endsWith('/api/nutrition/entries') && req.method === 'POST');
    expect(post.request.body).toMatchObject({
      foodId: 12,
      grams: 200,
      mealType: 'breakfast',
    });
    expect(typeof post.request.body.eatenAt).toBe('string');
    post.flush({ succeeded: true, message: 'ok', error: null, data: { id: 41 } });

    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    expect(component.logSaveLine).toBe(translation.translate('nutritionLogOnAccount'));
  });

  it('keeps the food in the log and says so when the account refuses it', async () => {
    openPage();
    pickAFood();

    component.addFoodToLog();

    http.expectOne((req) => req.url.endsWith('/api/nutrition/entries')).flush(
      { succeeded: false, message: 'بيانات الطلب غير صحيحة', error: ['bad'], data: null },
      { status: 400, statusText: 'Bad Request' },
    );

    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    expect(component.todayFoods.length).toBe(1);
    expect(component.logSaveLine).toBe(translation.translate('nutritionLogLocalOnly'));
  });

  it('deletes a food on the account when the row is removed', async () => {
    openPage();
    pickAFood();
    component.addFoodToLog();
    http.expectOne((req) => req.url.endsWith('/api/nutrition/entries')).flush(
      { succeeded: true, message: 'ok', error: null, data: { id: 41 } },
    );
    await Promise.resolve();
    await Promise.resolve();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const done = component.deleteFood(component.todayFoods[0].id);

    http.expectOne((req) => req.url.endsWith('/api/nutrition/entries/41') && req.method === 'DELETE')
      .flush({ succeeded: true, message: 'ok', error: null, data: 'deleted' });

    await done;
    confirm.mockRestore();

    expect(component.todayFoods.length).toBe(0);
  });

  it('keeps the row and says so when the account did not delete it', async () => {
    openPage();
    pickAFood();
    component.addFoodToLog();
    http.expectOne((req) => req.url.endsWith('/api/nutrition/entries')).flush(
      { succeeded: true, message: 'ok', error: null, data: { id: 41 } },
    );
    await Promise.resolve();
    await Promise.resolve();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const done = component.deleteFood(component.todayFoods[0].id);

    http.expectOne((req) => req.url.endsWith('/api/nutrition/entries/41')).flush(
      { succeeded: false, message: 'no', error: ['bad'], data: null },
      { status: 400, statusText: 'Bad Request' },
    );

    await done;
    confirm.mockRestore();

    expect(component.todayFoods.length).toBe(1);
    expect(component.storageMessage).toBe(translation.translate('nutritionRemoveFailed'));
  });

  it('removes a food that never reached the account without asking the server', async () => {
    openPage();
    pickAFood();
    component.addFoodToLog();
    http.expectOne((req) => req.url.endsWith('/api/nutrition/entries')).flush(
      { succeeded: false, message: 'no', error: ['bad'], data: null },
      { status: 400, statusText: 'Bad Request' },
    );
    await Promise.resolve();
    await Promise.resolve();

    const confirm = vi.spyOn(window, 'confirm');
    confirm.mockClear();
    await component.deleteFood(component.todayFoods[0].id);

    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
    http.expectNone((req) => req.method === 'DELETE');
    expect(component.todayFoods.length).toBe(0);
  });

  it('marks a food with no food id as local only and sends nothing', async () => {
    openPage();
    component.addPhotoEstimate({
      dishId: 3, name: 'Koshari plate', quantity: 300,
      nutrients: { calories: 450, protein: 15, carbs: 70, fat: 12, fiber: null, sugar: null },
      meal: 'Lunch',
    } as never);
    await Promise.resolve();
    await Promise.resolve();

    http.expectNone((req) => req.url.endsWith('/api/nutrition/entries') && req.method === 'POST');
    expect(component.todayFoods[0].localOnly).toBe(true);
    expect(component.logSaveLine).toBe(translation.translate('nutritionLogLocalOnly'));
  });

  it('shows the account\'s own entries for today', async () => {
    openPage();
    // The page asked once on init; this second read is what the test answers.
    component['syncAccountEntries']();
    http.expectOne((req) => req.url.endsWith('/api/nutrition/entries') && req.method === 'GET').flush({
      succeeded: true, message: 'ok', error: null,
      data: [{ id: 77, foodId: 12, foodName: 'Bananas', mealType: 'breakfast', grams: 100, calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, date: '2026-12-12', eatenAt: null }],
    });
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    expect(component.todayFoods.some((food) => food.entryId === 77)).toBe(true);
    expect(component.totalCalories).toBeGreaterThan(0);
  });

  it('shows one row when the account holds one entry for two identical adds', async () => {
    openPage();
    const today = new Date().toISOString();
    component.loggedFoods = [
      { id: 'a', foodId: '12', name: 'Bananas', brand: '', image: null, quantity: 100, meal: 'Breakfast', nutrients: { calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, fiber: null, sugar: null }, loggedAt: today, entryId: 61 },
      { id: 'b', foodId: '12', name: 'Bananas', brand: '', image: null, quantity: 100, meal: 'Breakfast', nutrients: { calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, fiber: null, sugar: null }, loggedAt: today, entryId: 61 },
    ];
    component['recomputeLoggedFoods']();

    component['syncAccountEntries']();
    http.expectOne((req) => req.url.endsWith('/api/nutrition/entries') && req.method === 'GET').flush({
      succeeded: true, message: 'ok', error: null,
      data: [{ id: 61, foodId: 12, foodName: 'Bananas', mealType: 'breakfast', grams: 100, calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, date: '2026-12-12', eatenAt: null }],
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(component.todayFoods.length).toBe(1);
    expect(component.totalCalories).toBe(89);
  });

  it('unmarks the plan item when its row is removed, so the two agree', async () => {
    openPage();
    component.plan = [{
      id: 5, meal: 'Lunch', time: '13:00', food: 'Rice', quantity: 150,
      calories: 195, protein: 4, carbs: 42, fat: 0.5, eaten: true,
    } as never];
    component.loggedFoods = [{
      id: 'plan-5', foodId: 'plan-5', name: 'Rice', brand: '', image: null, quantity: 150, meal: 'Lunch',
      nutrients: { calories: 195, protein: 4, carbs: 42, fat: 0.5, fiber: null, sugar: null },
      loggedAt: new Date().toISOString(),
    }];
    component['recomputeLoggedFoods']();

    await component.deleteFood('plan-5');

    const unmark = http.expectOne((req) => req.url.endsWith('/api/nutrition/meal-plan/items/5/eaten'));
    expect(unmark.request.method).toBe('PUT');
    expect(unmark.request.body).toEqual({ isEaten: false });
    unmark.flush({ succeeded: true, message: 'ok', error: null, data: null });

    expect(component.plan[0].eaten).toBe(false);
    expect(component.todayFoods.length).toBe(0);
  });

  it('does not send a plan meal, which the account already counts', async () => {
    openPage();

    component.plan = [{
      id: 5,
      food: 'Rice',
      quantity: 150,
      meal: 'Lunch',
      calories: 195,
      protein: 4,
      carbs: 42,
      fat: 0.5,
      eaten: false,
    } as never];
    (component as never as { syncPlannedMealToLog: (meal: unknown) => void })
      .syncPlannedMealToLog(component.plan[0]);

    http.expectNone((req) => req.url.endsWith('/api/nutrition/entries'));
    expect(component.todayFoods.length).toBe(1);
  });
});
