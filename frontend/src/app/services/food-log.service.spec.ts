import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AuthService } from './auth.service';
import { FoodLogService, SaveFoodLogEntry } from './food-log.service';
import { environment } from '../../environments/environment';

describe('FoodLogService', () => {
  let service: FoodLogService;
  let http: HttpTestingController;

  const apiBase = environment.apiBase.replace(/\/+$/, '');
  const logUrl = `${apiBase}/api/food-log`;

  const entry: SaveFoodLogEntry = {
    date: '2026-12-12T09:30:00.000Z',
    meal: 'breakfast',
    foodId: 12,
    name: 'Foul medames',
    grams: 200,
    calories: 220,
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getToken: () => 'jwt-token' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(FoodLogService);
  });

  afterEach(() => {
    http.verify();
  });

  it('posts the food the backend stores and returns what it saved', async () => {
    const saved = service.save(entry);

    const request = http.expectOne(logUrl);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(entry);
    request.flush({
      succeeded: true,
      message: 'ok',
      error: null,
      data: { id: 41, date: entry.date, meal: 'breakfast', foodId: 12, name: entry.name, grams: 200, calories: 220 },
    });

    await expect(saved).resolves.toMatchObject({ id: 41, name: 'Foul medames' });
  });

  it('answers null when the backend refuses the food, so the page can say it is local', async () => {
    const saved = service.save(entry);

    http.expectOne(logUrl).flush(
      { succeeded: false, message: 'بيانات الطلب غير صحيحة', error: ['الكمية لازم تكون بين 1 و5000 جرام'], data: null },
      { status: 400, statusText: 'Bad Request' },
    );

    await expect(saved).resolves.toBeNull();
  });

  it('deletes one entry on the account', async () => {
    const removed = service.remove(41);

    const request = http.expectOne(`${logUrl}/41`);
    expect(request.request.method).toBe('DELETE');
    request.flush({ succeeded: true, message: 'ok', error: null, data: 'deleted' });

    await expect(removed).resolves.toBe(true);
  });

  it('answers false when the account did not delete the entry', async () => {
    const removed = service.remove(41);

    http.expectOne(`${logUrl}/41`).flush(
      { succeeded: false, message: 'غير موجود', error: ['الطعام غير موجود'], data: null },
      { status: 400, statusText: 'Bad Request' },
    );

    await expect(removed).resolves.toBe(false);
  });

  it('asks for one local day and unwraps the list', async () => {
    const list = service.forDay(new Date(2026, 11, 12, 15, 0, 0));

    const request = http.expectOne((req) => req.url === logUrl);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('from')).toBe('2026-12-12');
    expect(request.request.params.get('to')).toBe('2026-12-13');
    request.flush({
      succeeded: true,
      message: 'ok',
      error: null,
      data: [{ id: 41, date: entry.date, meal: 'breakfast', foodId: 12, name: 'Foul medames', grams: 200, calories: 220 }],
    });

    await expect(list).resolves.toMatchObject([{ id: 41, calories: 220 }]);
  });

  it('sends nothing when nobody is signed in', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getToken: () => null } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const anonymous = TestBed.inject(FoodLogService);

    await expect(anonymous.save(entry)).resolves.toBeNull();
    await expect(anonymous.forDay(new Date(2026, 11, 12))).resolves.toBeNull();
    await expect(anonymous.remove(41)).resolves.toBe(false);
  });
});
