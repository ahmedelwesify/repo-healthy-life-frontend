/**
 * Development environment.
 *
 * apiBase - the ASP.NET Core backend, deployed by the backend teammate on
 *   Azure. Keep it without a trailing slash. The backend's CORS allowlist must
 *   include this frontend's origin, or the browser blocks every request.
 *
 * aiBase - the Python FastAPI AI service (water + food prediction).
 *   It runs on the local machine during development: http://127.0.0.1:8000
 *   The service exposes /water/predict, /food/predict and /docs.
 */
// The app reads these two values through src/app/config/app-config.ts, which is
// the only place that knows about them. Changing a value here is enough; no
// other file has to change.
export const environment = {
  production: false,
  apiBase: 'https://healthyplatform-api-mohamed-btawh9crdjbgh6cs.spaincentral-01.azurewebsites.net',
  aiBase: 'http://127.0.0.1:8000',
  // Sent as X-API-Key on every call to the AI service. A browser bundle cannot
  // keep a key secret, so this is not treated as one: the service's rate limit
  // is the real protection. The service ignores the header while its own key
  // check is switched off, so it is safe to ship before it is turned on.
  aiApiKey: '12e5ne3sr1u045ksDLl3et_Oq6R-d_og1EbM71Uy_Qc',
};
