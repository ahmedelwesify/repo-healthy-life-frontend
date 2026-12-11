/**
 * Production environment. Angular swaps this file in for environment.ts when
 * the production configuration is built (fileReplacements in angular.json).
 *
 * apiBase - the deployed ASP.NET Core backend on Azure. Keep it without a
 *   trailing slash; the backend's CORS allowlist must include this app's origin.
 *
 * aiBase - the FastAPI AI service, running as an Azure Container App in Germany
 *   West Central. Its HLAI_CORS_ORIGINS must keep this app's origin, otherwise
 *   the browser blocks every call. Health check: <aiBase>/health.
 */
// Read through src/app/config/app-config.ts, which is the only place that
// knows about these two addresses.
export const environment = {
  production: true,
  apiBase: 'https://healthyplatform-api-mohamed-btawh9crdjbgh6cs.spaincentral-01.azurewebsites.net',
  aiBase: 'https://health-life-ai.bravebush-006e74f2.germanywestcentral.azurecontainerapps.io',
  // Sent as X-API-Key on every call to the AI service. A browser bundle cannot
  // keep a key secret, so this is not treated as one: the service's rate limit
  // is the real protection. The service ignores the header while its own key
  // check is switched off, so shipping it early changes nothing.
  aiApiKey: '12e5ne3sr1u045ksDLl3et_Oq6R-d_og1EbM71Uy_Qc',
};
