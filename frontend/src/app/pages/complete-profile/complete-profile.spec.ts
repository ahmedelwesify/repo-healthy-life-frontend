import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { authInterceptor } from '../../services/auth.interceptor';
import { CompleteProfile } from './complete-profile';
import { environment } from '../../../environments/environment';

describe('CompleteProfile', () => {
  let component: CompleteProfile;
  let fixture: ComponentFixture<CompleteProfile>;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem(AuthService.STORAGE_KEY, JSON.stringify({
      token: 'jwt-token', userId: 'user-1', userName: 'Ahmed', email: 'ahmed@example.com', role: 'User',
    }));
    localStorage.setItem('healthyLifeRegistration', JSON.stringify({ dateOfBirth: '2000-05-17' }));

    await TestBed.configureTestingModule({
      imports: [CompleteProfile],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(CompleteProfile);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  function fillValidForm(): void {
    component.profileForm.setValue({
      heightCm: 180,
      currentWeightKg: 80.5,
      targetWeightKg: 75,
      gender: '1',
      activityLevel: '3',
      goal: '2',
    });
  }

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('sends the required profile values to the backend and navigates only on success', () => {
    fillValidForm();
    component.onSubmit();

    const apiBase = environment.apiBase.replace(/\/+$/, '');
    const request = http.expectOne(`${apiBase}/api/Profile`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.headers.get('Authorization')).toBe('Bearer jwt-token');
    expect(request.request.body).toEqual({
      gender: 1,
      heightCm: 180,
      targetWeightKg: 75,
      activityLevel: 3,
      goal: 2,
      currentWeightKg: 80.5,
    });
    expect(router.navigate).not.toHaveBeenCalled();

    request.flush({ succeeded: true, message: 'ok', error: null, data: null });

    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
    expect(JSON.parse(localStorage.getItem('healthyLifeProfile') ?? '{}')).toMatchObject({
      dateOfBirth: '2000-05-17',
      currentWeightKg: 80.5,
    });
    expect(component.isSubmitting).toBe(false);
  });

  it('shows an API error and does not save or navigate when the backend rejects the profile', () => {
    fillValidForm();
    component.onSubmit();

    http.expectOne(`${environment.apiBase.replace(/\/+$/, '')}/api/Profile`).flush({
      succeeded: false,
      message: 'generic',
      error: ['profile rejected'],
      data: null,
    }, { status: 400, statusText: 'Bad Request' });

    expect(component.submitError).toBe('profile rejected');
    expect(component.showRegisterLink).toBe(false);
    expect(localStorage.getItem('healthyLifeProfile')).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });
});
