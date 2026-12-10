import { adoptUserData } from './user-data';

describe('adoptUserData', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('keeps data for the account that already owns it', () => {
    localStorage.setItem('healthyLifeCardioActivities', '[1]');
    adoptUserData('a', true);
    adoptUserData('a', false);
    expect(localStorage.getItem('healthyLifeCardioActivities')).toBe('[1]');
  });

  it('does not show one account the data of another, and gives it back on return', () => {
    localStorage.setItem('healthyLifeProfile', '{"x":1}');
    adoptUserData('a', true);

    adoptUserData('b', false);
    expect(localStorage.getItem('healthyLifeProfile')).toBeNull();
    localStorage.setItem('healthyLifeProfile', '{"x":2}');

    adoptUserData('a', false);
    expect(localStorage.getItem('healthyLifeProfile')).toBe('{"x":1}');
    adoptUserData('b', false);
    expect(localStorage.getItem('healthyLifeProfile')).toBe('{"x":2}');
  });

  it('keeps a sign-up form saved for the same email', () => {
    localStorage.setItem('healthyLifeProfile', '{"x":1}');
    adoptUserData('a', true);
    localStorage.setItem('healthyLifeRegistration', '{"email":"B@example.com"}');
    adoptUserData('b', false, 'b@example.com');
    expect(localStorage.getItem('healthyLifeRegistration')).toBe('{"email":"B@example.com"}');
    expect(localStorage.getItem('healthyLifeProfile')).toBeNull();
  });
});
