/**
 * Production environment. Angular swaps this file in for environment.ts when
 * the production configuration is built (fileReplacements in angular.json).
 *
 * apiBase - the deployed ASP.NET Core backend on Azure. Keep it without a
 *   trailing slash; the backend's CORS allowlist must include this app's origin.
 *
 * aiBase - TODO: set this to the public URL of the FastAPI AI service once the
 *   AI teammate deploys it. Until then the AI calls cannot work in production.
 *   When it is deployed, its CORS_ORIGINS must include this frontend's domain,
 *   otherwise the browser blocks the request.
 */
// Read through src/app/config/app-config.ts, which is the only place that
// knows about these two addresses.
export const environment = {
  production: true,
  apiBase: 'https://healthyplatform-api-mohamed-btawh9crdjbgh6cs.spaincentral-01.azurewebsites.net',
  aiBase: 'TODO_AI_SERVICE_URL',
};
