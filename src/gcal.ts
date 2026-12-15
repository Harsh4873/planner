// Google Calendar: converting between Google's event JSON and what the week
// grid shows, plus the small REST client. The mapping functions are pure.

import type { DayKey } from './types.ts';
import { addDays, dayKey, nowHHMM, parseDay, toMinutes } from './dates.ts';

export interface GoogleEvent {
  id: string;
  summary?: string;
  status?: string;
  htmlLink?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  recurringEventId?: string;
  colorId?: string;
}

export interface GoogleCalendar {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
  accessRole?: string;
}

/** An event as the grid draws it, from either Google or the local store. */
export interface ShownEvent {
  key: string;
  source: 'local' | 'google';
  id: string;
  calendarId: string | null;
  title: string;
  date: DayKey;
  start: string | null; // null for all-day
  end: string | null;
  allDay: boolean;
  color: string;
  recurring: boolean;
  link: string | null;
}

export function fromGoogle(e: GoogleEvent, calendarId: string, color: string): ShownEvent[] {
  if (e.status === 'cancelled') return [];
  const title = e.summary?.trim() || '(No title)';
  const base = {
    source: 'google' as const,
    id: e.id,
    calendarId,
    title,
    color,
    recurring: Boolean(e.recurringEventId),
    link: e.htmlLink ?? null,
  };
  if (e.start.date && e.end.date) {
    // All-day: Google's end date is exclusive.
    const out: ShownEvent[] = [];
    let k = e.start.date;
    let guard = 0;
    while (k < e.end.date && guard < 62) {
      out.push({ ...base, key: `g:${calendarId}:${e.id}:${k}`, date: k, start: null, end: null, allDay: true });
      k = addDays(k, 1);
      guard += 1;
    }
    return out;
  }
  if (!e.start.dateTime || !e.end.dateTime) return [];
  const s = new Date(e.start.dateTime);
  const en = new Date(e.end.dateTime);
  const sk = dayKey(s);
  const ek = dayKey(en);
  if (sk === ek || (nowHHMM(en) === '00:00' && ek === addDays(sk, 1))) {
    return [{ ...base, key: `g:${calendarId}:${e.id}:${sk}`, date: sk, start: nowHHMM(s), end: sk === ek ? nowHHMM(en) : '23:59', allDay: false }];
  }
  // Spans days: split at midnight.
  const out: ShownEvent[] = [];
  let k = sk;
  let guard = 0;
  while (k <= ek && guard < 31) {
    const start = k === sk ? nowHHMM(s) : '00:00';
    const end = k === ek ? nowHHMM(en) : '23:59';
    if (toMinutes(end) > toMinutes(start)) out.push({ ...base, key: `g:${calendarId}:${e.id}:${k}`, date: k, start, end, allDay: false });
    k = addDays(k, 1);
    guard += 1;
  }
  return out;
}

/** Local wall-clock time to an RFC 3339 string with this browser's offset. */
export function toRfc3339(date: DayKey, hhmm: string): string {
  const d = parseDay(date);
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date}T${pad(h)}:${pad(m)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const RRULE_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export interface EventDraft {
  title: string;
  date: DayKey;
  start: string;
  end: string;
  repeat: number[] | null;
}

export function toGoogleBody(d: EventDraft, timeZone: string): Record<string, unknown> {
  const endDate = toMinutes(d.end) <= toMinutes(d.start) ? addDays(d.date, 1) : d.date;
  const body: Record<string, unknown> = {
    summary: d.title,
    start: { dateTime: toRfc3339(d.date, d.start), timeZone },
    end: { dateTime: toRfc3339(endDate, d.end), timeZone },
  };
  if (d.repeat && d.repeat.length) {
    body.recurrence = [`RRULE:FREQ=WEEKLY;BYDAY=${d.repeat.map((w) => RRULE_DAYS[w]).join(',')}`];
  }
  return body;
}

// ---- REST client --------------------------------------------------------

const API = 'https://www.googleapis.com/calendar/v3';

export class GoogleApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type TokenGetter = () => Promise<string>;

async function call<T>(token: TokenGetter, url: string, init: RequestInit = {}): Promise<T> {
  const t = await token();
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let msg = `Google answered ${res.status}`;
    try {
      const j = await res.json();
      if (j?.error?.message) msg = j.error.message;
    } catch {
      /* keep the status message */
    }
    throw new GoogleApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export async function listCalendars(token: TokenGetter): Promise<GoogleCalendar[]> {
  const out: GoogleCalendar[] = [];
  let page: string | undefined;
  do {
    const q = new URLSearchParams({ minAccessRole: 'reader', maxResults: '250' });
    if (page) q.set('pageToken', page);
    const r = await call<{ items?: GoogleCalendar[]; nextPageToken?: string }>(token, `${API}/users/me/calendarList?${q}`);
    out.push(...(r.items ?? []));
    page = r.nextPageToken;
  } while (page);
  return out;
}

export async function listEvents(token: TokenGetter, calendarId: string, from: DayKey, toExclusive: DayKey): Promise<GoogleEvent[]> {
  const out: GoogleEvent[] = [];
  let page: string | undefined;
  do {
    const q = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
      timeMin: toRfc3339(from, '00:00'),
      timeMax: toRfc3339(toExclusive, '00:00'),
    });
    if (page) q.set('pageToken', page);
    const r = await call<{ items?: GoogleEvent[]; nextPageToken?: string }>(
      token,
      `${API}/calendars/${encodeURIComponent(calendarId)}/events?${q}`,
    );
    out.push(...(r.items ?? []));
    page = r.nextPageToken;
  } while (page);
  return out;
}

export function insertEvent(token: TokenGetter, calendarId: string, body: Record<string, unknown>): Promise<GoogleEvent> {
  return call<GoogleEvent>(token, `${API}/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function patchEvent(token: TokenGetter, calendarId: string, eventId: string, body: Record<string, unknown>): Promise<GoogleEvent> {
  return call<GoogleEvent>(token, `${API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function deleteEvent(token: TokenGetter, calendarId: string, eventId: string): Promise<void> {
  return call<void>(token, `${API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
  });
}
