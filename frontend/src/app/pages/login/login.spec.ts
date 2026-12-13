import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';

import { Login } from './login';
import { environment } from '../../../environments/environment';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let httpMock: HttpTestingController;

  const loginUrl = `${environment.apiBase.replace(/\/+$/, '')}/api/auth/login`;

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;

    await fixture.whenStable();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows one password visibility icon and switches it when pressed', () => {
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const toggle = page.querySelector<HTMLButtonElement>('.toggle-password')!;
    const input = page.querySelector<HTMLInputElement>('#password')!;
    const icon = () => toggle.querySelector('hl-icon')?.getAttribute('ng-reflect-name') ??
      toggle.querySelector('hl-icon')?.innerHTML;
    expect(toggle.querySelectorAll('hl-icon')).toHaveLength(1);
    expect(input.type).toBe('password');
    const hiddenIcon = icon();
    toggle.click();
    fixture.detectChanges();
    expect(input.type).toBe('text');
    expect(toggle.querySelectorAll('hl-icon')).toHaveLength(1);
    expect(icon()).not.toBe(hiddenIcon);
    toggle.click();
    fixture.detectChanges();
    expect(input.type).toBe('password');
    expect(icon()).toBe(hiddenIcon);
  });

  it('signs in and stays disabled while the request runs', () => {
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigateByUrl')
      .mockResolvedValue(true);

    component.loginForm.setValue({ email: 'ahmed@example.com', password: 'secret123' });
    component.onSubmit();

    expect(component.submitting()).toBe(true);

    httpMock.expectOne(loginUrl).flush({
      succeeded: true,
      message: 'تم تسجيل الدخول بنجاح',
      error: null,
      data: {
        token: 'jwt-token',
        userId: 'user-1',
        userName: 'Ahmed Elwesify',
        email: 'ahmed@example.com',
        role: 'User',
      },
    });

    expect(component.submitting()).toBe(false);
    expect(component.errorMessage()).toBe('');
    expect(navigate).toHaveBeenCalledWith('/dashboard');
  });

  it('shows the app\'s own translated message, not the backend text, when the login fails', async () => {
    component.loginForm.setValue({ email: 'ahmed@example.com', password: 'wrong' });
    component.onSubmit();

    httpMock.expectOne(loginUrl).flush(
      {
        succeeded: false,
        message: 'حدث خطأ اثناء معالجة الطلب',
        error: ['البريد الإلكتروني أو كلمة السر غير صحيحة'],
        data: null,
      },
      { status: 400, statusText: 'Bad Request' },
    );

    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('Sign in failed. Check your email and password.');
    expect(fixture.nativeElement.textContent).not.toContain(
      'البريد الإلكتروني أو كلمة السر غير صحيحة',
    );
    expect(component.submitting()).toBe(false);
  });

  it('does not call the API for an empty form', () => {
    component.onSubmit();

    expect(component.errorMessage()).toBe('Enter your email and password.');
    httpMock.expectNone(loginUrl);
  });

  it('shows a per-field email message instead of the general sentence', () => {
    component.loginForm.setValue({ email: 'not-an-email', password: 'secret123' });
    component.onSubmit();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Enter a valid email address.');
    expect(component.errorMessage()).toBe('');
    httpMock.expectNone(loginUrl);
  });

  it('keeps the general sentence when both fields are empty', () => {
    component.onSubmit();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(component.errorMessage()).toBe('Enter your email and password.');
    expect(text).toContain('Email address is required.');
    expect(text).toContain('Password is required.');
    httpMock.expectNone(loginUrl);
  });
});
