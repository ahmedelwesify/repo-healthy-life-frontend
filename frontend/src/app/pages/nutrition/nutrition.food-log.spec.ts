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

    const post = http.expectOne((req) => req.url.endsWith('/api/food-log') && req.method === 'POST');
    expect(post.request.body).toMatchObject({
      meal: 'breakfast',
      foodId: 12,
      name: 'Foul medames',
      grams: 200,
      calories: 220,
    });
    expect(typeof post.request.body.date).toBe('string');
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

    http.expectOne((req) => req.url.endsWith('/api/food-log')).flush(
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
    http.expectOne((req) => req.url.endsWith('/api/food-log')).flush(
      { succeeded: true, message: 'ok', error: null, data: { id: 41 } },
    );
    await Promise.resolve();
    await Promise.resolve();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const done = component.deleteFood(component.todayFoods[0].id);

    http.expectOne((req) => req.url.endsWith('/api/food-log/41') && req.method === 'DELETE')
      .flush({ succeeded: true, message: 'ok', error: null, data: 'deleted' });

    await done;
    confirm.mockRestore();

    expect(component.todayFoods.length).toBe(0);
  });

  it('keeps the row and says so when the account did not delete it', async () => {
    openPage();
    pickAFood();
    component.addFoodToLog();
    http.expectOne((req) => req.url.endsWith('/api/food-log')).flush(
      { succeeded: true, message: 'ok', error: null, data: { id: 41 } },
    );
    await Promise.resolve();
    await Promise.resolve();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const done = component.deleteFood(component.todayFoods[0].id);

    http.expectOne((req) => req.url.endsWith('/api/food-log/41')).flush(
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
    http.expectOne((req) => req.url.endsWith('/api/food-log')).flush(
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

    http.expectNone((req) => req.url.endsWith('/api/food-log'));
    expect(component.todayFoods.length).toBe(1);
  });
});
