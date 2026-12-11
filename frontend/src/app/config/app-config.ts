import { environment } from '../../environments/environment';

/**
 * The two addresses the app talks to, in one place each.
 *
 * API_BASE - the ASP.NET Core backend.
 * AI_BASE  - the Python FastAPI service that reads meal photos.
 *
 * To point the app somewhere else, change the value in
 * environments/environment.ts (development) or
 * environments/environment.production.ts (production). Nothing else in the
 * code knows these addresses.
 *
 * For a quick switch without a rebuild, a development build also reads a key
 * from this browser, set in the console and cleared the same way:
 *   localStorage.setItem('healthyLifeApiBase', 'http://localhost:5080')
 *   localStorage.setItem('healthyLifeAiBase', 'http://127.0.0.1:8000')
 *
 * A production build ignores those keys on purpose. Everything the app sends
 * goes to API_BASE, including the sign-in password and the Bearer token, so the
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

export const AI_BASE = normalize(savedBase('healthyLifeAiBase') ?? environment.aiBase);

/**
 * True when AI_BASE is a real http(s) URL.
 *
 * The production build ships the TODO_AI_SERVICE_URL placeholder until the AI
 * service is hosted, and a value like that is not a URL: the browser would
 * resolve it against the site's own origin and get a 404. Callers check this
 * instead of sending a request that cannot succeed.
 */
export const AI_BASE_CONFIGURED = /^https?:\/\//i.test(AI_BASE);

/**
 * The key the AI service expects in the X-API-Key header.
 *
 * It lives here, once, and is attached by aiKeyInterceptor to every request
 * that goes to AI_BASE, so a new AI call cannot forget it. It is readable in
 * the shipped bundle by anyone who looks, which is why the service also rate
 * limits; the key keeps casual calls out, it is not a secret.
 */
export const AI_API_KEY = environment.aiApiKey.trim();
