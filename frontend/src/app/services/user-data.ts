/**
 * Browser-stored data that belongs to one account.
 *
 * The app keeps some data in localStorage under fixed key names (profile cache,
 * nutrition log, cardio history, workout sessions and so on). Those names do not
 * carry the user, so a second account on the same browser used to read the first
 * account's data. `adoptUserData` fixes that at the one place every sign-in goes
 * through: the keys in use always belong to the account that is signed in. The
 * previous account's copy is parked under its own user id and put back when that
 * account signs in again, so nothing is lost and nothing leaks.
 */
export const USER_DATA_KEYS: readonly string[] = [
  'healthyLifeProfile',
  'healthyLifeGoals',
  'healthyLifeRegistration',
  'healthyLifeProfileLocalOverrides',
  'healthyLifeCardioActivities',
  'healthy-life-nutrition-log-v1',
  'healthy-life-nutrition-plan-v1',
  'healthy-life-nutrition-local-weight-targets-v1',
  'healthy-life-weight-history-v1',
  'healthy-life-vitals-v1',
  'healthy-life-workout-session-v1',
  'healthy-life-workout-session-history-v1',
  'healthy-life-workout-bro-split-v1',
  'healthy-life-workout-arnold-split-v1',
  'healthy-life-workout-push-pull-legs-v1',
  'healthy-life-workout-upper-lower-v1',
  'healthy-life-workout-anterior-posterior-v1',
  'healthy-life-sleep-records',
];

const OWNER_KEY = 'healthyLifeDataOwner';
const STASH_PREFIX = 'healthyLifeStash:';
const UNCLAIMED = 'unclaimed';

/**
 * Makes the user-data keys belong to `userId`.
 *
 * `claimExisting` is true when a session was already open (data that is there
 * was written by that user, before ownership was recorded). A fresh sign-in
 * with no recorded owner cannot tell whose data it is, so it is parked as
 * unclaimed and the new account starts clean.
 */
export function adoptUserData(userId: string, claimExisting: boolean, email = ''): void {
  if (!userId) {
    return;
  }

  try {
    const owner = localStorage.getItem(OWNER_KEY);

    if (owner === userId) {
      return;
    }

    if (!owner && claimExisting) {
      localStorage.setItem(OWNER_KEY, userId);
      return;
    }

    // A registration form saved a moment ago for this very email is this
    // account's own data (sign-up, verify, then sign-in), so it stays.
    let ownRegistration: string | null = null;
    try {
      const raw = localStorage.getItem('healthyLifeRegistration');
      const saved = raw ? (JSON.parse(raw) as { email?: unknown }) : null;
      if (
        email &&
        saved &&
        typeof saved.email === 'string' &&
        saved.email.trim().toLowerCase() === email.trim().toLowerCase()
      ) {
        ownRegistration = raw;
      }
    } catch {
      ownRegistration = null;
    }

    const parked: Record<string, string> = {};
    for (const key of USER_DATA_KEYS) {
      const value = localStorage.getItem(key);
      if (value !== null && !(key === 'healthyLifeRegistration' && ownRegistration !== null)) {
        parked[key] = value;
      }
      if (!(key === 'healthyLifeRegistration' && ownRegistration !== null)) {
        localStorage.removeItem(key);
      }
    }

    if (Object.keys(parked).length > 0) {
      localStorage.setItem(STASH_PREFIX + (owner || UNCLAIMED), JSON.stringify(parked));
    }

    const mine = localStorage.getItem(STASH_PREFIX + userId);
    if (mine) {
      const restored = JSON.parse(mine) as Record<string, string>;
      for (const key of USER_DATA_KEYS) {
        if (typeof restored[key] === 'string') {
          localStorage.setItem(key, restored[key]);
        }
      }
      localStorage.removeItem(STASH_PREFIX + userId);
    }

    localStorage.setItem(OWNER_KEY, userId);
  } catch {
    // Storage blocked or full: the pages already cope with missing data.
  }
}

/**
 * Signing out: the account's data goes back into its own parked copy, so the
 * keys in use are empty until somebody signs in. Signing in again as the same
 * account restores it.
 */
export function parkUserData(): void {
  try {
    const owner = localStorage.getItem(OWNER_KEY) || UNCLAIMED;
    const parked: Record<string, string> = {};

    for (const key of USER_DATA_KEYS) {
      const value = localStorage.getItem(key);
      if (value !== null) {
        parked[key] = value;
      }
      localStorage.removeItem(key);
    }

    if (Object.keys(parked).length > 0) {
      localStorage.setItem(STASH_PREFIX + owner, JSON.stringify(parked));
    }

    localStorage.removeItem(OWNER_KEY);
  } catch {
    // Storage blocked or full: nothing more can be done here.
  }
}
