import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultState } from './defaults.ts';
import { normalizeState, eventsOn, quickTasks, tasksOn, ensureDay } from './state.ts';
import {
  addPages,
  addSteps,
  addWater,
  applyText,
  carryOver,
  later,
  removeEvent,
  resetCounter,
  setSleep,
  shiftOpen,
  toggleCheck,
  toggleTask,
  undoWater,
} from './actions.ts';
import { counterDays, dayMedals, dayPlan, focusArea, habitTotals, lifeScore, nextMedal, sleepQuality, streak, trend, weekMedals } from './metrics.ts';
import { coachNotes } from './coaches.ts';
import { addDays, monthGrid, spanMinutes, weekDays, weekStart } from './dates.ts';

const TODAY = '2026-12-14'; // a Monday
const fresh = () => defaultState(new Date(2026, 11, 14, 9, 0));

test('dates: weeks start on Monday and month grids are 6 weeks', () => {
  assert.equal(weekStart('2026-12-20'), '2026-12-14');
  assert.equal(weekDays('2026-12-16')[6], '2026-12-20');
  assert.equal(monthGrid('2026-12-14').length, 42);
  assert.equal(monthGrid('2026-12-14')[0], '2026-11-30');
  assert.equal(spanMinutes('23:30', '07:00'), 450);
});

test('tell me your day adds tasks, quick tasks and repeating events', () => {
  const s = fresh();
  assert.ok(applyText(s, 'gym 7am', TODAY).ok);
  assert.ok(applyText(s, 'buy flowers', TODAY).ok);
  assert.ok(applyText(s, 'pilates every mon and thu 8am', TODAY).ok);
  assert.equal(tasksOn(s, TODAY).length, 1);
  assert.equal(quickTasks(s).length, 1);
  assert.equal(eventsOn(s, TODAY).length, 1);
  assert.equal(eventsOn(s, '2026-12-17').length, 1);
  assert.equal(eventsOn(s, '2026-12-15').length, 0);
});

test('move and done find tasks by name', () => {
  const s = fresh();
  applyText(s, 'gym 7am', TODAY);
  const r = applyText(s, 'move gym to 6 pm', TODAY);
  assert.ok(r.ok);
  assert.equal(s.tasks[0].time, '18:00');
  assert.equal(s.tasks[0].date, TODAY);
  applyText(s, 'done gym', TODAY);
  assert.equal(s.tasks[0].done, true);
  assert.equal(applyText(s, 'move nothing to 5pm', TODAY).ok, false);
});

test('week quick add makes events', () => {
  const s = fresh();
  const r = applyText(s, 'dentist Tue 4pm', TODAY, true);
  assert.ok(r.eventId);
  const e = s.events[0];
  assert.equal(e.date, '2026-12-15');
  assert.equal(e.start, '16:00');
  assert.equal(e.end, '17:00');
  assert.equal(e.category, 'me');
});

test('removing one day of a repeating event skips just that day', () => {
  const s = fresh();
  applyText(s, 'yoga every mon 7am', TODAY);
  const id = s.events[0].id;
  removeEvent(s, id, '2026-12-21');
  assert.equal(eventsOn(s, '2026-12-21').length, 0);
  assert.equal(eventsOn(s, '2026-12-28').length, 1);
  removeEvent(s, id, null);
  assert.equal(s.events.length, 0);
});

test('later, shift and carry over', () => {
  const s = fresh();
  applyText(s, 'buy flowers', TODAY);
  applyText(s, 'write report 3pm', TODAY);
  applyText(s, 'email Jo 4pm', TODAY);
  later(s, s.tasks[0].id, TODAY);
  assert.equal(s.tasks[0].date, '2026-12-15');
  assert.equal(shiftOpen(s, TODAY, 30, '14:00'), 2);
  assert.equal(s.tasks[1].time, '15:30');
  toggleTask(s, s.tasks[1].id);
  assert.equal(dayPlan(s, TODAY).done, 1);
  assert.equal(carryOver(s, TODAY), 1);
  assert.equal(s.tasks[2].date, '2026-12-15');
});

test('water add and undo', () => {
  const s = fresh();
  addWater(s, TODAY, 1);
  addWater(s, TODAY, 2);
  assert.equal(s.days[TODAY].water, 3);
  assert.ok(undoWater(s, TODAY));
  assert.equal(s.days[TODAY].water, 1);
  undoWater(s, TODAY);
  assert.equal(undoWater(s, TODAY), false);
});

test('sleep rounds to 15 minutes and rates quality', () => {
  const s = fresh();
  setSleep(s, TODAY, 347);
  assert.equal(s.days[TODAY].sleep?.minutes, 345);
  assert.equal(sleepQuality(345), 'fair');
  assert.equal(sleepQuality(240), 'poor');
  assert.equal(sleepQuality(450), 'good');
  assert.equal(sleepQuality(500), 'great');
});

test('medals, habits and streaks', () => {
  const s = fresh();
  addWater(s, TODAY, 6);
  addPages(s, TODAY, 20);
  addSteps(s, TODAY, 8000);
  setSleep(s, TODAY, 480);
  const m = dayMedals(s, TODAY);
  assert.deepEqual(m, { water: true, sleep: true, reading: true, steps: true, plan: false });
  assert.equal(weekMedals(s, TODAY).water, 1);
  toggleCheck(s, TODAY, 'sleep:s1');
  assert.equal(habitTotals(s, s.days[TODAY]).done, 1);
  ensureDay(s, addDays(TODAY, -1)).water = 2;
  assert.equal(streak(s, TODAY), 2);
  assert.equal(streak(s, addDays(TODAY, 1)), 2, 'an empty today still counts yesterday');
});

test('counters and medals', () => {
  const s = fresh();
  s.counters[0].since = addDays(TODAY, -4);
  assert.equal(counterDays(s.counters[0], TODAY), 4);
  assert.equal(nextMedal(4), 7);
  resetCounter(s, s.counters[0].id, TODAY);
  assert.equal(s.counters[0].best, 4);
  assert.equal(counterDays(s.counters[0], TODAY), 0);
});

test('trend labels and life wheel', () => {
  assert.equal(trend([null, 3], 6), 'Just starting');
  assert.equal(trend([6, 7, 6], 6), 'On track');
  assert.equal(trend([4, 4, 4], 6), 'Getting there');
  assert.equal(trend([1, 1, 2], 6), 'Needs love');
  assert.equal(lifeScore({ body: 4, mind: 6 }, ['body', 'mind', 'money']), 5);
  assert.equal(focusArea({ body: 4, mind: 6 }, ['body', 'mind']), 'body');
  assert.equal(lifeScore(undefined, ['body']), null);
});

test('coaches only describe logged data', () => {
  const s = fresh();
  const empty = coachNotes(s, TODAY);
  assert.match(empty.find((n) => n.id === 'sleep')!.headline, /No sleep logged/);
  setSleep(s, TODAY, 360);
  setSleep(s, addDays(TODAY, -1), 360);
  const n = coachNotes(s, TODAY).find((x) => x.id === 'sleep')!;
  assert.match(n.headline, /6:00 h over 2 logged nights/);
  assert.equal(n.trend, 'Getting there');
});

test('normalize repairs partial data and refuses foreign files', () => {
  const s = normalizeState({ version: 1, tasks: [{ id: 'a', title: 'x' }], days: { bad: {}, '2026-12-14': { water: 2 } } });
  assert.equal(s.tasks[0].done, false);
  assert.equal(s.days['2026-12-14'].water, 2);
  assert.equal(s.days.bad, undefined);
  assert.ok(s.cards.length > 10);
  assert.throws(() => normalizeState({ version: 99 }));
  assert.throws(() => normalizeState({ hello: 'world' }));
  const round = normalizeState(JSON.parse(JSON.stringify(fresh())));
  assert.deepEqual(round.cards.map((c) => c.id), fresh().cards.map((c) => c.id));
});
