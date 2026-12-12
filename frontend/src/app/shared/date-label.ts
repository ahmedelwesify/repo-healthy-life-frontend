/**
 * A stored "yyyy-MM-dd" day as the reader writes dates.
 *
 * The pages used to print the raw ISO day, which reads as "2026-12-12" in
 * English and in Arabic alike. The day is already a local calendar day, so it is
 * built from its parts and never through UTC.
 */
export function dateLabel(value: string | null | undefined, language: 'en' | 'ar'): string {
  if (!value) {
    return '';
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) {
    return value;
  }

  const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));

  return day.toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
