/**
 * Development environment.
 *
 * apiBase - the ASP.NET Core backend, deployed by the backend teammate on
 *   Azure. Keep it without a trailing slash. The backend's CORS allowlist must
 *   include this frontend's origin, or the browser blocks every request.
 *   The AI calls go to <apiBase>/api/ai, which the backend forwards.
 *
 * googleClientId - the Google OAuth client ID for the "Continue with Google"
 *   button. Public by design: it is in the page either way. The client's
 *   Authorized JavaScript origin must be this app's origin. Empty hides the
 *   button instead of offering a sign-in that cannot work.
 */
// The app reads this through src/app/config/app-config.ts, which is the only
// place that knows about it. Changing a value here is enough; no other file has
// to change.
export const environment = {
  production: false,
  apiBase: 'https://healthyplatform-api-mohamed-btawh9crdjbgh6cs.spaincentral-01.azurewebsites.net',
  googleClientId: '377684563005-lakcrfoc64ao69m0f9leodq9dg4v4vrn.apps.googleusercontent.com',
};
