import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { AuthError, AuthService, AuthUser, ProfileUpdateRequest } from './auth.service';
import { environment } from '../../environments/environment';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;

  const apiBase = environment.apiBase.replace(/\/+$/, '');
  const loginUrl = `${apiBase}/api/auth/login`;

  const session: AuthUser = {
    token: 'jwt-token',
    userId: 'user-1',
    userName: 'Ahmed Elwesify',
    email: 'ahmed@example.com',
    role: 'User',
  };

  function createService(): AuthService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    return TestBed.inject(AuthService);
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    service = createService();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('posts the credentials to /api/auth/login', () => {
    service.login('ahmed@example.com', 'secret123').subscribe();

    const request = httpMock.expectOne(loginUrl);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      email: 'ahmed@example.com',
      password: 'secret123',
    });

    request.flush({
      succeeded: true,
      message: 'تم تسجيل الدخول بنجاح',
      error: null,
      data: session,
    });
  });

  it('keeps the session from a camelCase response', () => {
    let received: AuthUser | undefined;
    service.login('ahmed@example.com', 'secret123').subscribe((user) => (received = user));

    httpMock.expectOne(loginUrl).flush({
      succeeded: true,
      message: 'تم تسجيل الدخول بنجاح',
      error: null,
      data: session,
    });

    expect(received).toEqual(session);
    expect(service.isLoggedIn()).toBe(true);
    expect(service.getToken()).toBe('jwt-token');
    expect(service.currentUser()?.userName).toBe('Ahmed Elwesify');
    expect(JSON.parse(sessionStorage.getItem(AuthService.STORAGE_KEY) ?? '{}')).toEqual(session);
  });

  it('posts the Google ID token to /api/Auth/google-login and keeps the session', () => {
    let received: AuthUser | undefined;
    service.loginWithGoogle('google-id-token').subscribe((user) => (received = user));

    const request = httpMock.expectOne(`${apiBase}/api/Auth/google-login`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ idToken: 'google-id-token' });

    request.flush({
      succeeded: true,
      message: 'تم تسجيل الدخول بنجاح',
      error: null,
      data: session,
    });

    expect(received).toEqual(session);
    expect(service.getToken()).toBe('jwt-token');
    expect(JSON.parse(sessionStorage.getItem(AuthService.STORAGE_KEY) ?? '{}')).toEqual(session);
  });

  it('fails the Google sign-in with the API message when the token is refused', () => {
    let failure: AuthError | undefined;
    service.loginWithGoogle('stale-id-token').subscribe({ error: (error: AuthError) => (failure = error) });

    httpMock.expectOne(`${apiBase}/api/Auth/google-login`).flush({
      succeeded: false,
      message: 'توكن جوجل غير صالح',
      error: ['توكن جوجل غير صالح'],
      data: null,
    });

    expect(failure?.message).toBe('توكن جوجل غير صالح');
    expect(service.isLoggedIn()).toBe(false);
  });

  it('accepts a PascalCase response from the API', () => {
    let received: AuthUser | undefined;
    service.login('ahmed@example.com', 'secret123').subscribe((user) => (received = user));

    httpMock.expectOne(loginUrl).flush({
      Succeeded: true,
      Message: 'تم تسجيل الدخول بنجاح',
      Error: null,
      Data: {
        Token: 'jwt-token',
        UserId: 'user-1',
        UserName: 'Ahmed Elwesify',
        Email: 'ahmed@example.com',
        Role: 'User',
      },
    });

    expect(received).toEqual(session);
    expect(service.getToken()).toBe('jwt-token');
  });

  it('sends profile updates to PUT /api/Profile and unwraps success', () => {
    const profile: ProfileUpdateRequest = {
      gender: 1,
      heightCm: 180,
      targetWeightKg: 75,
      activityLevel: 3,
      goal: 2,
      currentWeightKg: 80.5,
    };
    let completed = false;

    service.updateProfile(profile).subscribe(() => (completed = true));

    const request = httpMock.expectOne(`${apiBase}/api/Profile`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(profile);
    request.flush({ succeeded: true, message: 'ok', error: null, data: null });

    expect(completed).toBe(true);
  });

  it('rejects a failed profile response envelope', () => {
    let error: unknown;

    service.updateProfile({
      gender: 1,
      heightCm: 180,
      targetWeightKg: 75,
      activityLevel: 3,
      goal: 2,
      currentWeightKg: 80,
    }).subscribe({ error: (value: unknown) => (error = value) });

    httpMock.expectOne(`${apiBase}/api/Profile`).flush({
      succeeded: false,
      message: 'generic',
      error: ['profile rejected'],
      data: null,
    });

    expect(error).toBeInstanceOf(AuthError);
    expect((error as AuthError).message).toBe('profile rejected');
  });

  it('restores a saved session on startup', () => {
    sessionStorage.setItem(AuthService.STORAGE_KEY, JSON.stringify(session));

    const restored = createService();

    expect(restored.isLoggedIn()).toBe(true);
    expect(restored.getToken()).toBe('jwt-token');
    expect(restored.currentUser()?.email).toBe('ahmed@example.com');
  });

  it('starts signed out when the saved session is broken', () => {
    sessionStorage.setItem(AuthService.STORAGE_KEY, '{not valid json');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const restored = createService();

    expect(restored.isLoggedIn()).toBe(false);
    expect(restored.getToken()).toBeNull();
    consoleError.mockRestore();
  });

  it('throws AuthError with the API message when the login is rejected', () => {
    let error: unknown;
    service
      .login('ahmed@example.com', 'wrong')
      .subscribe({ error: (value: unknown) => (error = value) });

    httpMock.expectOne(loginUrl).flush(
      {
        succeeded: false,
        message: 'حدث خطأ اثناء معالجة الطلب',
        error: ['البريد الإلكتروني أو كلمة السر غير صحيحة'],
        data: null,
      },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(error).toBeInstanceOf(AuthError);
    expect((error as AuthError).message).toBe('البريد الإلكتروني أو كلمة السر غير صحيحة');
    expect((error as AuthError).status).toBe(400);
    expect(service.isLoggedIn()).toBe(false);
    expect(sessionStorage.getItem(AuthService.STORAGE_KEY)).toBeNull();
  });

  it('throws AuthError when a 200 response says succeeded: false', () => {
    let error: unknown;
    service
      .login('ahmed@example.com', 'secret123')
      .subscribe({ error: (value: unknown) => (error = value) });

    httpMock.expectOne(loginUrl).flush({
      succeeded: false,
      message: 'حدث خطأ اثناء معالجة الطلب',
      error: ['الحساب موقوف'],
      data: null,
    });

    expect(error).toBeInstanceOf(AuthError);
    expect((error as AuthError).message).toBe('الحساب موقوف');
    expect(service.isLoggedIn()).toBe(false);
  });

  it('throws AuthError when the envelope carries no token', () => {
    let error: unknown;
    service
      .login('ahmed@example.com', 'secret123')
      .subscribe({ error: (value: unknown) => (error = value) });

    httpMock.expectOne(loginUrl).flush({
      succeeded: true,
      message: 'تم تسجيل الدخول بنجاح',
      error: null,
      data: { userId: 'user-1', userName: 'Ahmed Elwesify' },
    });

    expect(error).toBeInstanceOf(AuthError);
    expect(service.isLoggedIn()).toBe(false);
  });

  it('reports an unreachable backend with status 0', () => {
    let error: unknown;
    service
      .login('ahmed@example.com', 'secret123')
      .subscribe({ error: (value: unknown) => (error = value) });

    httpMock.expectOne(loginUrl).error(new ProgressEvent('error'));

    expect(error).toBeInstanceOf(AuthError);
    expect((error as AuthError).status).toBe(0);
    // Pages show their own translated text first; this is the last-resort message.
    expect((error as AuthError).message).toBe('Something went wrong. Please try again.');
  });

  it('logout clears the session from memory and storage', () => {
    sessionStorage.setItem(AuthService.STORAGE_KEY, JSON.stringify(session));
    const signedIn = createService();

    signedIn.logout();

    expect(signedIn.isLoggedIn()).toBe(false);
    expect(signedIn.getToken()).toBeNull();
    expect(sessionStorage.getItem(AuthService.STORAGE_KEY)).toBeNull();
  });

  it('revokes the refresh token before forgetting the session on sign-out', () => {
    service.login('ahmed@example.com', 'secret123').subscribe();
    httpMock.expectOne(loginUrl).flush({
      succeeded: true, message: 'ok', error: null,
      data: { ...session, refreshToken: 'refresh-abc' },
    });

    service.signOut();

    const revoke = httpMock.expectOne(`${apiBase}/api/Auth/logout`);
    expect(revoke.request.method).toBe('POST');
    expect(revoke.request.body).toEqual({ refreshToken: 'refresh-abc' });
    // The session is gone from this device at once, whatever the backend says.
    expect(service.getToken()).toBeNull();
    revoke.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('signs out locally without calling the backend when there is nothing to revoke', () => {
    service.login('ahmed@example.com', 'secret123').subscribe();
    httpMock.expectOne(loginUrl).flush({ succeeded: true, message: 'ok', error: null, data: session });

    service.signOut();

    httpMock.expectNone(`${apiBase}/api/Auth/logout`);
    expect(service.getToken()).toBeNull();
  });
});
