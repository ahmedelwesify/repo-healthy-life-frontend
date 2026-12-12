/**
 * The settings that decide whether a feature may run at all.
 *
 * They are stored with the rest of the Settings page (healthyLifeSettings), and
 * every feature reads them at the moment it is about to start, so turning a
 * switch off really stops the feature instead of only looking switched off.
 */
const STORAGE_KEY = 'healthyLifeSettings';

function read(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** False only when the reader turned voice logging off; the default is on. */
export function voiceLoggingEnabled(): boolean {
  return read()['voiceLogging'] !== false;
}
