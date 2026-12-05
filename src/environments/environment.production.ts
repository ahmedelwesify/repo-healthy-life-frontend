/**
 * Production environment. Angular swaps this file in for environment.ts when
 * the production configuration is built (fileReplacements in angular.json).
 *
 * apiBase - the deployed ASP.NET Core backend. PLACEHOLDER: still unknown.
 *
 * aiBase - TODO: set this to the public URL of the FastAPI AI service once the
 *   AI teammate deploys it. Until then the AI calls cannot work in production.
 *   When it is deployed, its CORS_ORIGINS must include this frontend's domain,
 *   otherwise the browser blocks the request.
 */
export const environment = {
  production: true,
  apiBase: 'TODO_BACKEND_API_URL',
  aiBase: 'TODO_AI_SERVICE_URL',
};
