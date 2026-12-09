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
 * For a quick switch without a rebuild, set one of these keys in the browser
 * console and reload:
 *   localStorage.setItem('healthyLifeApiBase', 'http://localhost:5080')
 *   localStorage.setItem('healthyLifeAiBase', 'http://127.0.0.1:8000')
 * and clear it again with localStorage.removeItem(...).
 */

/** Trims a base URL and drops its trailing slash, so paths join cleanly. */
function normalize(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

/** A value saved in this browser, used instead of the built-in one. */
function savedBase(key: string): string | null {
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
