import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TranslationService } from '../../services/translation.service';
import { ConfirmService } from '../../services/confirm.service';
import { WaterTracker } from './water-tracker';

describe('WaterTracker calculations and API integration', () => {
  let translation: TranslationService;
  let httpTesting: HttpTestingController;
  const baseUrl = 'https://healthyplatform-api-mohamed-btawh9crdjbgh6cs.spaincentral-01.azurewebsites.net';
  let confirmAnswer = true;
  const asked: string[] = [];

  async function create(today: object = [], weekly: object = []): Promise<WaterTracker> {
    const component = TestBed.createComponent(WaterTracker).componentInstance;
    component.ngOnInit();
    httpTesting.expectOne(`${baseUrl}/api/Water/today`).flush(today);
    httpTesting.expectOne(`${baseUrl}/api/Water/weekly`).flush(weekly);
    return component;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    confirmAnswer = true;
    asked.length = 0;
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [WaterTracker],
      providers: [provideRouter([]),
        { provide: ConfirmService, useValue: { ask: (message: string) => { asked.push(message); return Promise.resolve(confirmAnswer); } } },
provideHttpClient(), provideHttpClientTesting()],
    });
    translation = TestBed.inject(TranslationService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('uses 2500 ml as the default goal', async () => {
    const component = await create();
    expect(component.dailyGoalMl).toBe(2500);
    expect(component.consumedMl).toBe(0);
    expect(component.remainingMl).toBe(2500);
    expect(component.progressPercentage).toBe(0);
  });

  it('reads the goal in liters from the saved goals', async () => {
    localStorage.setItem('healthyLifeGoals', JSON.stringify({ waterGoal: 3 }));
    const component = await create();
    expect(component.dailyGoalMl).toBe(3000);
  });

  it('normalizes an enveloped today response and weekly records', async () => {
    const today = { succeeded: true, data: { entries: [{ id: 7, amountMl: 500, createdAt: '2026-12-06T10:00:00Z' }] } };
    const weekly = { data: [{ date: '2026-12-06', totalMl: 500 }] };
    const component = await create(today, weekly);
    expect(component.todayEntries).toEqual([{ id: 7, amountMl: 500, createdAt: '2026-12-06T10:00:00Z' }]);
    expect(component.consumedMl).toBe(500);
    expect(component.weeklyHistory.at(-1)?.totalMl).toBe(500);
  });

  it('parses the backend today summary, HH:mm entry times, and weekly envelope', async () => {
    const today = {
      succeeded: true,
      message: 'ok',
      error: null,
      data: {
        entriesCount: 5,
        dailyGoalMl: 3920,
        consumedMl: 950,
        remainingMl: 2970,
        percentCompleted: 24.2,
        entries: [
          { id: 19, amountMl: 250, time: '16:31' },
          { id: 18, amountMl: 150, time: '16:30' },
          { id: 17, amountMl: 150, time: '16:20' },
          { id: 16, amountMl: 150, time: '16:20' },
          { id: 15, amountMl: 250, time: '16:19' },
        ],
      },
    };
    const weekly = {
      succeeded: true,
      message: 'ok',
      error: null,
      data: {
        averageMl: 136,
        goalsReached: 0,
        dailyGoalMl: 3920,
        days: [
          { date: '2026-11-30', totalMl: 0, percentOfGoal: 0 },
          { date: '2026-12-01', totalMl: 0, percentOfGoal: 0 },
          { date: '2026-12-02', totalMl: 0, percentOfGoal: 0 },
          { date: '2026-12-03', totalMl: 0, percentOfGoal: 0 },
          { date: '2026-12-04', totalMl: 0, percentOfGoal: 0 },
          { date: '2026-12-05', totalMl: 0, percentOfGoal: 0 },
          { date: '2026-12-06', totalMl: 950, percentOfGoal: 24.2 },
        ],
      },
    };
    const component = await create(today, weekly);

    expect(component.errorMessage).toBe('');
    expect(component.todayEntries).toHaveLength(5);
    expect(component.todayEntries[0]).toEqual({
      id: 19,
      amountMl: 250,
      createdAt: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}T16:31:00`,
    });
    expect(component.dailyGoalMl).toBe(3920);
    expect(component.consumedMl).toBe(950);
    expect(component.remainingMl).toBe(2970);
    expect(component.progressPercentage).toBe(24.2);
    expect(component.weeklyHistory).toHaveLength(7);
    expect(component.weeklyHistory.at(-1)).toEqual({ date: '2026-12-06', totalMl: 950, percentOfGoal: 24.2 });
    expect(component.getBarHeight(950)).toBe(24.2);
    expect(component.weeklyAverageMl).toBe(136);
    expect(component.daysGoalReached).toBe(0);
  });

  it('accepts a bare today data object and treats empty entries as a clean zero day', async () => {
    const component = await create({ dailyGoalMl: 3920, consumedMl: 0, remainingMl: 3920, percentCompleted: 0, entries: [] }, []);
    expect(component.errorMessage).toBe('');
    expect(component.todayEntries).toEqual([]);
    expect(component.consumedMl).toBe(0);
    expect(component.dailyGoalMl).toBe(3920);
    expect(component.remainingMl).toBe(3920);
    expect(component.progressPercentage).toBe(0);
  });

  it('rejects amounts outside 50-2000 ml or non-integers', async () => {
    const component = await create();
    component.addWater(49);
    expect(component.errorMessage).toBe(translation.translate('waterApiAmountError'));
    component.addWater(2001);
    expect(component.errorMessage).toBe(translation.translate('waterApiAmountError'));
    component.addWater(100.5);
    expect(component.errorMessage).toBe(translation.translate('waterApiAmountError'));
    httpTesting.expectNone(`${baseUrl}/api/Water`);
  });

  it('posts the exact AddWaterDto and reloads after success', async () => {
    const component = await create();
    component.addWater(500);
    const request = httpTesting.expectOne(`${baseUrl}/api/Water`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ amountMl: 500 });
    request.flush({ succeeded: true, data: null });
    httpTesting.match(`${baseUrl}/api/Water/today`).forEach((req) => req.flush([{ id: 8, amountMl: 500, createdAt: '2026-12-06T10:00:00Z' }]));
    httpTesting.match(`${baseUrl}/api/Water/weekly`).forEach((req) => req.flush([{ date: '2026-12-06', totalMl: 500 }]));
    expect(component.todayEntries.length).toBe(1);
    expect(component.consumedMl).toBe(500);
  });

  it('deletes a backend entry by id', async () => {
    const component = await create([{ id: 17, amountMl: 250, createdAt: '2026-12-06T10:00:00Z' }], []);
    // The delete asks for confirmation first, in the page itself.
    await component.deleteEntry(17);
    expect(asked).toContain(translation.translate('waterDeleteConfirm'));
    const request = httpTesting.expectOne(`${baseUrl}/api/Water/17`);
    expect(request.request.method).toBe('DELETE');
    request.flush({ succeeded: true, data: null });
    httpTesting.expectOne(`${baseUrl}/api/Water/today`).flush([]);
    httpTesting.expectOne(`${baseUrl}/api/Water/weekly`).flush([]);
    await Promise.resolve();
    expect(component.todayEntries).toEqual([]);
  });

  it('shows API envelope failures instead of success', async () => {
    const component = await create();
    component.addWater(250);
    httpTesting.expectOne(`${baseUrl}/api/Water`).flush({ succeeded: false, message: 'not saved' });
    expect(component.errorMessage).toBe(translation.translate('waterApiError'));
    expect(component.successMessage).toBe('');
  });

  it('shows an API error instead of pretending a save worked', async () => {
    const component = await create();
    component.addWater(250);
    httpTesting.expectOne(`${baseUrl}/api/Water`).flush({}, { status: 500, statusText: 'Server Error' });
    expect(component.errorMessage).toBe(translation.translate('waterApiError'));
    expect(component.todayEntries).toEqual([]);
  });

  it('does not duplicate the same error when both reads fail alike', async () => {
    const component = TestBed.createComponent(WaterTracker).componentInstance;
    component.ngOnInit();
    httpTesting.expectOne(`${baseUrl}/api/Water/today`).flush({}, { status: 401, statusText: 'Unauthorized' });
    httpTesting.expectOne(`${baseUrl}/api/Water/weekly`).flush({}, { status: 401, statusText: 'Unauthorized' });
    const message = translation.translate('waterApiAuthError');
    expect(component.errorMessage).toBe(message);
  });

  it('shows a read error for unrecognized server response shapes', async () => {
    const component = await create({ succeeded: true, data: { somethingElse: 3 } }, []);
    expect(component.errorMessage).toContain(translation.translate('waterApiReadError'));
  });

  it('edits a recorded amount through PUT and recalculates the day', async () => {
    const component = await create(
      [{ id: 21, amountMl: 250, createdAt: '2026-12-06T10:00:00Z' }],
      [{ date: '2026-12-06', totalMl: 250 }],
    );

    component.startEdit(component.todayEntries[0]);
    expect(component.editingEntryId).toBe(21);
    component.editingAmount = 400;
    component.saveEdit(component.todayEntries[0]);

    const request = httpTesting.expectOne(`${baseUrl}/api/Water/21`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ amountMl: 400 });
    request.flush({ succeeded: true, data: null });
    httpTesting.match(`${baseUrl}/api/Water/today`).forEach((req) =>
      req.flush([{ id: 21, amountMl: 400, createdAt: '2026-12-06T10:00:00Z' }]));
    httpTesting.match(`${baseUrl}/api/Water/weekly`).forEach((req) =>
      req.flush([{ date: '2026-12-06', totalMl: 400 }]));

    expect(component.consumedMl).toBe(400);
    expect(component.editingEntryId).toBeNull();
    expect(component.successMessage).toBe(translation.translate('waterUpdated'));
  });

  it('refuses an amount the backend would reject', async () => {
    const component = await create([{ id: 22, amountMl: 250, createdAt: '2026-12-06T10:00:00Z' }], []);

    component.startEdit(component.todayEntries[0]);
    component.editingAmount = 10;
    component.saveEdit(component.todayEntries[0]);

    httpTesting.expectNone(`${baseUrl}/api/Water/22`);
    expect(component.errorMessage).toBe(translation.translate('waterAmountInvalid'));
  });
});
