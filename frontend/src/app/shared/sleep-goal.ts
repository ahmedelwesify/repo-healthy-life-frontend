/**
 * The sleep goal the person set on the Profile page.
 *
 * The Profile's Daily Sleep Goal is a local preference: GET /api/Profile does
 * not return it and PUT /api/Profile does not store it, so it lives in the two
 * cache keys the Profile page writes. Sleep and the Dashboard both read it
 * through this one function, so the page card, the dashboard card and the
 * progress ring can never be working from different goals.
 */

const PROFILE_KEY = 'healthyLifeProfile';
const GOALS_KEY = 'healthyLifeGoals';

/** True for a goal the Profile page would have accepted (1 to 24 hours). */
function usable(hours: unknown): number | null {
  const value = Number(hours);

  return Number.isFinite(value) && value >= 1 && value <= 24 ? value : null;
}

/**
 * The stored goal in hours, or null when the person has never set one.
 *
 * `healthyLifeGoals` is written last and wins; `healthyLifeProfile` carries the
 * same value for older browsers that only have the profile cache.
 */
export function storedSleepGoalHours(): number | null {
  try {
    const goalsRaw = localStorage.getItem(GOALS_KEY);
    if (goalsRaw) {
      const goals = JSON.parse(goalsRaw) as { sleepGoal?: unknown };
      const fromGoals = usable(goals?.sleepGoal);
      if (fromGoals !== null) return fromGoals;
    }

    const profileRaw = localStorage.getItem(PROFILE_KEY);
    if (profileRaw) {
      const profile = JSON.parse(profileRaw) as { sleepGoal?: unknown };
      return usable(profile?.sleepGoal);
    }
  } catch {
    // A broken cache entry is the same as no preference.
  }

  return null;
}
