import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultState } from './defaults.ts';
import { ensureDay, normalizeState } from './state.ts';
import { applyText } from './actions.ts';
import { addDays } from './dates.ts';
import {
  baseline,
  ensureBody,
  fuelOn,
  headline,
  hrvStatus,
  kcalFromMacros,
  liftSummary,
  paceLabel,
  parseRunText,
  projectFinish,
  readiness,
  runWeekStreak,
  sleepScore,
  trainingLoad,
  weekKm,
} from './health.ts';
import type { PlannerState } from './types.ts';

const TODAY = '2026-12-14'; // a Monday
const fresh = (): PlannerState => defaultState(new Date(2026, 11, 14, 9, 0));
const run = (s: PlannerState, date: string, km: number, minutes: number) =>
  s.health.runs.push({ id: `r${s.health.runs.length}`, date, km, minutes, hr: null, kind: 'easy', note: '' });

test('readiness stays empty until two inputs are logged', () => {
  const s = fresh();
  const r0 = readiness(s, TODAY);
  assert.equal(r0.score, null);
  assert.ok(r0.missing.includes('sleep'));
  ensureDay(s, TODAY).sleep = { minutes: 8 * 60, bed: null, wake: null };
  assert.equal(readiness(s, TODAY).score, null);
  ensureBody(s, TODAY).battery = 80;
  const r = readiness(s, TODAY);
  assert.ok(r.score !== null && r.score >= 80, `score ${r.score}`);
  assert.equal(r.label, 'Primed to push');
});

test('HRV counts only against a baseline, and sore spots pull readiness down', () => {
  const s = fresh();
  for (let i = 1; i <= 5; i += 1) ensureBody(s, addDays(TODAY, -i)).hrv = 60;
  assert.equal(baseline(s, TODAY, (b) => b.hrv), 60);
  ensureBody(s, TODAY).hrv = 48;
  ensureBody(s, TODAY).battery = 70;
  const low = readiness(s, TODAY);
  assert.equal(hrvStatus(48, 60), 'Low');
  assert.equal(hrvStatus(62, 60), 'Balanced');
  assert.equal(hrvStatus(62, null), 'No baseline');
  ensureBody(s, TODAY).sore = ['Left calf', 'Hip'];
  assert.ok(readiness(s, TODAY).score! < low.score!);
});

test('sleep score follows the goal band', () => {
  assert.equal(sleepScore(null), null);
  assert.ok(sleepScore(8 * 60)! >= 85);
  assert.ok(sleepScore(5 * 60)! < 50);
  assert.ok(sleepScore(11 * 60)! < 90);
});

test('weekly kilometres, streak and pace', () => {
  const s = fresh();
  run(s, TODAY, 8, 48);
  run(s, addDays(TODAY, 2), 5, 30);
  run(s, addDays(TODAY, -7), 10, 60);
  const w = weekKm(s, TODAY);
  assert.equal(w.total, 13);
  assert.equal(w.km[0], 8);
  assert.equal(runWeekStreak(s, TODAY), 2);
  assert.equal(paceLabel(48, 8), '6:00/km');
  assert.equal(paceLabel(0, 8), '–');
});

test('projected finish uses the best recent run (Riegel)', () => {
  const s = fresh();
  assert.equal(projectFinish(s.health.runs, 42.195, TODAY), null);
  run(s, addDays(TODAY, -3), 10, 50);
  run(s, addDays(TODAY, -60), 10, 40); // too old to count
  const p = projectFinish(s.health.runs, 42.195, TODAY)!;
  assert.ok(Math.abs(p.minutes - 50 * Math.pow(4.2195, 1.06)) < 0.01);
  assert.equal(p.from.minutes, 50);
});

test('training load needs a few active days', () => {
  const s = fresh();
  run(s, TODAY, 5, 30);
  assert.equal(trainingLoad(s, TODAY).label, 'Not enough data');
  for (let i = 1; i < 28; i += 2) run(s, addDays(TODAY, -i), 5, 30);
  const l = trainingLoad(s, TODAY);
  assert.equal(l.label, 'Optimal');
  // a finished training block adds its minutes
  ensureDay(s, TODAY).checks['train:blk1'] = true;
  assert.ok(trainingLoad(s, TODAY).acute > l.acute);
});

test('lift summary compares with the last session', () => {
  const s = fresh();
  const add = (date: string, kg: number, reps: number) => s.health.sets.push({ id: `s${s.health.sets.length}`, date, lift: 'Overhead press', kg, reps });
  add(addDays(TODAY, -7), 30, 6);
  add(addDays(TODAY, -7), 32.5, 5);
  add(addDays(TODAY, -3), 32.5, 6);
  add(TODAY, 35, 5);
  add(TODAY, 30, 8);
  const l = liftSummary(s, 'Overhead press', TODAY);
  assert.equal(l.todayTop!.kg, 35);
  assert.equal(l.volume, 35 * 5 + 30 * 8);
  assert.equal(l.lastDate, addDays(TODAY, -3));
  assert.equal(l.lastTop!.reps, 6);
});

test('fueling totals and kcal from macros', () => {
  const s = fresh();
  s.health.meals.push({ id: 'm1', date: TODAY, time: '12:00', name: 'Bowl', kcal: 600, protein: 40, carbs: 70, fat: 15 });
  s.health.meals.push({ id: 'm2', date: TODAY, time: '07:15', name: 'Banana', kcal: 100, protein: 1, carbs: 25, fat: 0 });
  s.health.meals.push({ id: 'm3', date: addDays(TODAY, 1), time: '07:00', name: 'Tomorrow', kcal: 999, protein: 0, carbs: 0, fat: 0 });
  const f = fuelOn(s, TODAY);
  assert.equal(f.kcal, 700);
  assert.equal(f.protein, 41);
  assert.equal(f.meals[0].name, 'Banana');
  assert.equal(kcalFromMacros(10, 10, 10), 170);
});

test('plain-English run logging', () => {
  assert.deepEqual(parseRunText('ran 8 km in 45 min'), { km: 8, minutes: 45 });
  assert.deepEqual(parseRunText('ran 5k in 24:30'), { km: 5, minutes: 24.5 });
  assert.deepEqual(parseRunText('ran 21.1 km 1:52:00'), { km: 21.1, minutes: 112 });
  assert.equal(parseRunText('ran 3 miles')!.km, 4.83);
  assert.equal(parseRunText('ran 3 miles')!.minutes, null);
  assert.equal(parseRunText('run errands at 5pm'), null);
  const s = fresh();
  const r = applyText(s, 'ran 10 km in 55 min', TODAY);
  assert.ok(r.ok);
  assert.equal(s.health.runs.length, 1);
  assert.equal(s.health.runs[0].date, TODAY);
  assert.equal(s.tasks.length, 0);
});

test('headline uses logged numbers only', () => {
  const s = fresh();
  assert.match(headline(s, TODAY).sub, /Log sleep/);
  ensureDay(s, TODAY).sleep = { minutes: 8 * 60, bed: null, wake: null };
  ensureBody(s, TODAY).battery = 75;
  assert.match(headline(s, TODAY).sub, /^Readiness \d+/);
});

test('normalize keeps good health data and drops broken entries', () => {
  const s = fresh();
  run(s, TODAY, 5, 25);
  const raw = JSON.parse(JSON.stringify(s));
  raw.health.runs.push({ id: 'bad', date: 'yesterday', km: 5, minutes: 20 });
  raw.health.runs.push({ id: 'zero', date: TODAY, km: 0, minutes: 20 });
  raw.health.body[TODAY] = { hrv: 'high', rhr: 50, sore: ['Hip', 3] };
  raw.health.plan = [1, 2];
  const n = normalizeState(raw);
  assert.equal(n.health.runs.length, 1);
  assert.equal(n.health.body[TODAY].hrv, null);
  assert.equal(n.health.body[TODAY].rhr, 50);
  assert.deepEqual(n.health.body[TODAY].sore, ['Hip']);
  assert.equal(n.health.plan.length, 7);
  // an older backup with no health part gets the starter plan
  delete raw.health;
  assert.equal(normalizeState(raw).health.blocks.length, 3);
});
