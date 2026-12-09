import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { provideRouter } from '@angular/router';

import { Register } from './register';
import { RegistrationCredentials } from '../../services/registration-credentials';
import { environment } from '../../../environments/environment';

describe('Register validation', () => {
  let component: Register;
  let router: Router;

  const validValues = {
    firstName: 'Ahmed',
    lastName: 'Ali',
    dateOfBirth: '2004-09-20',
    phone: '+20 106 487 5948',
    email: 'ahmed@example.com',
    password: 'Strong#123',
    confirmPassword: 'Strong#123',
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [Register],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component = TestBed.createComponent(Register).componentInstance;
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('accepts a fully valid form', () => {
    component.registerForm.setValue(validValues);

    expect(component.registerForm.valid).toBe(true);
  });

  it('rejects an empty form', () => {
    expect(component.registerForm.valid).toBe(false);
    expect(component.f['firstName'].errors?.['required']).toBeTruthy();
  });

  it('rejects names that are only spaces', () => {
    component.registerForm.setValue({ ...validValues, firstName: '   ' });

    expect(component.f['firstName'].invalid).toBe(true);
  });

  it('rejects a bad email', () => {
    component.registerForm.setValue({ ...validValues, email: 'not-an-email' });

    expect(component.f['email'].invalid).toBe(true);
  });

  it('treats an email with spaces around it as invalid', () => {
    component.registerForm.setValue({ ...validValues, email: ' ahmed@example.com ' });

    expect(component.f['email'].invalid).toBe(true);
  });

  it('rejects a bad phone number', () => {
    component.registerForm.setValue({ ...validValues, phone: 'abc' });

    expect(component.f['phone'].invalid).toBe(true);
  });

  it('rejects a birth date in the future', () => {
    const next = new Date();
    next.setFullYear(next.getFullYear() + 1);
    const future = `${next.getFullYear()}-01-01`;
    component.registerForm.setValue({ ...validValues, dateOfBirth: future });

    expect(component.f['dateOfBirth'].errors?.['futureDate']).toBe(true);
  });

  it('rejects a date that does not exist', () => {
    component.registerForm.setValue({ ...validValues, dateOfBirth: '2004-02-31' });

    expect(component.f['dateOfBirth'].errors?.['invalidDate']).toBe(true);
  });

  it('requires 8+ characters, a capital letter and a symbol in the password', () => {
    const check = (password: string) => {
      component.registerForm.patchValue({ password, confirmPassword: password });
      return component.f['password'].valid;
    };

    expect(check('Short#1')).toBe(false);
    expect(check('nocapital#123')).toBe(false);
    expect(check('NoSymbol1234')).toBe(false);
    expect(check('Strong#123')).toBe(true);
  });

  it('flags passwords that do not match', () => {
    component.registerForm.setValue({ ...validValues, confirmPassword: 'Different#1' });

    expect(component.registerForm.errors?.['passwordMismatch']).toBe(true);
  });

  it('does not save or navigate when the form is invalid', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    component.onSubmit();

    expect(component.submitted).toBe(true);
    expect(localStorage.getItem('healthyLifeRegistration')).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('posts the exact RegisterDto, then saves details without the password and opens the code step', () => {
    const http = TestBed.inject(HttpTestingController);

    component.registerForm.setValue({
      ...validValues,
      firstName: '  Ahmed ',
    });

    component.onSubmit();

    expect(component.submitting()).toBe(true);

    const request = http.expectOne(
      `${environment.apiBase.replace(/\/+$/, '')}/api/Auth/register`,
    );
    expect(request.request.body).toEqual({
      firstName: 'Ahmed',
      lastName: 'Ali',
      dateOfBirth: '2004-09-20T00:00:00.000Z',
      phoneNumber: '+201064875948',
      email: 'ahmed@example.com',
      password: 'Strong#123',
      confirmPassword: 'Strong#123',
    });
    request.flush({ succeeded: true, message: 'ok', error: null, data: null });

    const raw = localStorage.getItem('healthyLifeRegistration') ?? '';
    const saved = JSON.parse(raw);
    expect(saved.firstName).toBe('Ahmed');
    expect(saved.email).toBe('ahmed@example.com');
    expect(raw).not.toContain('Strong#123');
    expect(saved.password).toBeUndefined();
    expect(sessionStorage.getItem('healthyLifePendingVerification')).toBe('ahmed@example.com');
    // The password is held in memory for the verify page and never written to
    // browser storage.
    expect(sessionStorage.getItem('healthyLifeRegistrationCredentials')).toBeNull();
    expect(TestBed.inject(RegistrationCredentials).take('ahmed@example.com')).toEqual({
      email: 'ahmed@example.com',
      password: 'Strong#123',
    });
    expect(component.submitting()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/verify-email']);
    http.verify();
  });

  it('shows the backend error and stays on the page when register fails', () => {
    const http = TestBed.inject(HttpTestingController);

    component.registerForm.setValue(validValues);
    component.onSubmit();

    http
      .expectOne(`${environment.apiBase.replace(/\/+$/, '')}/api/Auth/register`)
      .flush(
        { succeeded: false, message: 'generic', error: ['Email already used'], data: null },
        { status: 400, statusText: 'Bad Request' },
      );

    expect(component.errorMessage()).toBe('Email already used');
    expect(component.submitting()).toBe(false);
    expect(localStorage.getItem('healthyLifeRegistration')).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
