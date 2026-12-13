import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';

import { TranslationService } from '../../services/translation.service';
import { ForgotPassword } from './forgot-password';
import { environment } from '../../../environments/environment';

const api = (path: string) => `${environment.apiBase.replace(/\/+$/, '')}/api/Auth/${path}`;
const ok = (data: unknown = null) => ({ succeeded: true, message: 'ok', error: null, data });
const fail = (reason: string) => ({ succeeded: false, message: 'generic', error: [reason], data: null });

describe('ForgotPassword steps (live API)', () => {
  let component: ForgotPassword;
  let translation: TranslationService;
  let router: Router;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    translation = TestBed.inject(TranslationService);
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component = TestBed.createComponent(ForgotPassword).componentInstance;
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('starts on the email step', () => {
    expect(component.step).toBe('email');
  });

  it('asks for an email when it is empty', () => {
    component.email = '   ';
    component.sendVerificationCode();

    expect(component.step).toBe('email');
    expect(component.error).toBe(translation.translate('fpMsgEmail'));
  });

  it('rejects an invalid email', () => {
    component.email = 'bad@email';
    component.sendVerificationCode();

    expect(component.step).toBe('email');
    expect(component.error).toBe(translation.translate('fpMsgEmailBad'));
  });

  it('moves to the code step with a trimmed email', () => {
    component.email = '  ahmed@example.com ';
    component.sendVerificationCode();

    const request = http.expectOne(api('forgot-password'));
    expect(request.request.body).toEqual({ email: 'ahmed@example.com' });
    request.flush(ok('sent'));

    expect(component.step).toBe('code');
    expect(component.email).toBe('ahmed@example.com');
    expect(component.error).toBe('');
  });

  it('needs a code before moving on', () => {
    component.step = 'code';
    component.verificationCode = ' ';
    component.verifyCode();

    expect(component.step).toBe('code');
    expect(component.error).toBe(translation.translate('fpMsgCode'));
  });

  it('moves to the password step after a code is entered', () => {
    component.step = 'code';
    component.email = 'ahmed@example.com';
    component.verificationCode = '123456';
    component.verifyCode();

    const request = http.expectOne(api('verify-otp'));
    expect(request.request.body).toEqual({ email: 'ahmed@example.com', otp: '123456' });
    request.flush(ok('reset-token'));

    expect(component.step).toBe('password');
  });

  it('rejects a code that is not 6 digits without calling the API', () => {
    component.step = 'code';
    component.verificationCode = '12345';
    component.verifyCode();

    expect(component.error).toBe(translation.translate('fpMsgCodeLen'));
    http.expectNone(api('verify-otp'));
  });

  it('shows the backend message for a wrong code and stays on the code step', () => {
    component.step = 'code';
    component.email = 'ahmed@example.com';
    component.verificationCode = '123456';
    component.verifyCode();

    http
      .expectOne(api('verify-otp'))
      .flush(fail('bad code'), { status: 400, statusText: 'Bad Request' });

    expect(component.step).toBe('code');
    expect(component.error).toBe('bad code');
    expect(component.loading).toBe(false);
  });

  it('rejects short passwords and mismatched passwords', () => {
    component.step = 'password';
    component.newPassword = 'short';
    component.confirmPassword = 'short';
    component.resetPassword();
    expect(component.error).toBe(translation.translate('fpMsgPwMin'));

    component.newPassword = 'LongEnough1';
    component.confirmPassword = 'Different1';
    component.resetPassword();
    expect(component.error).toBe(translation.translate('fpMsgNoMatch'));
    expect(component.step).toBe('password');
  });

  it('reaches the success step with matching passwords', () => {
    component.email = 'ahmed@example.com';
    component.step = 'code';
    component.verificationCode = '123456';
    component.verifyCode();
    http.expectOne(api('verify-otp')).flush(ok('reset-token'));

    component.newPassword = 'LongEnough1';
    component.confirmPassword = 'LongEnough1';
    component.resetPassword();

    const request = http.expectOne(api('reset-password'));
    expect(request.request.body).toEqual({
      email: 'ahmed@example.com',
      token: 'reset-token',
      newPassword: 'LongEnough1',
      confirmNewPassword: 'LongEnough1',
    });
    request.flush(ok('done'));

    expect(component.step).toBe('success');
    expect(component.error).toBe('');
  });

  it('goes back to email and clears the sensitive fields', () => {
    component.step = 'password';
    component.verificationCode = '123456';
    component.newPassword = 'LongEnough1';
    component.confirmPassword = 'LongEnough1';

    component.backToEmail();

    expect(component.step).toBe('email');
    expect(component.verificationCode).toBe('');
    expect(component.newPassword).toBe('');
    expect(component.confirmPassword).toBe('');
  });

  it('goes to login', () => {
    component.goToLogin();

    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });
});
