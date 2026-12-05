/**
 * Development environment.
 *
 * apiBase - the ASP.NET Core backend.
 *   PLACEHOLDER: the backend team has not given us the real URL yet.
 *   Replace this value (here and in environment.production.ts) once we have
 *   the API link or the Swagger URL.
 *
 * aiBase - the Python FastAPI AI service (water + food prediction).
 *   It runs on the local machine during development: http://127.0.0.1:8000
 *   The service exposes /water/predict, /food/predict and /docs.
 */
export const environment = {
  production: false,
  apiBase: 'TODO_BACKEND_API_URL',
  aiBase: 'http://127.0.0.1:8000',
};
