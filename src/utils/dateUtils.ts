/**
 * Shared calendar-date and duration utilities using one canonical reporting timezone strategy.
 * Default strategy: uses the user's explicit IANA timezone if provided, otherwise falls back
 * consistently to the browser/runtime local calendar timezone (never raw UTC midnight slices).
 */

export function getDefaultTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === 'string') return tz;
  } catch {
    // Fallback below
  }
  return 'UTC';
}

/**
 * Formats a Date, ISO string, or epoch ms into a canonical YYYY-MM-DD local calendar key.
 */
export function formatLocalDateKey(
  input: Date | string | number = new Date(),
  timeZone?: string
): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }

  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return formatLocalDateKey(new Date(), timeZone);
  }

  if (timeZone) {
    try {
      // en-CA formats reliably as YYYY-MM-DD
      const formatted = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date);
      if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
        return formatted;
      }
    } catch {
      // Fall back to local calendar components if timezone string is invalid
    }
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD key at local noon (12:00:00) to stay immune to DST 23h/25h transitions.
 */
export function parseLocalDateKey(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) {
    const fallback = new Date(dateKey);
    return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day, 12, 0, 0, 0);
}

/**
 * Adds a signed integer number of calendar days to a YYYY-MM-DD key safely across DST & month boundaries.
 */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return formatLocalDateKey(new Date());
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Exact signed calendar day difference (laterKey - earlierKey).
 * Returns positive if laterKey is after earlierKey, 0 if equal.
 */
export function diffCalendarDays(earlierKey: string, laterKey: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(earlierKey.trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(laterKey.trim());
  if (!m1 || !m2) return 0;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((t2 - t1) / 86400000);
}

/**
 * Returns inclusive ordered array of YYYY-MM-DD keys from startKey through endKey.
 */
export function getDateRangeKeys(startKey: string, endKey: string): string[] {
  const diff = diffCalendarDays(startKey, endKey);
  if (diff < 0) return [];
  const maxSpan = Math.min(diff, 400); // guard against absurd ranges
  const keys: string[] = [];
  for (let i = 0; i <= maxSpan; i++) {
    keys.push(addDaysToDateKey(startKey, i));
  }
  return keys;
}

export function isValidDateKey(value: string | undefined | null): value is string {
  if (!value || typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return false;
  const [y, m, d] = value.trim().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Formats seconds as MM:SS or HH:MM:SS for countdown / stopwatch readouts.
 */
export function formatTimerClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Formats focused duration in human-readable form (e.g. "2h 15m", "45m", "30s", "0m").
 */
export function formatFocusedDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  if (clamped === 0) return '0m';
  if (clamped < 60) return `${clamped}s`;
  const totalMinutes = Math.round(clamped / 60);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}
