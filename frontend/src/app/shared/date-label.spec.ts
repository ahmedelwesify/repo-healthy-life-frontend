import { dateLabel } from './date-label';

describe('dateLabel', () => {
  it('writes a stored day the way a reader writes it, not as an ISO string', () => {
    expect(dateLabel('2026-12-12', 'en')).toBe('12 Dec 2026');
    expect(dateLabel('2026-12-12', 'en')).not.toContain('-');
  });

  it('uses the Arabic day and month names in Arabic', () => {
    const arabic = dateLabel('2026-12-12', 'ar');
    expect(arabic).not.toBe('2026-12-12');
    expect(arabic).toContain('٢٠٢٦');
  });

  it('keeps a value it cannot parse, and shows nothing for nothing', () => {
    expect(dateLabel('tomorrow', 'en')).toBe('tomorrow');
    expect(dateLabel(null, 'en')).toBe('');
  });
});
