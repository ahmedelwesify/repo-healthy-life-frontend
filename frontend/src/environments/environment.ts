/**
 * Development environment.
 *
 * apiBase - the ASP.NET Core backend, deployed by the backend teammate on
 *   Azure. Keep it without a trailing slash. The backend's CORS allowlist must
 *   include this frontend's origin, or the browser blocks every request.
 *   The AI calls go to <apiBase>/api/ai, which the backend forwards.
 */
// The app reads this through src/app/config/app-config.ts, which is the only
// place that knows about it. Changing a value here is enough; no other file has
// to change.
export const environment = {
  production: false,
  apiBase: 'https://healthyplatform-api-mohamed-btawh9crdjbgh6cs.spaincentral-01.azurewebsites.net',
};
