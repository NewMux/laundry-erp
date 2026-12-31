/**
 * Business dates are plain "YYYY-MM-DD" strings in the shop's own time: UTC+3 in Bahrain, Saudi
 * Arabia, Kuwait and Qatar, UTC+4 in the UAE and Oman (none has daylight saving). Which shop is
 * being served is known to the surroundings, not to every function here: the API reads it from the
 * request (lib/request-context.ts), the staff app from the signed-in shop. Without one it is UTC+3.
 */
export const DEFAULT_UTC_OFFSET = 3;
let currentOffset: () => number = () => DEFAULT_UTC_OFFSET;

/** Say where the shop's UTC offset (in hours) comes from. */
export function setUtcOffset(source: () => number): void {
  currentOffset = source;
}

/** The shop's offset as ISO dates write it: "+03:00". */
export const tzOffset = (hours = currentOffset()) => `+${String(hours).padStart(2, '0')}:00`;
const local = (d: Date, hours = currentOffset()) => new Date(d.getTime() + hours * 3600_000).toISOString();

/** "YYYY-MM-DD" for the given instant in the shop's time (or at `hours` ahead of UTC). */
export function bhDate(d: Date = new Date(), hours?: number): string {
  return local(d, hours).slice(0, 10);
}

/** "YYYY-MM" for the given instant in the shop's time. */
export function bhMonth(d: Date = new Date()): string {
  return bhDate(d).slice(0, 7);
}

/** "HH:mm" for the given instant in the shop's time. */
export function bhTime(d: Date): string {
  return local(d).slice(11, 16);
}

/** Start of a business day as a UTC instant. */
export function startOfDay(date: string): Date {
  return new Date(`${date}T00:00:00.000${tzOffset()}`);
}

/** Exclusive end of a business day (start of next day). */
export function endOfDay(date: string): Date {
  return startOfDay(addDays(date, 1));
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

export function monthRange(month: string): { from: string; to: string } {
  const from = `${month}-01`;
  const to = addDays(`${addMonths(month, 1)}-01`, -1);
  return { from, to };
}

export function daysInMonth(month: string): number {
  return Number(monthRange(month).to.slice(8, 10));
}

/** Day of week (0 = Sunday) of a business date. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Combine a business date and "HH:mm" (shop time) into an instant. */
export function atTime(date: string, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00.000${tzOffset()}`);
}

export function isValidDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface DayHours {
  open: string; // "08:00"
  close: string; // "22:00"
  closed: boolean;
}
export type WorkingHours = Record<Weekday, DayHours>;

export const DEFAULT_WORKING_HOURS: WorkingHours = {
  sun: { open: '08:00', close: '22:00', closed: false },
  mon: { open: '08:00', close: '22:00', closed: false },
  tue: { open: '08:00', close: '22:00', closed: false },
  wed: { open: '08:00', close: '22:00', closed: false },
  thu: { open: '08:00', close: '22:00', closed: false },
  fri: { open: '16:00', close: '22:00', closed: false },
  sat: { open: '08:00', close: '22:00', closed: false },
};

/**
 * Expected ready time: now + turnaround hours, pushed into working hours.
 * If the result falls after closing or on a closed day, it moves to the
 * next opening time.
 */
export function expectedReadyAt(now: Date, hours: number, wh: WorkingHours = DEFAULT_WORKING_HOURS): Date {
  let t = new Date(now.getTime() + hours * 3600_000);
  for (let i = 0; i < 8; i++) {
    const date = bhDate(t);
    const day = wh[WEEKDAYS[weekday(date)]];
    if (!day || day.closed) {
      t = atTime(addDays(date, 1), '00:00');
      const next = wh[WEEKDAYS[weekday(bhDate(t))]];
      if (next && !next.closed) t = atTime(bhDate(t), next.open);
      continue;
    }
    const open = atTime(date, day.open);
    const close = atTime(date, day.close);
    if (t < open) return open;
    if (t <= close) return t;
    const nextDate = addDays(date, 1);
    const next = wh[WEEKDAYS[weekday(nextDate)]];
    t = atTime(nextDate, next && !next.closed ? next.open : '00:00');
    if (next && !next.closed) return t;
  }
  return t;
}

/** "05/10/2026" (shop time) */
export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '';
  const s = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : bhDate(new Date(d));
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
}

/** "05/10/2026 14:32" (shop time) */
export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return '';
  const date = new Date(d);
  return `${fmtDate(date)} ${bhTime(date)}`;
}
