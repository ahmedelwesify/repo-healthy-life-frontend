import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Cardio } from './cardio';
import { ConfirmService } from '../../services/confirm.service';

let confirmAnswer = true;
const asked: string[] = [];

describe('Cardio', () => {
  let component: Cardio;
  let fixture: ComponentFixture<Cardio>;
  let http: HttpTestingController;

  const isSessionsRead = (url: string) => url.endsWith('/api/Cardio');

  function flushReads(today: unknown, weekly: unknown, sessions: unknown): void {
    http.expectOne(request => request.url.endsWith('/api/Cardio/today')).flush({ succeeded: true, data: today });
    http.expectOne(request => request.url.endsWith('/api/Cardio/weekly')).flush({ succeeded: true, data: weekly });
    http.match(request => isSessionsRead(request.url))
      .forEach(request => request.flush({ succeeded: true, message: 'ok', error: null, data: sessions }));
  }

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Cardio],
      providers: [
        { provide: ConfirmService, useValue: { ask: (message: string) => { asked.push(message); return Promise.resolve(confirmAnswer); } } },
provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    localStorage.clear();
    sessionStorage.clear();
    // A signed-in session, so the cardio service has a token to send.
    sessionStorage.setItem('healthyLifeAuth', JSON.stringify({ token: 'test-token', userId: 'user-1' }));
    fixture = TestBed.createComponent(Cardio);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    flushReads({ isDone: false, durationMinutes: null }, { days: [], totalMinutes: 0 }, []);
    await fixture.whenStable();
  });

  afterEach(() => {
    // Anything a test left open is answered here, so one failure cannot cascade.
    http.match(() => true).forEach(request => request.flush({ succeeded: true, message: 'ok', error: null, data: [] }));
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('parses the empty today, weekly and session envelopes', () => {
    expect(component.todayDone).toBe(false);
    expect(component.todayDurationMinutes).toBeNull();
    expect(component.weekDays).toEqual([]);
    expect(component.weekTotalMinutes).toBe(0);
    expect(component.recentActivities).toEqual([]);
  });

  it('saves the session to the account in the shape the backend takes', async () => {
    component.selectedExercise = component.exercises[0];
    component.activityDuration = 40;
    component.activityDistance = 3.5;
    component.activityDate = component['getLocalToday']();

    component.saveActivity();
    await Promise.resolve();
    await Promise.resolve();

    const request = http.expectOne(request => isSessionsRead(request.url) && request.method === 'POST');
    expect(request.request.body).toMatchObject({
      activityType: component.exercises[0].category.toLowerCase(),
      durationMinutes: 40,
      distanceKm: 3.5,
      activityId: component.exercises[0].name.slice(0, 50),
    });
    expect(typeof request.request.body.performedAt).toBe('string');
    request.flush({ succeeded: true, message: 'ok', error: null, data: { id: 5, durationMinutes: 40 } });
    await Promise.resolve();
    await Promise.resolve();

    flushReads({ isDone: true, durationMinutes: 40 }, { days: [], totalMinutes: 40 }, [
      { id: 5, activityType: 'indoor', activityId: component.exercises[0].name, durationMinutes: 40, distanceKm: 3.5, calories: 300, date: component['getLocalToday']() },
    ]);

    await Promise.resolve();
    await Promise.resolve();

    expect(component.todayDone).toBe(true);
    expect(component.todayDurationMinutes).toBe(40);
    expect(component.recentActivities[0].duration).toBe(40);
    expect(component.weekTotalMinutes).toBe(40);
  });

  it('reads the week from the account, never by adding a local copy of the same minutes', () => {
    component.recentActivities = [
      { id: 1, exerciseName: 'Walking', intensity: 'Moderate', duration: 60, distance: null, calories: null, date: component['getLocalToday']() },
    ];

    expect(component.weekTotalMinutes).toBe(0);
  });

  it('rejects a day that would pass the API limit without posting anything', () => {
    component.selectedExercise = component.exercises[0];
    component.activityDate = component['getLocalToday']();
    component.activityDuration = 30;
    // The account already holds 290 minutes for today.
    component['todayState'] = { isDone: true, durationMinutes: 290 };

    component.saveActivity();

    http.expectNone(request => isSessionsRead(request.url) && request.method === 'POST');
    expect(component.activityMessage).not.toBe('');
  });

  it('adds the session calories it has instead of hiding the whole total', () => {
    // Two sessions with a figure and one saved before the backend recorded
    // calories: the total is the two, not a dash.
    component.recentActivities = [
      { id: 31, exerciseName: 'Walking', intensity: 'Moderate', duration: 30, distance: null, calories: 165, date: '2026-12-11' },
      { id: 32, exerciseName: 'Running', intensity: 'High Intensity', duration: 40, distance: null, calories: 446, date: '2026-12-12' },
      { id: 33, exerciseName: 'Cycling', intensity: 'Moderate', duration: 20, distance: null, calories: null, date: '2026-12-13' },
    ];

    expect(component.totalCalories).toBe(611);

    // Nothing with a figure is still "not tracked", not zero.
    component.recentActivities = component.recentActivities.map(
      (activity) => ({ ...activity, calories: null }),
    );
    expect(component.totalCalories).toBeNull();
  });

  it('deletes today\'s sessions on the account one by one', async () => {
    const today = component['getLocalToday']();
    component.recentActivities = [
      { id: 11, exerciseName: 'Walking', intensity: 'Moderate', duration: 20, distance: null, calories: null, date: today },
      { id: 12, exerciseName: 'Cycling', intensity: 'Moderate', duration: 15, distance: null, calories: null, date: today },
    ];
    confirmAnswer = true;

    component.deleteTodayActivity();
    await Promise.resolve();
    await Promise.resolve();

    http.expectOne(request => request.url.endsWith('/api/Cardio/11') && request.method === 'DELETE')
      .flush({ succeeded: true, message: 'ok', error: null, data: true });
    http.expectOne(request => request.url.endsWith('/api/Cardio/12') && request.method === 'DELETE')
      .flush({ succeeded: true, message: 'ok', error: null, data: true });

    await Promise.resolve();
    await Promise.resolve();
    await fixture.whenStable();
    flushReads({ isDone: false, durationMinutes: null }, { days: [], totalMinutes: 0 }, []);
  });

  it('removes one session from the account and leaves the day\'s others alone', async () => {
    const today = component['getLocalToday']();
    component.recentActivities = [
      { id: 21, exerciseName: 'Walking', intensity: 'Moderate', duration: 20, distance: null, calories: null, date: today },
      { id: 22, exerciseName: 'Cycling', intensity: 'Moderate', duration: 15, distance: null, calories: null, date: today },
    ];
    confirmAnswer = true;

    component.deleteActivity(component.recentActivities[0]);
    await Promise.resolve();
    await Promise.resolve();

    http.expectOne(request => request.url.endsWith('/api/Cardio/21') && request.method === 'DELETE')
      .flush({ succeeded: true, message: 'ok', error: null, data: true });

    await Promise.resolve();
    await Promise.resolve();
    flushReads({ isDone: true, durationMinutes: 15 }, { days: [], totalMinutes: 15 }, []);

    expect(component.recentActivities.some(activity => activity.id === 21)).toBe(false);
  });

  it('says so when the account refuses the session', async () => {
    component.selectedExercise = component.exercises[0];
    component.activityDate = component['getLocalToday']();
    component.activityDuration = 40;

    component.saveActivity();
    await Promise.resolve();
    await Promise.resolve();

    http.expectOne(request => isSessionsRead(request.url) && request.method === 'POST').flush(
      { succeeded: false, message: 'no', error: ['bad'], data: null },
      { status: 400, statusText: 'Bad Request' },
    );
    await fixture.whenStable();

    expect(component.activityMessage).toBe(component.translation.translate('cardioApiError'));
  });

  it('rejects duration outside the supported API bounds', () => {
    component.selectedExercise = component.exercises[0];
    component.activityDate = component['getLocalToday']();
    component.activityDuration = 4;

    component.saveActivity();

    http.expectNone(request => isSessionsRead(request.url) && request.method === 'POST');
    expect(component.activityMessage).toBe(component.translation.translate('cardioErrorDuration'));
  });
  it('edits duration without replacing the original timestamp or metadata', async () => {
    const session = { id: 16, activityId: 'Walking', activityType: 'outdoor', activityTypeId: 2,
      performedAt: '2026-12-11T12:00:00Z', date: '2026-12-11', time: '14:00', durationMinutes: 20,
      distanceKm: 2, met: 4, weightKg: 70, calories: 98 };
    const activity = component['sessionToActivity'](session);
    component.startActivityEdit(activity);
    component.editingDuration = 25;
    const saved = component.saveActivityEdit(activity);
    const put = http.expectOne(req => req.method === 'PUT' && req.url.endsWith('/api/Cardio/16'));
    expect(put.request.body).toEqual({ activityType: 'outdoor', activityId: 'Walking', distanceKm: 2,
      durationMinutes: 25, met: 4, weightKg: 70, calories: 123, performedAt: session.performedAt });
    put.flush({ succeeded: true, data: { ...session, durationMinutes: 25 } });
    await saved;
    flushReads({}, { days: [] }, [{ ...session, durationMinutes: 25 }]);
    expect(component.editingActivityId).toBeNull();
  });

  it('keeps a calorie figure when the session stored an estimate but no MET', async () => {
    // A session the app created carries the estimate only: met and weightKg are
    // null on the account, so the edit has to scale what is stored.
    const session = { id: 17, activityId: 'Treadmill Walking', activityType: 'indoor', activityTypeId: 1,
      performedAt: '2026-12-12T15:54:21Z', date: component['getLocalToday'](), time: '17:54',
      durationMinutes: 12, distanceKm: 1.2, met: null, weightKg: null, calories: 93 };
    const activity = component['sessionToActivity'](session);
    component.startActivityEdit(activity);
    component.editingDuration = 15;
    const saved = component.saveActivityEdit(activity);
    const put = http.expectOne(req => req.method === 'PUT' && req.url.endsWith('/api/Cardio/17'));
    expect(put.request.body.calories).toBe(116);
    expect(put.request.body.distanceKm).toBe(1.2);
    expect(put.request.body.performedAt).toBe(session.performedAt);
    put.flush({ succeeded: true, data: { ...session, durationMinutes: 15, calories: 116 } });
    await saved;
    flushReads({}, { days: [] }, [{ ...session, durationMinutes: 15, calories: 116 }]);
  });

});
