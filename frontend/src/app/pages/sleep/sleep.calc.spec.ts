import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TranslationService } from '../../services/translation.service';
import { ConfirmService } from '../../services/confirm.service';
import { Sleep } from './sleep';

describe('Sleep calculations', () => {
  let translation: TranslationService;
  let http: HttpTestingController;
  let confirmAnswer = true;
  const asked: string[] = [];

  function create(load = true): Sleep {
    const component = TestBed.createComponent(Sleep).componentInstance;
    if (load) {
      component.ngOnInit();
      http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, data: [] });
      http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 0, dailySleepGoalMinutes: 480, recordsCount: 0, goalPercent: 0, status: 'NoData' } });
      http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: null, days: [] } });
    }
    return component;
  }

  it('uses the goal set in Profile over the server default, and the server goal when none is set', () => {
    // No preference: the server's 480 minutes is the goal.
    let component = create();
    expect(component.sleepGoal).toBe(8);

    // A goal saved on the Profile page wins, whatever the server says.
    localStorage.setItem('healthyLifeGoals', JSON.stringify({ sleepGoal: 6.5 }));
    component = create();
    expect(component.sleepGoal).toBe(6.5);

    // An old profile cache with no goals key still carries the preference.
    localStorage.removeItem('healthyLifeGoals');
    localStorage.setItem('healthyLifeProfile', JSON.stringify({ sleepGoal: 9 }));
    component = create();
    expect(component.sleepGoal).toBe(9);

    // A value the Profile page would reject is ignored, not shown.
    localStorage.removeItem('healthyLifeProfile');
    localStorage.setItem('healthyLifeGoals', JSON.stringify({ sleepGoal: 40 }));
    component = create();
    expect(component.sleepGoal).toBe(8);
  });

  it('works the progress out against the stored goal, not the server percentage', () => {
    localStorage.setItem('healthyLifeGoals', JSON.stringify({ sleepGoal: 10 }));
    const component = create(false);
    component['serverSummary'] = {
      averageSleepMinutes: 600, dailySleepGoalMinutes: 480, recordsCount: 1, goalPercent: 125, status: 'AboveRange',
    };
    // 10 h of sleep against a 10 h goal is full, even though the server's own
    // percentage was worked out against its 8 h goal.
    expect(component.sleepGoal).toBe(10);
    expect(component.goalProgress).toBe(100);

    component['serverSummary'] = {
      averageSleepMinutes: 300, dailySleepGoalMinutes: 480, recordsCount: 1, goalPercent: 62.5, status: 'BelowRange',
    };
    expect(component.goalProgress).toBe(50);
  });

  function isoDaysAgo(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() - days);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    confirmAnswer = true;
    asked.length = 0;
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [Sleep],
      providers: [
        { provide: ConfirmService, useValue: { ask: (message: string) => { asked.push(message); return Promise.resolve(confirmAnswer); } } },
provideHttpClient(), provideHttpClientTesting()],
    });
    translation = TestBed.inject(TranslationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('calculates duration within the same day', () => {
    const component = create();

    expect(component.calculateDuration('01:00', '07:30')).toBe(6.5);
  });

  it('calculates duration across midnight', () => {
    const component = create();

    expect(component.calculateDuration('23:00', '07:00')).toBe(8);
  });

  it('returns 0 for equal or invalid times', () => {
    const component = create();

    expect(component.calculateDuration('08:00', '08:00')).toBe(0);
    expect(component.calculateDuration('25:00', '07:00')).toBe(0);
    expect(component.calculateDuration('', '07:00')).toBe(0);
  });

  it('uses 8 hours as the default goal and reads the profile goal', () => {
    expect(create(false).sleepGoal).toBe(8);

    localStorage.setItem('healthyLifeGoals', JSON.stringify({ sleepGoal: 7 }));
    expect(create(false).sleepGoal).toBe(7);
  });

  it('falls back to 8 hours for a broken goal', () => {
    localStorage.setItem('healthyLifeGoals', JSON.stringify({ sleepGoal: -3 }));

    expect(create(false).sleepGoal).toBe(8);
  });

  it('posts the API DTO using the centralized quality enum mapping', () => {
    const component = create();
    component.sleepDate = isoDaysAgo(0);
    component.sleepTime = '23:00';
    component.wakeTime = '07:00';
    component.sleepQuality = 'Good';

    component.saveSleep();
    const request = http.expectOne(request => request.url.endsWith('/api/Sleep'));
    expect(request.request.method).toBe('POST');
    // The backend reads 1 = Poor, 2 = Average, 3 = Good, 4 = Excellent.
    expect(request.request.body).toEqual({ sleepDate: `${isoDaysAgo(0)}T00:00:00`, bedtime: '23:00:00', wakeTime: '07:00:00', quality: 3 });
    request.flush({ succeeded: true, data: null });
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, data: [] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 0, dailySleepGoalMinutes: 480, recordsCount: 0, goalPercent: 0, status: 'NoData' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: null, days: [] } });
    expect(component.formError).toBe('');
  });

  it('sends Excellent as 4, the value the backend means by it', () => {
    const component = create();
    component.sleepDate = isoDaysAgo(0);
    component.sleepTime = '23:00';
    component.wakeTime = '07:00';
    component.sleepQuality = 'Excellent';

    component.saveSleep();
    const request = http.expectOne(request => request.url.endsWith('/api/Sleep'));
    expect(request.request.body.quality).toBe(4);
    request.flush({ succeeded: true, data: null });
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, data: [] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 0, dailySleepGoalMinutes: 480, recordsCount: 0, goalPercent: 0, status: 'NoData' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: null, days: [] } });
  });

  it('reads the backend\'s own numbering back as the right label', () => {
    const component = create(false);
    component.ngOnInit();
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, message: 'ok', error: null, data: [
      { id: 8, sleepDate: '2026-12-05T00:00:00', bedtime: '23:00:00', wakeTime: '07:00:00', quality: 1, durationMinutes: 480 },
      { id: 9, sleepDate: '2026-12-04T00:00:00', bedtime: '23:00:00', wakeTime: '07:00:00', quality: 4, durationMinutes: 480 },
    ] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 480, dailySleepGoalMinutes: 480, recordsCount: 2, goalPercent: 100, status: 'WithinRange' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: 480, days: [] } });

    const byId = (id: number) => component.records.find(record => record.id === id)?.quality;
    expect(byId(8)).toBe('Poor');
    expect(byId(9)).toBe('Excellent');
  });

  it('shows a record saved for today, even when its bedtime is still ahead', () => {
    const component = create(false);
    component.ngOnInit();
    // Today's own record, saved with tonight's bedtime: it is a saved record and
    // belongs in the table like any other.
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, message: 'ok', error: null, data: [
      { id: 20, sleepDate: `${isoDaysAgo(0)}T00:00:00`, bedtime: '23:00:00', wakeTime: '07:00:00', quality: 2, durationMinutes: 480 },
    ] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 480, dailySleepGoalMinutes: 480, recordsCount: 1, goalPercent: 100, status: 'WithinRange' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: 480, days: [] } });

    expect(component.records.map(record => record.id)).toEqual([20]);
    expect(component.records[0].date).toBe(isoDaysAgo(0));
  });

  it('names the real reason when the day already has a record', () => {
    const component = create(false);
    component.ngOnInit();
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, data: [] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 0, dailySleepGoalMinutes: 480, recordsCount: 0, goalPercent: 0, status: 'NoData' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: null, days: [] } });

    component.sleepDate = isoDaysAgo(0);
    component.sleepTime = '23:00';
    component.wakeTime = '07:00';
    component.sleepQuality = 'Good';
    component.saveSleep();

    http.expectOne(request => request.url.endsWith('/api/Sleep') && request.method === 'POST').flush(
      { succeeded: false, message: 'حدث خطأ اثناء معالجة الطلب', error: ['عندك سجل نوم لليوم ده بالفعل'], data: null },
      { status: 400, statusText: 'Bad Request' },
    );
    // The page asks the account whether the day has a record, then says so.
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, data: [
      { id: 21, sleepDate: `${isoDaysAgo(0)}T00:00:00`, bedtime: '23:00:00', wakeTime: '07:00:00', quality: 3, durationMinutes: 480 },
    ] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 480, dailySleepGoalMinutes: 480, recordsCount: 1, goalPercent: 100, status: 'WithinRange' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: 480, days: [] } });

    expect(component.formError).toBe(translation.translate('sleepErrorDuplicateDay'));
  });

  it('refuses a future date', () => {
    const component = create();
    component.sleepDate = isoDaysAgo(-2);

    component.saveSleep();

    expect(component.formError).toBe(translation.translate('sleepErrorFuture'));
    http.expectNone(request => request.method === 'POST');
    expect(component.totalRecords).toBe(0);
  });

  it('asks before replacing a day that already has a record, and adds nothing when declined', async () => {
    const component = create();
    confirmAnswer = false;
    component.records = [{ id: 9, date: isoDaysAgo(0), sleepTime: '23:00', wakeTime: '07:00', duration: 8, quality: 'Good' }];
    component.sleepDate = isoDaysAgo(0);
    component.sleepTime = '22:00';
    await component.saveSleep();

    expect(asked).toEqual([translation.translate('sleepConfirmReplace')]);
    http.expectNone(request => request.method === 'POST');
    http.expectNone(request => request.method === 'PUT');
    expect(component.totalRecords).toBe(0);
  });

  it('replaces the saved record for that day once confirmed', async () => {
    const component = create();
    confirmAnswer = true;
    component.records = [{ id: 9, date: isoDaysAgo(0), sleepTime: '23:00', wakeTime: '07:00', duration: 8, quality: 'Good' }];
    component.sleepDate = isoDaysAgo(0);
    component.sleepTime = '22:00';
    void component.saveSleep();
    await Promise.resolve();
    await Promise.resolve();

    const put = http.expectOne(request => request.method === 'PUT');
    expect(put.request.url).toContain('/api/Sleep/9');
    put.flush({ succeeded: true, data: { id: 9 } });
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, data: [] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 0, dailySleepGoalMinutes: 480, recordsCount: 0, goalPercent: 0, status: 'NoData' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: null, days: [] } });
  });

  it('refuses a duration over 16 hours or zero', () => {
    const component = create();
    component.sleepDate = isoDaysAgo(0);
    component.sleepTime = '01:00';
    component.wakeTime = '18:00';

    component.saveSleep();

    expect(component.formError).toBe(translation.translate('sleepErrorDuration'));
    http.expectNone(request => request.method === 'POST');
  });

  it('uses API summary and weekly fields, including an empty day list', () => {
    const component = create(false);
    component['serverSummary'] = { averageSleepMinutes: 0, dailySleepGoalMinutes: 480, recordsCount: 0, goalPercent: 0, status: 'NoData' };
    component['serverWeekly'] = { averageMinutes: null, days: [
      { date: '2026-11-30', durationMinutes: null },
      { date: '2026-12-01', durationMinutes: null },
      { date: '2026-12-02', durationMinutes: null },
      { date: '2026-12-03', durationMinutes: null },
      { date: '2026-12-04', durationMinutes: null },
      { date: '2026-12-05', durationMinutes: null },
      { date: '2026-12-06', durationMinutes: null },
    ] };
    expect(component.totalRecords).toBe(0);
    expect(component.sleepGoal).toBe(8);
    expect(component.goalStatus).toBe('No data yet');
    expect(component.weeklyData).toHaveLength(7);
    expect(component.weeklyData.every(day => day.hours === 0)).toBe(true);
  });


  it('parses the supplied summary and weekly envelopes and accepts extra record fields', () => {
    const component = create(false);
    component.ngOnInit();
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, message: 'ok', error: null, data: [
      { id: 6, sleepDate: '2026-12-05T00:00:00', bedtime: '23:00:00', wakeTime: '07:00:00', quality: 3, durationMinutes: 480, otherField: 'ignored' },
    ] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, message: 'ok', error: null, data: {
      averageSleepMinutes: 480, dailySleepGoalMinutes: 480, recordsCount: 1, goalPercent: 100, status: 'WithinRange',
    } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, message: 'ok', error: null, data: {
      averageMinutes: 480, days: [
        { date: '2026-11-30', durationMinutes: null },
        { date: '2026-12-01', durationMinutes: null },
        { date: '2026-12-02', durationMinutes: null },
        { date: '2026-12-03', durationMinutes: null },
        { date: '2026-12-04', durationMinutes: null },
        { date: '2026-12-05', durationMinutes: 480 },
        { date: '2026-12-06', durationMinutes: null },
      ],
    } });
    expect(component.records[0]).toEqual({ id: 6, date: '2026-12-05', sleepTime: '23:00', wakeTime: '07:00', duration: 8, quality: 'Good' });
    expect(component.totalRecords).toBe(1);
    expect(component.averageDuration).toBe(8);
    expect(component.goalProgress).toBe(100);
    expect(component.goalStatus).toBe('Within the recommended range');
    expect(component.weeklyAverage).toBe(8);
    expect(component.weeklyData).toHaveLength(7);
    expect(component.weeklyData.find(day => day.date === '2026-12-05')?.hours).toBe(8);
  });

  it('deletes a record by API id', async () => {
    const component = create(false);
    component.records = [{ id: 42, date: isoDaysAgo(1), sleepTime: '23:00', wakeTime: '07:00', duration: 8, quality: 'Good' }];
    confirmAnswer = true;
    void component.deleteRecord(42);
    await Promise.resolve();
    await Promise.resolve();
    const request = http.expectOne(request => request.url.endsWith('/api/Sleep/42'));
    expect(request.request.method).toBe('DELETE');
    request.flush({ succeeded: true, data: null });
    http.expectOne(request => request.url.endsWith('/api/Sleep')).flush({ succeeded: true, data: [] });
    http.expectOne(request => request.url.endsWith('/api/Sleep/summary')).flush({ succeeded: true, data: { averageSleepMinutes: 0, dailySleepGoalMinutes: 480, recordsCount: 0, goalPercent: 0, status: 'NoData' } });
    http.expectOne(request => request.url.endsWith('/api/Sleep/weekly')).flush({ succeeded: true, data: { averageMinutes: null, days: [] } });
  });

  it('ignores invalid saved records', () => {
    localStorage.setItem(
      'healthy-life-sleep-records',
      JSON.stringify([{ id: 1, date: 'x', sleepTime: '23:00', wakeTime: '07:00', duration: 8, quality: 'Good' }]),
    );

    expect(create(false).totalRecords).toBe(0);
  });
});
