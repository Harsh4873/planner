import type { Day, CalendarEvent } from '../data.ts';
import { addDays, chicagoDayBounds } from '../dates.ts';
import { listEvents, type GoogleEvent } from '../gcal.ts';
import { hasValidToken, resolveClientId, saveClientId, signIn, signOut, tokenGetter } from '../google.ts';
import { card, el, empty } from './common.ts';

function googleEvent(event: GoogleEvent): CalendarEvent | null {
  if (event.status === 'cancelled' || !event.summary) return null;
  const allDay = !!event.start.date;
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const start = event.start.dateTime ? formatter.format(new Date(event.start.dateTime)) : undefined;
  const end = event.end.dateTime ? formatter.format(new Date(event.end.dateTime)) : undefined;
  return { title: event.summary, start, end, allDay };
}

export async function calendarView(day: Day, onChange: () => void): Promise<HTMLElement> {
  const box = card('Events');
  const events = [...(day.calendar?.events ?? [])];
  if (hasValidToken()) {
    try {
      const google = await listEvents(tokenGetter(), 'primary', day.date,
        addDays(day.date, 1), chicagoDayBounds(day.date));
      for (const event of google) {
        const mapped = googleEvent(event);
        if (mapped) events.push(mapped);
      }
    } catch (error) {
      box.append(el('p', 'muted', error instanceof Error
        ? `Google Calendar: ${error.message}` : 'Google Calendar is unavailable.'));
    }
  } else {
    box.append(el('p', 'muted', 'Google Calendar not connected'));
  }

  const unique = new Map<string, CalendarEvent>();
  for (const event of events) unique.set(JSON.stringify([event.title, event.start ?? '']), event);
  const sorted = [...unique.values()].sort((a, b) =>
    Number(!!b.allDay) - Number(!!a.allDay) ||
    (a.start ?? '').localeCompare(b.start ?? '') || a.title.localeCompare(b.title));
  if (!sorted.length) box.append(empty());
  for (const event of sorted) {
    const row = el('div', 'event-row');
    row.append(el('time', 'muted', event.allDay
      ? 'All day' : [event.start, event.end].filter(Boolean).join('–') || '—'));
    row.append(el('span', '', event.title));
    box.append(row);
  }

  const details = el('details', 'connect-details');
  details.append(el('summary', '', hasValidToken()
    ? 'Google Calendar connected' : 'Connect Google Calendar'));
  const form = el('form', 'connection-form');
  const label = el('label', '', 'OAuth client ID');
  const input = el('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = resolveClientId() ? 'Using saved client ID' : 'Paste OAuth client ID';
  label.append(input);
  const connect = el('button', 'button', 'Connect');
  connect.type = 'submit';
  const disconnect = el('button', 'button secondary', 'Disconnect');
  disconnect.type = 'button';
  const status = el('p', 'muted small', 'Read-only access to your primary calendar.');
  status.setAttribute('role', 'status');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    connect.disabled = true;
    status.textContent = 'Connecting…';
    try {
      if (input.value.trim()) saveClientId(input.value);
      await signIn();
      onChange();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Google sign-in failed.';
      connect.disabled = false;
    }
  });
  disconnect.addEventListener('click', () => {
    signOut();
    onChange();
  });
  form.append(label, connect, disconnect);
  details.append(form, status);
  box.append(details);
  return box;
}
