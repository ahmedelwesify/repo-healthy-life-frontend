import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, firstValueFrom, map, of, tap, throwError } from 'rxjs';

import { API_BASE } from '../config/app-config';
import { adoptUserData, parkUserData } from './user-data';

/**
 * The backend wraps every response in this envelope
 * (HealthyPlatform.Application/Common/ApiResponse.cs):
 * { succeeded, message, error, data }.
 */
export interface ApiEnvelope<T> {
  succeeded: boolean;
  message: string;
  error: string[] | null;
  data: T | null;
}

/**
 * The signed-in user, as returned in the envelope's data by
 * POST /api/auth/login (AuthResponseDto on the backend).
 *
 * There is no refresh token: the backend returns the JWT and nothing else.
 */
export interface AuthUser {
  token: string;
  /** Long-lived token the backend issues beside the JWT; renews it when it expires. */
  refreshToken?: string;
  userId: string;
  userName: string;
  email: string;
  role: string;
}

/** POST /api/Auth/register (RegisterDto in swagger.json). */
export interface RegisterRequest {
  firstName: string;
  lastName: string;
  /** ISO date-time, e.g. 2000-05-17T00:00:00.000Z. */
  dateOfBirth: string;
  phoneNumber: string;
  email: string;
  password: string;
  confirmPassword: string;
}

/** POST /api/Auth/verify-registration-otp (VerifyRegistrationOtpDto). */
export interface VerifyRegistrationOtpRequest {
  email: string;
  otp: string;
}

/** POST /api/Auth/reset-password (ResetPasswordDto). */
export interface ResetPasswordRequest {
  email: string;
  token: string;
  newPassword: string;
  confirmNewPassword: string;
}

/** PUT /api/Profile request body from the backend profile contract. */
export interface ProfileUpdateRequest {
  gender: number;
  heightCm: number;
  targetWeightKg: number;
  activityLevel: number;
  goal: number;
  currentWeightKg: number | null;
}

/**
 * An auth call that did not succeed, carrying the backend's own message when it
 * sent one. The backend puts the real reason in `error[]` and keeps `message`
 * generic, so `errors[0]` is usually the useful text.
 */
/** Shown when a failure carries no message of its own; pages try their own translated text first. */
/** The app's own last-resort text, used when the backend says nothing usable. */
export const FALLBACK_ERROR_MESSAGE = 'Something went wrong. Please try again.';

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    readonly errors: string[] = [],
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

type UnknownRecord = Record<string, unknown>;

/** Narrows an unknown JSON value to a plain object, or null. */
function asRecord(value: unknown): UnknownRecord | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  return value as UnknownRecord;
}

/** First non-empty string found under any of the given keys. */
function pickString(source: UnknownRecord | null, ...keys: string[]): string {
  if (!source) {
    return '';
  }

  for (const key of keys) {
    const value = source[key];

    if (typeof value === 'string' && value.trim() !== '') {
      return value.trim();
    }
  }

  return '';
}

/** The envelope's error list, keeping only usable strings. */
function errorList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    .map((item) => item.trim());
}

function envelopeMessage(envelope: UnknownRecord | null): string {
  return pickString(envelope, 'message', 'Message');
}

/**
 * Connects the app to the ASP.NET Core backend's authentication endpoints.
 *
 * Covers login, register, verify-registration-otp, forgot-password,
 * verify-otp and reset-password. Request bodies follow the backend's
 * swagger.json exactly (RegisterDto, VerifyRegistrationOtpDto,
 * ForgotPasswordDto, VerifyOtpDto, ResetPasswordDto). The spec publishes no
 * response schemas, so responses are read from the {succeeded, message,
 * error, data} envelope and the key casing is accepted in both forms.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  /** Storage key; follows the app's healthyLife* naming. */
  static readonly STORAGE_KEY = 'healthyLifeAuth';

  /**
   * Where the session is kept.
   *
   * sessionStorage, not localStorage: a refresh in the tab someone is already
   * using keeps them signed in, while a new tab, a reopened browser or a return
   * visit tomorrow starts at the login page. A browser that refuses storage
   * still works for the open tab, because the session in memory is the one
   * every request carries.
   */
  private static sessionStore(): Storage | null {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }

  /**
   * Changes the signed-in user's password.
   *
   * The backend checks the current password itself and answers with the usual
   * envelope, so a wrong current password comes back as a failed call rather
   * than a thrown validation error. True means the password really changed.
   */
  /**
   * Asks the backend to send a new registration code to the same address.
   *
   * The endpoint takes only the email, and it answers 200 with a message either
   * way, so the page can say "sent" without learning whether the address exists.
   */
  async resendRegistrationOtp(email: string): Promise<boolean> {
    try {
      const response = await firstValueFrom(
        this.http.post<unknown>(`${this.baseUrl}/api/Auth/resend-registration-otp`, { email }),
      );
      const envelope = response as { succeeded?: boolean } | null;

      return envelope?.succeeded !== false;
    } catch {
      return false;
    }
  }

  async changePassword(
    currentPassword: string,
    newPassword: string,
    confirmNewPassword: string,
  ): Promise<boolean> {
    try {
      const response = await firstValueFrom(
        this.http.post<unknown>(`${this.baseUrl}/api/Auth/change-password`, {
          currentPassword,
          newPassword,
          confirmNewPassword,
        }),
      );

      // The backend answers 200 even when it refuses the change (a wrong
      // current password lands here), so the envelope decides, not the status.
      const envelope = response as { succeeded?: boolean } | null;
      return envelope?.succeeded !== false;
    } catch {
      return false;
    }
  }


  /** sessionStorage key for the email that is waiting for its code. */
  static readonly PENDING_KEY = 'healthyLifePendingVerification';

  private readonly http = inject(HttpClient);
  private readonly baseUrl = API_BASE;
  private readonly user = signal<AuthUser | null>(this.restore());

  constructor() {
    const existing = this.user();
    if (existing) {
      adoptUserData(existing.userId, true);
    }
  }

  /** The signed-in user, or null. */
  readonly currentUser = this.user.asReadonly();

  /** True when a session is stored. */
  readonly isLoggedIn = computed(() => this.user() !== null);

  /**
   * Signs in with POST /api/auth/login and keeps the session on success.
   *
   * Emits the signed-in user, or fails with an AuthError that carries the
   * backend's message.
   */
  login(email: string, password: string): Observable<AuthUser> {
    // The backend binds the body case-insensitively, so camelCase is fine.
    return this.http.post<unknown>(`${this.baseUrl}/api/auth/login`, { email, password }).pipe(
      map((response) => this.readSession(response)),
      tap((session) => this.save(session)),
      catchError((error: unknown) => throwError(() => this.toAuthError(error))),
    );
  }

  /**
   * Signs in with a Google ID token and keeps the session on success.
   *
   * POST /api/Auth/google-login takes the token Google handed the browser and
   * answers with the same envelope as a password login, so the session is read
   * and saved exactly the same way. The backend verifies the token; nothing
   * here trusts it.
   */
  loginWithGoogle(idToken: string): Observable<AuthUser> {
    return this.http.post<unknown>(`${this.baseUrl}/api/Auth/google-login`, { idToken }).pipe(
      map((response) => this.readSession(response)),
      tap((session) => this.save(session)),
      catchError((error: unknown) => throwError(() => this.toAuthError(error))),
    );
  }

  /**
   * POST /api/Auth/register. Emits the backend's message; the account is not
   * usable until the emailed code is confirmed with verifyRegistrationOtp.
   */
  register(request: RegisterRequest): Observable<string> {
    return this.postEnvelope('register', request).pipe(map((envelope) => envelope.message));
  }

  /** POST /api/Auth/verify-registration-otp. Emits the backend's message. */
  verifyRegistrationOtp(request: VerifyRegistrationOtpRequest): Observable<string> {
    return this.postEnvelope('verify-registration-otp', request).pipe(
      map((envelope) => envelope.message),
    );
  }

  /**
   * POST /api/Auth/forgot-password. The backend answers success even for an
   * unknown email, so a success here does not prove the account exists.
   */
  forgotPassword(email: string): Observable<string> {
    return this.postEnvelope('forgot-password', { email }).pipe(
      map((envelope) => envelope.message),
    );
  }

  /**
   * POST /api/Auth/verify-otp. Emits the reset token that reset-password needs.
   *
   * The spec has no response schema, so the token is read from `data` as a
   * plain string or as { token }. If neither is present this fails instead of
   * guessing.
   */
  verifyOtp(email: string, otp: string): Observable<string> {
    return this.postEnvelope('verify-otp', { email, otp }).pipe(
      map((envelope) => {
        const data = envelope.data;
        const token =
          typeof data === 'string' ? data.trim() : pickString(asRecord(data), 'token', 'Token');

        if (!token) {
          throw new AuthError(envelope.message, null, []);
        }

        return token;
      }),
    );
  }

  /** POST /api/Auth/reset-password. Emits the backend's message. */
  resetPassword(request: ResetPasswordRequest): Observable<string> {
    return this.postEnvelope('reset-password', request).pipe(map((envelope) => envelope.message));
  }

  /**
   * PUT /api/Profile with the current JWT supplied by the auth interceptor.
   * Rejects both HTTP errors and a failed standard API envelope.
   */
  updateProfile(request: ProfileUpdateRequest): Observable<void> {
    return this.http.put<unknown>(`${this.baseUrl}/api/Profile`, request).pipe(
      map((response) => {
        const envelope = asRecord(response);
        const errors = errorList(envelope?.['error'] ?? envelope?.['Error']);
        const succeeded = envelope?.['succeeded'] ?? envelope?.['Succeeded'];

        if (succeeded === false) {
          throw new AuthError(errors[0] ?? envelopeMessage(envelope), null, errors);
        }
      }),
      catchError((error: unknown) => throwError(() => this.toAuthError(error))),
    );
  }

  /** The email waiting for its registration code, kept for the verify page. */
  pendingVerificationEmail(): string {
    try {
      return sessionStorage.getItem(AuthService.PENDING_KEY) ?? '';
    } catch {
      return '';
    }
  }

  setPendingVerificationEmail(email: string): void {
    try {
      if (email) {
        sessionStorage.setItem(AuthService.PENDING_KEY, email);
      } else {
        sessionStorage.removeItem(AuthService.PENDING_KEY);
      }
    } catch (error) {
      console.error('Unable to keep the pending verification email:', error);
    }
  }

  /**
   * Posts to /api/Auth/{path} and unwraps the envelope. Fails with an
   * AuthError carrying error[0] when the backend reports failure.
   */
  private postEnvelope(
    path: string,
    body: object,
  ): Observable<{ message: string; data: unknown }> {
    return this.http.post<unknown>(`${this.baseUrl}/api/Auth/${path}`, body).pipe(
      map((response) => {
        const envelope = asRecord(response);
        const errors = errorList(envelope?.['error'] ?? envelope?.['Error']);
        const succeeded = envelope?.['succeeded'] ?? envelope?.['Succeeded'];

        if (succeeded === false) {
          throw new AuthError(errors[0] ?? envelopeMessage(envelope), null, errors);
        }

        return {
          message: envelopeMessage(envelope),
          data: envelope?.['data'] ?? envelope?.['Data'] ?? null,
        };
      }),
      catchError((error: unknown) => throwError(() => this.toAuthError(error))),
    );
  }

  /** The JWT for the interceptor, or null when nobody is signed in. */
  getToken(): string | null {
    return this.user()?.token ?? null;
  }

  /**
   * True when a session is stored and its JWT has not expired.
   *
   * A session whose access token has run out is not thrown away here: the
   * guard asks canRenew() first, and only a session that cannot be renewed ends
   * with the person signing in again.
   */
  hasValidSession(): boolean {
    const session = this.user();
    return session !== null && !this.isExpired(session.token);
  }

  /** True when the access token has run out but a refresh token can renew it. */
  canRenew(): boolean {
    const session = this.user();
    return Boolean(session?.refreshToken) && this.isExpired(session?.token ?? '');
  }

  /**
   * Reads exp out of the JWT payload.
   *
   * A token that is not a JWT at all is left to the API to judge, because the
   * backend may issue opaque tokens. A JWT whose payload cannot be read is
   * treated as dead: the guard then sends the person to sign in instead of
   * opening a page that fails every request with 401.
   */
  private isExpired(token: string): boolean {
    const parts = token.split('.');

    if (parts.length !== 3) {
      return false;
    }

    const payload = parts[1];

    if (!payload) {
      return true;
    }

    try {
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
      const claims = JSON.parse(atob(padded)) as { exp?: unknown };
      const expiresAt = Number(claims.exp);

      return Number.isFinite(expiresAt) && expiresAt * 1000 <= Date.now();
    } catch {
      return true;
    }
  }

  /**
   * POST /api/Auth/refresh with the stored refresh token.
   *
   * Emits the new access token, or null when the backend refuses the refresh;
   * only a refusal means the person has to sign in again. The backend rotates
   * the refresh token, so the new pair is saved before the caller retries.
   */
  refreshSession(): Observable<string | null> {
    const session = this.user();

    if (!session?.refreshToken) {
      return of(null);
    }

    return this.http
      .post<unknown>(`${this.baseUrl}/api/Auth/refresh`, { refreshToken: session.refreshToken })
      .pipe(
        map((response) => {
          const envelope = asRecord(response);
          if (envelope?.['succeeded'] === false) {
            return null;
          }

          const data = asRecord(envelope?.['data'] ?? envelope?.['Data']);
          const token =
            pickString(data, 'accessToken', 'AccessToken') ?? pickString(data, 'token', 'Token');

          if (!token) {
            return null;
          }

          const rotated = pickString(data, 'refreshToken', 'RefreshToken');
          this.save({ ...session, token, ...(rotated ? { refreshToken: rotated } : {}) });
          return token;
        }),
        catchError(() => of(null)),
      );
  }

  /**
   * Ends the session: POST /api/Auth/logout revokes the refresh token, then the
   * session is forgotten here.
   *
   * The request is sent first, while the stored token is still there to carry
   * it, and the local session is cleared straight after so signing out never
   * waits on the network. A backend that refuses changes nothing on this
   * device: the person asked to sign out.
   */
  signOut(): void {
    const session = this.user();

    if (session?.refreshToken) {
      this.http
        .post<unknown>(`${this.baseUrl}/api/Auth/logout`, { refreshToken: session.refreshToken })
        .subscribe({ error: () => undefined });
    }

    this.logout();
  }

  /** Forgets the session in memory and in the browser. */
  logout(): void {
    this.user.set(null);
    parkUserData();

    try {
      AuthService.sessionStore()?.removeItem(AuthService.STORAGE_KEY);
      // A session an older build kept in localStorage would outlive the tab,
      // which is what this app no longer does. It is dropped here too.
      localStorage.removeItem(AuthService.STORAGE_KEY);
    } catch (error) {
      console.error('Unable to clear the saved session:', error);
    }
  }

  /**
   * Reads the session out of a login response.
   *
   * The API has only been read from the backend source, never called, so both
   * camelCase (what ASP.NET Core sends by default) and PascalCase (the C#
   * property names) are accepted here.
   */
  private readSession(response: unknown): AuthUser {
    const envelope = asRecord(response);
    const data = asRecord(envelope?.['data'] ?? envelope?.['Data']);
    const errors = errorList(envelope?.['error'] ?? envelope?.['Error']);
    const succeeded = envelope?.['succeeded'] ?? envelope?.['Succeeded'];

    if (succeeded === false) {
      throw new AuthError(errors[0] ?? envelopeMessage(envelope), null, errors);
    }

    const session: AuthUser = {
      token: pickString(data, 'token', 'Token'),
      refreshToken: pickString(data, 'refreshToken', 'RefreshToken') || undefined,
      userId: pickString(data, 'userId', 'UserId'),
      userName: pickString(data, 'userName', 'UserName'),
      email: pickString(data, 'email', 'Email'),
      role: pickString(data, 'role', 'Role'),
    };

    if (!session.token) {
      throw new AuthError(errors[0] ?? envelopeMessage(envelope), null, errors);
    }

    return session;
  }

  private save(session: AuthUser): void {
    // Before the session is published, so no page reads another account's data.
    adoptUserData(session.userId, false, session.email);
    this.user.set(session);

    try {
      AuthService.sessionStore()?.setItem(AuthService.STORAGE_KEY, JSON.stringify(session));
    } catch (error) {
      // The session still works for this tab; only the persistence failed.
      console.error('Unable to save the session:', error);
    }
  }

  private restore(): AuthUser | null {
    try {
      // Sessions saved by an older build lived in localStorage, across tabs and
      // restarts. They are not honoured: the visit starts at the login page.
      localStorage.removeItem(AuthService.STORAGE_KEY);

      const saved = AuthService.sessionStore()?.getItem(AuthService.STORAGE_KEY) ?? null;

      if (!saved) {
        return null;
      }

      const parsed = asRecord(JSON.parse(saved));
      const token = pickString(parsed, 'token');

      if (!token) {
        return null;
      }

      const refreshToken = pickString(parsed, 'refreshToken') || undefined;

      // An expired token is only the end of the session when there is nothing
      // to renew it with: with a refresh token the guard renews it first.
      if (this.isExpired(token) && !refreshToken) {
        AuthService.sessionStore()?.removeItem(AuthService.STORAGE_KEY);
        return null;
      }

      return {
        token,
        refreshToken,
        userId: pickString(parsed, 'userId'),
        userName: pickString(parsed, 'userName'),
        email: pickString(parsed, 'email'),
        role: pickString(parsed, 'role'),
      };
    } catch (error) {
      console.error('Unable to restore the saved session:', error);
      return null;
    }
  }

  /** Turns a transport or envelope failure into an AuthError. */
  private toAuthError(error: unknown): AuthError {
    if (error instanceof AuthError) {
      return error;
    }

    if (error instanceof HttpErrorResponse) {
      const envelope = asRecord(error.error);
      let errors = errorList(envelope?.['error'] ?? envelope?.['Error']);

      // Model-validation failures (e.g. a bad email on register) skip the
      // envelope and come back as ASP.NET ProblemDetails: { errors: { Field: [msg] } }.
      if (errors.length === 0) {
        errors = this.problemDetailsErrors(envelope?.['errors']);
      }

      return new AuthError(
        errors[0] ?? (envelopeMessage(envelope) || FALLBACK_ERROR_MESSAGE),
        error.status,
        errors,
      );
    }

    return new AuthError(FALLBACK_ERROR_MESSAGE);
  }

  /** Flattens ProblemDetails' per-field messages, dropping repeats. */
  private problemDetailsErrors(value: unknown): string[] {
    const record = asRecord(value);

    if (!record) {
      return [];
    }

    const messages = Object.values(record).flatMap((item) => errorList(item));

    return [...new Set(messages)];
  }
}
