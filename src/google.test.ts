import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GoogleApiError, listCalendars, listEvents } from './gcal.ts';
import { resolveClientId, SCOPES } from './google.ts';

test('Google scopes allow calendar reads only', () => {
  assert.deepEqual(SCOPES.split(' '), [
    'https://www.googleapis.com/auth/calendar.events.readonly',
    'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  ]);
});

test('a pasted client ID is trimmed', () => {
  assert.equal(resolveClientId('  example.apps.googleusercontent.com  '), 'example.apps.googleusercontent.com');
});

test('calendar list reads every page with a bearer token', async (context) => {
  const urls: string[] = [];
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    assert.equal(init?.method, undefined);
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer test-token');
    return Response.json(url.includes('pageToken=next')
      ? { items: [{ id: 'second', summary: 'Second' }] }
      : { items: [{ id: 'first', summary: 'First' }], nextPageToken: 'next' });
  });
  const calendars = await listCalendars(async () => 'test-token');
  assert.deepEqual(calendars.map((calendar) => calendar.id), ['first', 'second']);
  assert.equal(urls.length, 2);
  assert.ok(urls[0].includes('/users/me/calendarList?'));
});

test('event list requests a local date range without a write method', async (context) => {
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, '/calendar/v3/calendars/work%40example.com/events');
    assert.equal(url.searchParams.get('singleEvents'), 'true');
    assert.equal(new Date(url.searchParams.get('timeMin')!).getHours(), 0);
    assert.equal(new Date(url.searchParams.get('timeMax')!).getDate(), 17);
    assert.equal(init?.method, undefined);
    return Response.json({ items: [{ id: 'one', start: { date: '2026-12-16' }, end: { date: '2026-12-17' } }] });
  });
  const events = await listEvents(async () => 'test-token', 'work@example.com', '2026-12-16', '2026-12-17');
  assert.equal(events[0].id, 'one');
});

test('Google API errors retain their status and message', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: 'Access denied' } }, { status: 403 }));
  await assert.rejects(listCalendars(async () => 'test-token'), (error: unknown) => {
    assert.ok(error instanceof GoogleApiError);
    assert.equal(error.status, 403);
    assert.equal(error.message, 'Access denied');
    return true;
  });
});
