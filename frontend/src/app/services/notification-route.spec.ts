import { describe, expect, it } from 'vitest';

import { notificationRoute } from './notification-route';

describe('notificationRoute', () => {
  it('translates the backend link that has no route of its own', () => {
    // The live API sends this for a WaterReminder; /water does not exist.
    expect(notificationRoute('/water', 'waterreminder')).toBe('/water-tracker');
  });

  it('keeps a link that already names a real page', () => {
    expect(notificationRoute('/water-tracker', 'waterreminder')).toBe('/water-tracker');
    expect(notificationRoute('/sleep', 'sleepreminder')).toBe('/sleep');
  });

  it('ignores case, a trailing slash and a query string', () => {
    expect(notificationRoute('/Water/', 'waterreminder')).toBe('/water-tracker');
    expect(notificationRoute('/water?tab=1', null)).toBe('/water-tracker');
    expect(notificationRoute('water', null)).toBe('/water-tracker');
  });

  it('falls back to the type when there is no usable link', () => {
    expect(notificationRoute(null, 'waterreminder')).toBe('/water-tracker');
    expect(notificationRoute(null, 'sleepreminder')).toBe('/sleep');
    expect(notificationRoute(null, 'workoutreminder')).toBe('/workouts');
    expect(notificationRoute(null, 'cardioreminder')).toBe('/cardio');
    expect(notificationRoute(null, 'nutritionreminder')).toBe('/nutrition');
    expect(notificationRoute(null, 'weightreminder')).toBe('/profile');
  });

  it('resolves nothing for a notification that belongs to no page', () => {
    expect(notificationRoute('/promo', 'promo')).toBeNull();
    expect(notificationRoute(null, null)).toBeNull();
    expect(notificationRoute('', '')).toBeNull();
    expect(notificationRoute('https://example.com/offer', 'promo')).toBeNull();
  });
});
