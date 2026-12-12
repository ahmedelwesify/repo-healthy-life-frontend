import { environment } from '../../environments/environment';

/**
 * The addresses the app talks to.
 *
 * API_BASE - the ASP.NET Core backend.
 * AI_BASE  - the same backend's AI proxy, mounted at /api/ai.
 *
 * The AI service itself is no longer called from the browser: the backend
 * holds its address and its key, takes the signed-in user from the JWT, and
 * forwards the call. That keeps the key off the client and puts one address in
 * front of the app.
 *
 * For a quick switch without a rebuild, a development build also reads the API
 * address from this browser, set in the console and cleared the same way:
 *   localStorage.setItem('healthyLifeApiBase', 'http://localhost:5080')
 *
 * A production build ignores that key on purpose. Everything the app sends goes
 * to API_BASE, including the sign-in password and the Bearer token, so the
 * deployed app must only ever talk to the address it was built with.
 */

/** Trims a base URL and drops its trailing slash, so paths join cleanly. */
function normalize(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

/**
 * A value saved in this browser, used instead of the built-in one.
 *
 * Development builds only: a deployed build always uses the address it was
 * compiled with, because that is where the sign-in password and the token go.
 */
function savedBase(key: string): string | null {
  if (environment.production) {
    return null;
  }

  try {
    const value = localStorage.getItem(key);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export const API_BASE = normalize(savedBase('healthyLifeApiBase') ?? environment.apiBase);

/** Where every AI call goes: the backend's proxy, never the AI service itself. */
export const AI_BASE = `${API_BASE}/api/ai`;

/**
 * True when API_BASE is a real http(s) URL.
 *
 * Callers check this instead of sending a request that cannot succeed.
 */
export const AI_BASE_CONFIGURED = /^https?:\/\//i.test(AI_BASE);

/**
 * The Google OAuth client ID the "Continue with Google" button uses.
 *
 * Not a secret: it names this app to Google and is in the page either way.
 * Empty means the button is not offered, so a build without it cannot promise
 * a sign-in that would fail.
 */
export const GOOGLE_CLIENT_ID = environment.googleClientId.trim();

/** True when a Google client ID was built in, so the button can be shown. */
export const GOOGLE_SIGN_IN_CONFIGURED = GOOGLE_CLIENT_ID.length > 0;
