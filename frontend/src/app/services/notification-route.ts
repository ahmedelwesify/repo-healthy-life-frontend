/**
 * Where a notification takes the reader.
 *
 * The backend writes its own link values. A WaterReminder arrives with
 * link "/water", and the app has no such route: the page is "/water-tracker".
 * Following the link as it arrives dropped the reader on the not-found page,
 * so every link is resolved here first. A link or type that matches nothing
 * resolves to null, which means "mark it read and stay where you are" rather
 * than navigating somewhere that does not exist.
 */

/** Every page inside the signed-in layout, exactly as app.routes.ts names it. */
const APP_ROUTES: readonly string[] = [
  '/dashboard',
  '/analytics',
  '/medical',
  '/profile',
  '/nutrition',
  '/workouts',
  '/bro-split',
  '/arnold-split',
  '/anterior-posterior',
  '/push-pull-legs',
  '/upper-lower',
  '/cardio',
  '/water-tracker',
  '/sleep',
  '/settings',
];

/** Link values the backend uses for a page the app calls something else. */
const LINK_ALIASES: Readonly<Record<string, string>> = {
  '/': '/dashboard',
  '/home': '/dashboard',
  '/water': '/water-tracker',
  '/watertracker': '/water-tracker',
  '/waterlog': '/water-tracker',
  '/workout': '/workouts',
  '/training': '/workouts',
  '/gym': '/workouts',
  '/steps': '/cardio',
  '/meal': '/nutrition',
  '/meals': '/nutrition',
  '/diet': '/nutrition',
  '/weight': '/profile',
  '/reminders': '/settings',
};

/**
 * The type the backend puts on a notification, matched loosely so a new
 * reminder kind ("SleepReminder", "WorkoutReminder", …) still lands somewhere
 * that makes sense. Order matters: the first match wins.
 */
const TYPE_ROUTES: ReadonlyArray<{ pattern: RegExp; route: string }> = [
  { pattern: /water|hydrat/i, route: '/water-tracker' },
  { pattern: /sleep|bed/i, route: '/sleep' },
  { pattern: /workout|training|exercise|gym/i, route: '/workouts' },
  { pattern: /cardio|steps|walk|run/i, route: '/cardio' },
  { pattern: /nutri|meal|food|calorie|diet/i, route: '/nutrition' },
  { pattern: /weight|bmi/i, route: '/profile' },
];

/**
 * The in-app route for one notification, or null when nothing matches.
 *
 * The link is tried first, because it is the most specific thing the backend
 * sends: an exact app route is used as it is, a known alias is translated, and
 * anything else falls through to the type.
 */
export function notificationRoute(
  link: string | null | undefined,
  type: string | null | undefined,
): string | null {
  const path = normalizePath(link);

  if (path) {
    if (APP_ROUTES.includes(path)) {
      return path;
    }

    const alias = LINK_ALIASES[path];
    if (alias) {
      return alias;
    }
  }

  const kind = String(type ?? '').toLowerCase();
  if (kind) {
    for (const entry of TYPE_ROUTES) {
      if (entry.pattern.test(kind)) {
        return entry.route;
      }
    }
  }

  return null;
}

/** "/Water/?tab=1" becomes "/water", so a query or a trailing slash cannot miss. */
function normalizePath(link: string | null | undefined): string {
  const raw = String(link ?? '').trim();
  if (!raw) {
    return '';
  }

  const path = raw.split('?')[0].split('#')[0].trim();
  if (!path) {
    return '';
  }

  const withSlash = path.startsWith('/') ? path : `/${path}`;
  const trimmed = withSlash.replace(/\/+$/, '').toLowerCase();

  return trimmed || '/';
}
