/**
 * Production environment. Angular swaps this file in for environment.ts when
 * the production configuration is built (fileReplacements in angular.json).
 *
 * apiBase - the deployed ASP.NET Core backend on Azure. Keep it without a
 *   trailing slash; the backend's CORS allowlist must include this app's origin.
 *   The AI calls go to <apiBase>/api/ai, which the backend forwards.
 *
 * googleClientId - the Google OAuth client ID for the "Continue with Google"
 *   button, from the Google Cloud project that owns this app. Public by
 *   design. Its Authorized JavaScript origin is
 *   https://healthylifefe2026.z1.web.core.windows.net.
 */
// Read through src/app/config/app-config.ts, which is the only place that
// knows this address.
export const environment = {
  production: true,
  apiBase: 'https://healthyplatform-api-mohamed-btawh9crdjbgh6cs.spaincentral-01.azurewebsites.net',
  googleClientId: '377684563005-lakcrfoc64ao69m0f9leodq9dg4v4vrn.apps.googleusercontent.com',
};
