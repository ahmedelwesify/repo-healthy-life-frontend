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
};
