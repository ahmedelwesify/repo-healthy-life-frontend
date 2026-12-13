import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';

import { VerifyEmail } from './verify-email';
import { RegistrationCredentials } from '../../services/registration-credentials';
import { environment } from '../../../environments/environment';

const loginUrl = `${environment.apiBase.replace(/\/+$/, '')}/api/auth/login`;
const url = `${environment.apiBase.replace(/\/+$/, '')}/api/Auth/verify-registration-otp`;

describe('VerifyEmail', () => {
  function create(pendingEmail: string) {
    sessionStorage.clear();
    if (pendingEmail) {
      sessionStorage.setItem('healthyLifePendingVerification', pendingEmail);
    }
    TestBed.configureTestingModule({
      imports: [VerifyEmail],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(VerifyEmail);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, http: TestBed.inject(HttpTestingController) };
  }

  afterEach(() => sessionStorage.clear());

  it('asks only for the code: one input, no email field', () => {
    const { fixture } = create('a@b.co');
    const inputs = fixture.nativeElement.querySelectorAll('input');

    expect(inputs.length).toBe(1);
    expect(inputs[0].id).toBe('otp');
    expect(fixture.nativeElement.textContent).toContain('a@b.co');
  });

  it('sends the carried email with the code and shows success', () => {
    const { component, http } = create('a@b.co');

    component.codeForm.setValue({ otp: ' 123456 ' });
    component.onSubmit();

    expect(component.submitting()).toBe(true);
    const req = http.expectOne(url);
    expect(req.request.body).toEqual({ email: 'a@b.co', otp: '123456' });
    req.flush({ succeeded: true, message: 'ok', error: null, data: null });

    expect(component.verified()).toBe(true);
    expect(component.submitting()).toBe(false);
    expect(sessionStorage.getItem('healthyLifePendingVerification')).toBeNull();
    http.verify();
  });

  it('shows the backend reason when the code is wrong', () => {
    const { component, http } = create('a@b.co');

    component.codeForm.setValue({ otp: '000000' });
    component.onSubmit();
    http.expectOne(url).flush(
      { succeeded: false, message: 'generic', error: ['wrong code'], data: null },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(component.verified()).toBe(false);
    expect(component.errorMessage()).toBe('wrong code');
    http.verify();
  });

  it('does not call the API for an empty code', () => {
    const { component, http } = create('a@b.co');

    component.onSubmit();

    expect(component.errorMessage()).not.toBe('');
    http.expectNone(url);
  });

  it('does not call the API when no registration is waiting', () => {
    const { component, http } = create('');

    component.codeForm.setValue({ otp: '123456' });
    component.onSubmit();

    http.expectNone(url);
    expect(component.errorMessage()).not.toBe('');
  });

  describe('automatic sign-in after verification', () => {
    const ok = { succeeded: true, message: 'ok', error: null, data: null };
    const session = {
      succeeded: true,
      message: 'ok',
      error: null,
      data: { token: 't', userId: '1', userName: 'a', email: 'a@b.co', role: 'User' },
    };

    function verify(http: HttpTestingController, component: VerifyEmail) {
      component.codeForm.setValue({ otp: '123456' });
      component.onSubmit();
      http.expectOne(url).flush(ok);
    }

    afterEach(() => sessionStorage.removeItem('healthyLifeAuth'));

    it('signs in with the held credentials and opens Complete Profile', () => {
      const { component, http } = create('a@b.co');
      TestBed.inject(RegistrationCredentials).hold('a@b.co', 'Secret123');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

      verify(http, component);

      const login = http.expectOne(loginUrl);
      expect(login.request.body).toEqual({ email: 'a@b.co', password: 'Secret123' });
      login.flush(session);

      expect(navigate).toHaveBeenCalledWith('/complete-profile');
      expect(JSON.parse(sessionStorage.getItem('healthyLifeAuth') ?? '{}').token).toBe('t');
      expect(sessionStorage.getItem('healthyLifeRegistrationCredentials')).toBeNull();
      expect(TestBed.inject(RegistrationCredentials).take('a@b.co')).toBeNull();
      http.verify();
    });

    it('keeps the Sign In link when the automatic login fails', () => {
      const { fixture, component, http } = create('a@b.co');
      TestBed.inject(RegistrationCredentials).hold('a@b.co', 'Secret123');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

      verify(http, component);
      http.expectOne(loginUrl).flush(
        { succeeded: false, message: 'no', error: ['no'], data: null },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
      expect(component.verified()).toBe(true);
      expect(fixture.nativeElement.querySelector('a.submit-btn').getAttribute('href')).toBe('/login');
      expect(sessionStorage.getItem('healthyLifeRegistrationCredentials')).toBeNull();
      http.verify();
    });

    it('keeps the registration password out of sessionStorage', () => {
      const { component, http } = create('a@b.co');
      TestBed.inject(RegistrationCredentials).hold('a@b.co', 'Secret123');
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

      verify(http, component);
      http.expectOne(loginUrl).flush(session);

      expect(sessionStorage.getItem('healthyLifeRegistrationCredentials')).toBeNull();
      expect(JSON.stringify(sessionStorage)).not.toContain('Secret123');
      http.verify();
    });

    it('does not log in when no credentials are held', () => {
      const { component, http } = create('a@b.co');

      verify(http, component);

      http.expectNone(loginUrl);
      expect(component.verified()).toBe(true);
      expect(sessionStorage.getItem('healthyLifeRegistrationCredentials')).toBeNull();
      http.verify();
    });

    it('keeps credentials after a failed code until the user abandons the verify page', () => {
      const { fixture, component, http } = create('a@b.co');
      const credentials = TestBed.inject(RegistrationCredentials);
      credentials.hold('a@b.co', 'Secret123');

      component.codeForm.setValue({ otp: '000000' });
      component.onSubmit();
      http.expectOne(url).flush(
        { succeeded: false, message: 'x', error: ['wrong code'], data: null },
        { status: 400, statusText: 'Bad Request' },
      );

      // A wrong code keeps the credentials so the retry can still sign in.
      expect(credentials.take('a@b.co')).toEqual({ email: 'a@b.co', password: 'Secret123' });
      fixture.destroy();
      expect(sessionStorage.getItem('healthyLifePendingVerification')).toBeNull();
      expect(credentials.take('a@b.co')).toBeNull();
      http.verify();
    });
  });
});
