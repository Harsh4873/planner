// Read-only Google Calendar API client.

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

const API = 'https://www.googleapis.com/calendar/v3';

export class GoogleApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type TokenGetter = () => Promise<string>;

async function get<T>(token: TokenGetter, url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${await token()}` },
  });
  if (!res.ok) {
    let message = `Google answered ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error?.message) message = body.error.message;
    } catch {
      // Keep the status message when Google sends no JSON.
    }
    throw new GoogleApiError(res.status, message);
  }
  return res.json() as Promise<T>;
}

export async function listCalendars(token: TokenGetter): Promise<GoogleCalendar[]> {
  const calendars: GoogleCalendar[] = [];
  let page: string | undefined;
  do {
    const query = new URLSearchParams({ minAccessRole: 'reader', maxResults: '250' });
    if (page) query.set('pageToken', page);
    const result = await get<{ items?: GoogleCalendar[]; nextPageToken?: string }>(
      token,
      `${API}/users/me/calendarList?${query}`,
    );
    calendars.push(...(result.items ?? []));
    page = result.nextPageToken;
  } while (page);
  return calendars;
}

/** Fetch events in the browser's local date range. The end date is exclusive. */
export async function listEvents(token: TokenGetter, calendarId: string, from: string, toExclusive: string, bounds?: [string, string]): Promise<GoogleEvent[]> {
  const events: GoogleEvent[] = [];
  let page: string | undefined;
  do {
    const query = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
      timeMin: bounds?.[0] ?? new Date(`${from}T00:00:00`).toISOString(),
      timeMax: bounds?.[1] ?? new Date(`${toExclusive}T00:00:00`).toISOString(),
    });
    if (page) query.set('pageToken', page);
    const result = await get<{ items?: GoogleEvent[]; nextPageToken?: string }>(
      token,
      `${API}/calendars/${encodeURIComponent(calendarId)}/events?${query}`,
    );
    events.push(...(result.items ?? []));
    page = result.nextPageToken;
  } while (page);
  return events;
}
