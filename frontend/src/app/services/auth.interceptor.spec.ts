import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { authInterceptor } from './auth.interceptor';
import { AuthService, AuthUser } from './auth.service';
import { AI_BASE, API_BASE } from '../config/app-config';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  const apiBase = API_BASE;
  const aiBase = AI_BASE;

  const session: AuthUser = {
    token: 'jwt-token',
    userId: 'user-1',
    userName: 'Ahmed Elwesify',
    email: 'ahmed@example.com',
    role: 'User',
  };

  function createClient(): HttpClient {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    return TestBed.inject(HttpClient);
  }

  function signIn(): void {
    // AuthService reads the saved session when it is first created, which
    // happens inside the interceptor on the first request.
    sessionStorage.setItem(AuthService.STORAGE_KEY, JSON.stringify(session));
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    http = createClient();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('adds the Bearer header to backend requests when signed in', () => {
    signIn();

    http.get(`${apiBase}/api/auth/login`).subscribe();

    const request = httpMock.expectOne(`${apiBase}/api/auth/login`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer jwt-token');

    request.flush({});
  });

  it('sends the Bearer to the AI proxy as well, because the backend reads the user from it', () => {
    signIn();

    http.post(`${aiBase}/v1/chat`, {}).subscribe();

    const request = httpMock.expectOne(`${aiBase}/v1/chat`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer jwt-token');

    request.flush({});
  });

  it('forwards an AI 401 without refreshing or clearing the app session', () => {
    sessionStorage.setItem(AuthService.STORAGE_KEY, JSON.stringify({ ...session, refreshToken: 'refresh-example' }));
    const onError = vi.fn();
    http.post(`${aiBase}/v1/chat`, {}).subscribe({ error: onError });
    httpMock.expectOne(`${aiBase}/v1/chat`).flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 401 }));
    httpMock.expectNone(`${apiBase}/api/Auth/refresh`);
    expect(TestBed.inject(AuthService).getToken()).toBe(session.token);
  });

  it('leaves other URLs alone', () => {
    signIn();

    http.post('https://example.test/anything', {}).subscribe();

    const request = httpMock.expectOne('https://example.test/anything');
    expect(request.request.headers.has('Authorization')).toBe(false);

    request.flush({});
  });

  it('sends no header when nobody is signed in', () => {
    http.get(`${apiBase}/api/auth/login`).subscribe();

    const request = httpMock.expectOne(`${apiBase}/api/auth/login`);
    expect(request.request.headers.has('Authorization')).toBe(false);

    request.flush({});
  });

  it('never doubles a Bearer prefix that is already in the token', () => {
    sessionStorage.setItem(AuthService.STORAGE_KEY,
      JSON.stringify({ ...session, token: 'Bearer jwt-token' }),
    );

    http.get(`${apiBase}/api/profile`).subscribe();

    const request = httpMock.expectOne(`${apiBase}/api/profile`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer jwt-token');

    request.flush({});
  });
});
