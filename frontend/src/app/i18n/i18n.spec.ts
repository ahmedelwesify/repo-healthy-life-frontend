import { ar } from './ar';
import { en } from './en';

/**
 * The two copy files are hand-kept side by side, and a key added to one of them
 * and forgotten in the other shows an empty string in that language. Nothing
 * else in the build catches that, so this spec does.
 */
describe('translation files', () => {
  it('hold the same keys', () => {
    const english = Object.keys(en).sort();
    const arabic = Object.keys(ar).sort();

    expect(arabic.filter((key) => !(key in en))).toEqual([]);
    expect(english.filter((key) => !(key in ar))).toEqual([]);
    expect(arabic).toEqual(english);
  });

  it('never leave a string empty', () => {
    const blankEnglish = Object.entries(en).filter(([, value]) => !String(value).trim()).map(([key]) => key);
    const blankArabic = Object.entries(ar).filter(([, value]) => !String(value).trim()).map(([key]) => key);

    expect(blankEnglish).toEqual([]);
    expect(blankArabic).toEqual([]);
  });
});
