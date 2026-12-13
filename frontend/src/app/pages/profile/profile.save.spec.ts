import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { TranslationService } from '../../services/translation.service';
import { Profile } from './profile';

describe('Profile save', () => {
  let translation: TranslationService;
  let http: HttpTestingController;

  function create(): Profile {
    const component = TestBed.createComponent(Profile).componentInstance;
    component.ngOnInit();
    http
      .expectOne((req) => req.url.endsWith('/api/Profile') && req.method === 'GET')
      .flush({
        succeeded: true,
        message: 'ok',
        error: null,
        data: {
          fullName: 'Ahmed Ali',
          email: 'a@b.com',
          phoneNumber: '+15550100100',
          imageUrl: null,
          birthDate: '2004-09-20T00:00:00',
          age: 22,
          gender: 'Male',
          heightCm: 180,
          currentWeightKg: 80,
          targetWeightKg: 75,
          activityLevel: 'ModeratelyActive',
          goal: 'WeightLoss',
          dailyWaterGoalMl: 3000,
          dailyCalorieGoal: 3299,
        },
      });
    return component;
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(
      'healthyLifeRegistration',
      JSON.stringify({
        firstName: 'Ahmed',
        lastName: 'Ali',
        email: 'a@b.com',
        dateOfBirth: '2004-09-20',
      }),
    );
    localStorage.setItem(
      'healthyLifeProfile',
      JSON.stringify({
        heightCm: 180,
        currentWeightKg: 80,
        targetWeightKg: 75,
        gender: 1,
        goal: 1,
        activityLevel: 3,
      }),
    );
    TestBed.configureTestingModule({
      imports: [Profile],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    translation = TestBed.inject(TranslationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('loads saved data and calculates BMI', () => {
    const component = create();

    expect(component.profile.heightCm).toBe(180);
    expect(component.registration.firstName).toBe('Ahmed');
    expect(component.registration.lastName).toBe('Ali');
    expect(component.registration.phone).toBe('+15550100100');
    expect(component.registration.dateOfBirth).toBe('2004-09-20');
    expect(component.profile.waterGoal).toBe(3);
    expect(component.profile.gender).toBe(1);
    expect(component.profile.activityLevel).toBe(3);
    expect(component.profile.goal).toBe(1);
    expect(component.bmi).toBe('24.7');
  });

  it('saves edits to localStorage and leaves edit mode', () => {
    const component = create();
    component.startEditing();
    component.profile.currentWeightKg = 78;
    component.profile.waterGoal = 3;
    component.registration.firstName = 'Local';
    component.registration.email = 'local@example.com';
    component.registration.dateOfBirth = '2000-01-01';
    component.profile.sleepGoal = 7;

    component.saveProfile();
    const request = http.expectOne(
      (req) => req.url.endsWith('/api/Profile') && req.method === 'PUT',
    );
    expect(request.request.body).toEqual({
      gender: 1,
      heightCm: 180,
      targetWeightKg: 75,
      currentWeightKg: 78,
      activityLevel: 3,
      goal: 1,
    });
    expect(request.request.body).not.toHaveProperty('userId');
    expect(request.request.body).not.toHaveProperty('dateOfBirth');
    expect(request.request.body).not.toHaveProperty('email');
    expect(request.request.body).not.toHaveProperty('firstName');
    request.flush({ succeeded: true, data: null });
    const weighIn = http.expectOne((req) => req.url.endsWith('/api/weight') && req.method === 'POST');
    expect(weighIn.request.body).toEqual({ weightKg: 78 });
    weighIn.flush({ succeeded: true, data: { weightKg: 78, dailyWaterGoalMl: 2730, dailyCalorieGoal: 2900 } });

    expect(component.isEditing).toBe(false);
    expect(component.messageType).toBe('success');
    expect(component.message).toBe(translation.translate('profileSaved'));
    const profile = JSON.parse(localStorage.getItem('healthyLifeProfile') ?? '{}');
    const goals = JSON.parse(localStorage.getItem('healthyLifeGoals') ?? '{}');
    expect(profile.currentWeightKg).toBe(78);
    expect(JSON.parse(localStorage.getItem('healthyLifeRegistration') ?? '{}')).toMatchObject({
      firstName: 'Local',
      email: 'local@example.com',
      dateOfBirth: '2000-01-01',
    });
    expect(goals).toEqual({ waterGoal: 2.73, sleepGoal: 7 });
  });

  it('reports partial success when the Profile write lands but the weigh-in is refused', () => {
    const component = create();
    component.startEditing();
    component.profile.currentWeightKg = 78;
    component.saveProfile();
    http.expectOne((req) => req.url.endsWith('/api/Profile') && req.method === 'PUT')
      .flush({ succeeded: true, data: null });
    http.expectOne((req) => req.url.endsWith('/api/weight') && req.method === 'POST')
      .flush({ succeeded: false, data: null });
    expect(component.message).toBe(translation.translate('profileWeightLogUnconfirmed'));
    expect(component.profile.currentWeightKg).toBe(78);
  });

  it('keeps the goals in sync for the water and sleep pages', () => {
    const component = create();
    component.startEditing();
    component.profile.waterGoal = 4;

    component.saveProfile();
    http
      .expectOne((req) => req.url.endsWith('/api/Profile') && req.method === 'PUT')
      .flush({ succeeded: true, data: null });

    http.expectNone((req) => req.url.endsWith('/api/weight'));
    expect(JSON.parse(localStorage.getItem('healthyLifeGoals') ?? '{}').waterGoal).toBe(3);
    expect(component.profile.waterGoal).toBe(3);
  });

  it('trims names and converts numbers when saving', () => {
    const component = create();
    component.startEditing();
    component.profile.heightCm = '175' as unknown as number;

    component.saveProfile();
    const request = http.expectOne(
      (req) => req.url.endsWith('/api/Profile') && req.method === 'PUT',
    );
    request.flush({ succeeded: true, data: null });

    const registration = JSON.parse(localStorage.getItem('healthyLifeRegistration') ?? '{}');
    const profile = JSON.parse(localStorage.getItem('healthyLifeProfile') ?? '{}');
    expect(registration.firstName).toBe('Ahmed');
    expect(profile.heightCm).toBe(175);
  });

  it('refuses a missing first name and saves nothing', () => {
    const component = create();
    component.startEditing();
    component.registration.firstName = '   ';

    component.saveProfile();

    expect(component.messageType).toBe('error');
    expect(component.message).toBe(translation.translate('profileErrorRequired'));
    expect(component.isEditing).toBe(true);
    expect(JSON.parse(localStorage.getItem('healthyLifeRegistration') ?? '{}').firstName).toBe(
      'Ahmed',
    );
  });

  it('validates height, weight, water goal and sleep goal', () => {
    const component = create();
    component.startEditing();

    component.profile.heightCm = 400;
    component.saveProfile();
    expect(component.message).toBe(translation.translate('profileErrorHeight'));
    component.profile.heightCm = 180;

    component.profile.currentWeightKg = 0;
    component.saveProfile();
    expect(component.message).toBe(translation.translate('profileErrorCurrentWeight'));
    component.profile.currentWeightKg = 80;

    component.profile.waterGoal = 20;
    component.saveProfile();
    expect(component.message).toBe(translation.translate('profileErrorWaterGoal'));
    component.profile.waterGoal = 2.5;

    component.profile.sleepGoal = 0;
    component.saveProfile();
    expect(component.message).toBe(translation.translate('profileErrorSleepGoal'));
  });

  it('cancel restores the original values', () => {
    const component = create();
    component.startEditing();
    component.profile.currentWeightKg = 55;

    component.cancelEditing();

    expect(component.profile.currentWeightKg).toBe(80);
    expect(component.isEditing).toBe(false);
  });

  it('shows the API validation message on HTTP 400 and keeps the editor open', () => {
    const component = create();
    component.startEditing();
    component.profile.heightCm = 180;
    component.saveProfile();
    http
      .expectOne((req) => req.url.endsWith('/api/Profile') && req.method === 'PUT')
      .flush(
        { succeeded: false, message: 'invalid', error: ['height rejected'], data: null },
        { status: 400, statusText: 'Bad Request' },
      );
    expect(component.message).toBe('height rejected');
    expect(component.isEditing).toBe(true);
  });

  it('logout goes to login', () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const component = create();

    component.logout();

    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });
});
