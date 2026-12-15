import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestMatch, parseInput } from './parse.ts';

// Monday, December 14, 2026.
const TODAY = '2026-12-14';

const add = (text: string) => {
  const p = parseInput(text, TODAY);
  assert.equal(p.kind, 'add', `expected add for "${text}"`);
  return p as Extract<typeof p, { kind: 'add' }>;
};

test('weekday and pm time', () => {
  const p = add('dentist Tue 4pm');
  assert.equal(p.title, 'Dentist');
  assert.equal(p.date, '2026-12-15');
  assert.equal(p.time, '16:00');
  assert.equal(p.repeat, null);
});

test('same weekday means today, "next" skips a week', () => {
  assert.equal(add('gym mon 7am').date, '2026-12-14');
  assert.equal(add('gym next mon 7am').date, '2026-12-21');
});

test('tomorrow with minutes and duration', () => {
  const p = add('call with Sam tomorrow at 4:30 pm for 45 min');
  assert.equal(p.title, 'Call with Sam');
  assert.equal(p.date, '2026-12-15');
  assert.equal(p.time, '16:30');
  assert.equal(p.durationMin, 45);
});

test('24 hour time with no day lands today', () => {
  const p = add('team call 11:30');
  assert.equal(p.date, TODAY);
  assert.equal(p.time, '11:30');
});

test('time range sets duration', () => {
  const p = add('pilates 8-9am thu');
  assert.equal(p.time, '08:00');
  assert.equal(p.durationMin, 60);
  assert.equal(p.date, '2026-12-17');
});

test('weekly repeats', () => {
  const p = add('pilates every mon and wed 8am');
  assert.equal(p.title, 'Pilates');
  assert.deepEqual(p.repeat, [1, 3]);
  assert.equal(p.time, '08:00');
  assert.deepEqual(add('standup every weekday 9:15am').repeat, [1, 2, 3, 4, 5]);
  assert.deepEqual(add('stretch daily').repeat, [0, 1, 2, 3, 4, 5, 6]);
});

test('no day or time is a quick task', () => {
  const p = add('add buy flowers');
  assert.equal(p.title, 'Buy flowers');
  assert.equal(p.date, null);
  assert.equal(p.time, null);
});

test('day with no time', () => {
  const p = add('call mom tomorrow');
  assert.equal(p.title, 'Call mom');
  assert.equal(p.date, '2026-12-15');
  assert.equal(p.time, null);
});

test('month dates roll into next year when passed', () => {
  assert.equal(add('rent due dec 20').date, '2026-12-20');
  assert.equal(add('dentist jan 5 2pm').date, '2027-01-05');
  assert.equal(add('trip 3/10').date, '2027-03-10');
});

test('tonight and noon', () => {
  assert.equal(add('wind down tonight').time, '20:00');
  assert.equal(add('lunch with Ana noon').time, '12:00');
});

test('move and done commands', () => {
  assert.deepEqual(parseInput('move gym to 6 pm', TODAY), { kind: 'move', target: 'gym', date: null, time: '18:00' });
  assert.deepEqual(parseInput('move dentist to fri', TODAY), { kind: 'move', target: 'dentist', date: '2026-12-18', time: null });
  assert.deepEqual(parseInput('done read 10 pages', TODAY), { kind: 'done', target: 'read 10 pages' });
});

test('empty input', () => {
  assert.equal(parseInput('   ', TODAY).kind, 'empty');
  assert.equal(parseInput('tomorrow 4pm', TODAY).kind, 'empty');
});

test('numbers that are not times stay in the title', () => {
  const p = add('read 10 pages');
  assert.equal(p.title, 'Read 10 pages');
  assert.equal(p.time, null);
});

test('bestMatch prefers exact, then prefix, then contains', () => {
  const list = [{ title: 'Gym session' }, { title: 'Gym' }, { title: 'Call the gym' }];
  assert.equal(bestMatch('gym', list)?.title, 'Gym');
  assert.equal(bestMatch('call', list)?.title, 'Call the gym');
  assert.equal(bestMatch('nothing', list), null);
});
