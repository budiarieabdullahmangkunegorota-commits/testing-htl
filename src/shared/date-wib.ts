/**
 * Pure WIB (Asia/Jakarta, UTC+7) calendar date utilities.
 * All stay dates and peak season dates are represented as pure YYYY-MM-DD strings.
 */

const WIB_TIMEZONE = 'Asia/Jakarta';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidWibDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m - 1 &&
    utc.getUTCDate() === d
  );
}

export function todayWib(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function addDaysWib(dateStr: string, days: number): string {
  if (!isValidWibDate(dateStr)) {
    throw new Error(`Invalid WIB date string: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const yy = String(utc.getUTCFullYear()).padStart(4, '0');
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Returns day-of-week index in WIB: 0 = Sun, 1 = Mon, ..., 5 = Fri, 6 = Sat
 */
export function getDayOfWeekWib(dateStr: string): number {
  if (!isValidWibDate(dateStr)) {
    throw new Error(`Invalid WIB date string: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isWeekendWib(dateStr: string, weekendIncludesFriday: boolean): boolean {
  const dow = getDayOfWeekWib(dateStr);
  if (dow === 6) return true; // Saturday is always weekend
  if (weekendIncludesFriday && dow === 5) return true; // Optional Friday
  return false;
}

/**
 * Enumerates stay nights [checkInDate, checkOutDate) in pure YYYY-MM-DD WIB format.
 */
export function enumerateWibNights(checkInDate: string, checkOutDate: string): string[] {
  if (!isValidWibDate(checkInDate) || !isValidWibDate(checkOutDate)) {
    throw new Error('Check-in and check-out must be valid YYYY-MM-DD WIB dates.');
  }
  if (checkInDate >= checkOutDate) {
    throw new Error('Check-out date must be strictly after check-in date.');
  }
  const nights: string[] = [];
  let cursor = checkInDate;
  while (cursor < checkOutDate) {
    nights.push(cursor);
    cursor = addDaysWib(cursor, 1);
    if (nights.length > 366) {
      throw new Error('Stay range exceeds maximum 366 nights.');
    }
  }
  return nights;
}

export function formatWibDisplayDate(dateStr: string): string {
  if (!isValidWibDate(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(utc);
}

export function formatTimestampWib(isoOrDate: Date | string | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  return `${new Intl.DateTimeFormat('en-GB', {
    timeZone: WIB_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)} WIB`;
}
