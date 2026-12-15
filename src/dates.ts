import type { DayKey } from './types.ts';

const pad = (n: number): string => String(n).padStart(2, '0');

export function dayKey(d: Date = new Date()): DayKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(key: DayKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: DayKey, n: number): DayKey {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

export function daysBetween(from: DayKey, to: DayKey): number {
  const a = parseDay(from);
  const b = parseDay(to);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** Monday of the week that holds `key`. */
export function weekStart(key: DayKey): DayKey {
  const d = parseDay(key);
  const offset = (d.getDay() + 6) % 7;
  return addDays(key, -offset);
}

export function weekDays(key: DayKey): DayKey[] {
  const start = weekStart(key);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function monthKey(key: DayKey): string {
  return key.slice(0, 7);
}

export function monthGrid(key: DayKey): DayKey[] {
  const first = `${key.slice(0, 7)}-01`;
  const start = weekStart(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function fromMinutes(total: number): string {
  const t = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

export function nowHHMM(d: Date = new Date()): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const WEEKDAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function weekdayShort(key: DayKey): string {
  return WEEKDAY_SHORT[parseDay(key).getDay()];
}

export function monthDay(key: DayKey): string {
  const d = parseDay(key);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function rangeLabel(days: DayKey[]): string {
  const a = parseDay(days[0]);
  const b = parseDay(days[days.length - 1]);
  if (a.getMonth() === b.getMonth()) return `${MONTHS[a.getMonth()]} ${a.getDate()} – ${b.getDate()}`;
  return `${MONTHS[a.getMonth()]} ${a.getDate()} – ${MONTHS[b.getMonth()]} ${b.getDate()}`;
}

export function monthLabel(key: DayKey): string {
  const d = parseDay(key);
  return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]} ${d.getFullYear()}`;
}

export function longDay(key: DayKey): string {
  const d = parseDay(key);
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return `${names[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** Minutes between two clock times, wrapping past midnight (bed 23:30, wake 07:00 = 450). */
export function spanMinutes(start: string, end: string): number {
  const diff = toMinutes(end) - toMinutes(start);
  return diff <= 0 ? diff + 1440 : diff;
}

export function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}:${pad(m)}`;
}

/** 12-hour label like "4 pm" or "4:30 pm". */
export function clockLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${pad(m)} ${suffix}` : `${h12} ${suffix}`;
}
