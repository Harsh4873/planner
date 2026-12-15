import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromGoogle, toGoogleBody, toRfc3339 } from './gcal.ts';
import { decideSync } from './sync.ts';

test('timed Google events map to local day and clock', () => {
  const start = new Date(2026, 11, 15, 16, 0);
  const end = new Date(2026, 11, 15, 17, 30);
  const out = fromGoogle(
    { id: 'abc', summary: 'Dentist', start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } },
    'primary',
    '#fff',
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].date, '2026-12-15');
  assert.equal(out[0].start, '16:00');
  assert.equal(out[0].end, '17:30');
  assert.equal(out[0].allDay, false);
});

test('all-day events use an exclusive end date', () => {
  const out = fromGoogle({ id: 'x', summary: 'Trip', start: { date: '2026-12-18' }, end: { date: '2026-12-20' } }, 'cal', '#000');
  assert.deepEqual(out.map((e) => e.date), ['2026-12-18', '2026-12-19']);
  assert.ok(out.every((e) => e.allDay));
});

test('events past midnight are split per day', () => {
  const start = new Date(2026, 11, 18, 22, 0);
  const end = new Date(2026, 11, 19, 2, 0);
  const out = fromGoogle({ id: 'n', start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }, 'c', '#0f0');
  assert.deepEqual(out.map((e) => [e.date, e.start, e.end]), [['2026-12-18', '22:00', '23:59'], ['2026-12-19', '00:00', '02:00']]);
  assert.equal(out[0].title, '(No title)');
});

test('cancelled events are dropped', () => {
  assert.equal(fromGoogle({ id: 'c', status: 'cancelled', start: {}, end: {} }, 'c', '#000').length, 0);
});

test('outgoing body carries offset times and weekly rule', () => {
  const body = toGoogleBody({ title: 'Pilates', date: '2026-12-14', start: '08:00', end: '09:00', repeat: [1, 4] }, 'Europe/London');
  assert.equal(body.summary, 'Pilates');
  const st = (body.start as { dateTime: string }).dateTime;
  assert.match(st, /^2026-12-14T08:00:00[+-]\d{2}:\d{2}$/);
  assert.deepEqual(body.recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=MO,TH']);
  assert.equal(new Date(toRfc3339('2026-12-14', '08:00')).getHours(), 8);
});

test('an end before the start rolls to the next day', () => {
  const body = toGoogleBody({ title: 'Late', date: '2026-12-14', start: '23:00', end: '00:30', repeat: null }, 'UTC');
  assert.match((body.end as { dateTime: string }).dateTime, /^2026-12-15T00:30/);
});

test('sync direction', () => {
  assert.equal(decideSync({ updatedAt: 5 }, null, null), 'push');
  assert.equal(decideSync({ updatedAt: 5 }, { updatedAt: 5 }, 5), 'none');
  assert.equal(decideSync({ updatedAt: 5 }, { updatedAt: 9 }, 5), 'pull');
  assert.equal(decideSync({ updatedAt: 9 }, { updatedAt: 5 }, 5), 'push');
  assert.equal(decideSync({ updatedAt: 9 }, { updatedAt: 12 }, 5), 'pull', 'both changed: newer wins');
  assert.equal(decideSync({ updatedAt: 14 }, { updatedAt: 12 }, 5), 'push');
});
