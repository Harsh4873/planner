// Health numbers worked out from what the owner logged. Pure functions only.
// Every result says when there is not enough data, so nothing is made up.

import type { BodyLog, DayKey, LiftSet, Meal, PlannerState, Race, RunLog, SessionKind, TrainingBlock } from './types.ts';
import { addDays, daysBetween, parseDay, weekDays } from './dates.ts';
import { getDay } from './state.ts';

export const SORE_AREAS = ['Left calf', 'Right calf', 'Left knee', 'Right knee', 'Hamstrings', 'Achilles', 'Hip', 'Lower back', 'Shoulder'];

export const KIND_LABEL: Record<SessionKind, string> = {
  rest: 'Rest',
  easy: 'Easy run',
  tempo: 'Tempo',
  intervals: 'Intervals',
  long: 'Long run',
  race: 'Race',
};

export function emptyBody(): BodyLog {
  return { hrv: null, rhr: null, battery: null, sore: [] };
}

export function bodyOn(state: PlannerState, key: DayKey): BodyLog {
  return state.health.body[key] ?? emptyBody();
}

export function ensureBody(state: PlannerState, key: DayKey): BodyLog {
  if (!state.health.body[key]) state.health.body[key] = emptyBody();
  return state.health.body[key];
}

const avg = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

/** Mean of a body value over the 7 days before `key` (not counting `key`). */
export function baseline(state: PlannerState, key: DayKey, pick: (b: BodyLog) => number | null, n = 7): number | null {
  const vals: number[] = [];
  for (let i = 1; i <= n; i += 1) {
    const v = pick(bodyOn(state, addDays(key, -i)));
    if (v !== null) vals.push(v);
  }
  return vals.length >= 2 ? avg(vals) : null;
}

/** Sleep score 0..100 from last night's hours against the goal band. */
export function sleepScore(minutes: number | null, goalMin = 7, goalMax = 9): number | null {
  if (minutes === null || minutes <= 0) return null;
  const h = minutes / 60;
  if (h >= goalMin && h <= goalMax) return Math.round(85 + 15 * Math.min(1, (h - goalMin) / Math.max(0.5, goalMax - goalMin - 0.5)));
  if (h > goalMax) return Math.round(clamp(100 - (h - goalMax) * 12));
  return Math.round(clamp(85 - (goalMin - h) * 22));
}

export type HrvStatus = 'Balanced' | 'Low' | 'High' | 'No baseline';

export function hrvStatus(today: number | null, base: number | null): HrvStatus {
  if (today === null || base === null) return 'No baseline';
  const r = today / base;
  if (r < 0.9) return 'Low';
  if (r > 1.15) return 'High';
  return 'Balanced';
}

/** Training minutes on a day: runs plus finished blocks. */
export function trainingMinutes(state: PlannerState, key: DayKey): number {
  const runs = state.health.runs.filter((r) => r.date === key).reduce((a, r) => a + r.minutes, 0);
  const log = getDay(state, key);
  const blocks = state.health.blocks.filter((b) => log.checks[`train:${b.id}`]).reduce((a, b) => a + b.minutes, 0);
  return runs + blocks;
}

export interface Load {
  acute: number; // minutes, last 7 days
  chronic: number; // weekly average over the last 28 days
  ratio: number | null;
  label: 'Low' | 'Optimal' | 'High' | 'Not enough data';
}

export function trainingLoad(state: PlannerState, today: DayKey): Load {
  let acute = 0;
  let total = 0;
  let activeDays = 0;
  for (let i = 0; i < 28; i += 1) {
    const m = trainingMinutes(state, addDays(today, -i));
    if (i < 7) acute += m;
    total += m;
    if (m > 0) activeDays += 1;
  }
  const chronic = total / 4;
  if (activeDays < 3 || chronic === 0) return { acute, chronic, ratio: null, label: 'Not enough data' };
  const ratio = acute / chronic;
  return { acute, chronic, ratio, label: ratio < 0.8 ? 'Low' : ratio > 1.3 ? 'High' : 'Optimal' };
}

export interface Readiness {
  score: number | null;
  /** What went into the score, for the "why" line. */
  parts: { label: string; score: number }[];
  label: string;
  missing: string[];
}

/**
 * Readiness 0..100: the average of whatever is logged today out of sleep,
 * HRV against its baseline, resting heart rate against its baseline, the
 * owner's battery and sore spots, nudged down when load is high.
 * Needs at least two inputs.
 */
export function readiness(state: PlannerState, today: DayKey): Readiness {
  const st = state.settings;
  const body = bodyOn(state, today);
  const parts: { label: string; score: number }[] = [];
  const missing: string[] = [];
  const sleep = sleepScore(getDay(state, today).sleep?.minutes ?? null, st.sleepGoalMin, st.sleepGoalMax);
  if (sleep !== null) parts.push({ label: 'Sleep', score: sleep }); else missing.push('sleep');
  const hrvBase = baseline(state, today, (b) => b.hrv);
  if (body.hrv !== null && hrvBase !== null) parts.push({ label: 'HRV', score: Math.round(clamp(80 + ((body.hrv - hrvBase) / hrvBase) * 200)) });
  else missing.push(body.hrv === null ? 'HRV' : 'two more days of HRV');
  const rhrBase = baseline(state, today, (b) => b.rhr);
  if (body.rhr !== null && rhrBase !== null) parts.push({ label: 'Resting HR', score: Math.round(clamp(80 - ((body.rhr - rhrBase) / rhrBase) * 300)) });
  if (body.battery !== null) parts.push({ label: 'Battery', score: Math.round(clamp(body.battery)) });
  else missing.push('battery');
  if (body.sore.length) parts.push({ label: 'Sore spots', score: Math.max(30, 90 - body.sore.length * 20) });
  if (parts.length < 2) return { score: null, parts, label: 'Log more to see readiness', missing };
  let score = avg(parts.map((p) => p.score))!;
  const load = trainingLoad(state, today);
  if (load.label === 'High') score -= 8;
  const s = Math.round(clamp(score));
  const label = s >= 80 ? 'Primed to push' : s >= 65 ? 'Ready for steady work' : s >= 50 ? 'Keep it easy' : 'Rest and recover';
  return { score: s, parts, label, missing };
}

// ---- Running ----------------------------------------------------------------

export function runsOn(state: PlannerState, key: DayKey): RunLog[] {
  return state.health.runs.filter((r) => r.date === key);
}

export function weekKm(state: PlannerState, key: DayKey): { days: DayKey[]; km: number[]; total: number } {
  const days = weekDays(key);
  const km = days.map((d) => runsOn(state, d).reduce((a, r) => a + r.km, 0));
  return { days, km, total: Math.round(km.reduce((a, b) => a + b, 0) * 10) / 10 };
}

/** Planned kilometres for the week that holds `key`. */
export function plannedKm(state: PlannerState): number {
  return state.health.plan.reduce((a, p) => a + (p.kind === 'rest' ? 0 : p.km), 0);
}

/** Weeks in a row, ending this week or last, with at least one run. */
export function runWeekStreak(state: PlannerState, today: DayKey): number {
  let n = 0;
  let wk = weekDays(today)[0];
  if (weekKm(state, wk).total === 0) wk = addDays(wk, -7);
  while (weekKm(state, wk).total > 0) {
    n += 1;
    wk = addDays(wk, -7);
  }
  return n;
}

export function paceLabel(minutes: number, km: number): string {
  if (km <= 0 || minutes <= 0) return '–';
  const secPerKm = Math.round((minutes * 60) / km);
  return `${Math.floor(secPerKm / 60)}:${String(secPerKm % 60).padStart(2, '0')}/km`;
}

export function durationLabel(minutes: number): string {
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Projected finish for a distance, from the best recent run of 3 km or more
 * (last 6 weeks), using Riegel's formula T2 = T1 · (D2 / D1)^1.06.
 */
export function projectFinish(runs: RunLog[], km: number, today: DayKey): { minutes: number; from: RunLog } | null {
  const recent = runs.filter((r) => r.km >= 3 && r.minutes > 0 && daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) <= 42);
  if (!recent.length) return null;
  let best: { minutes: number; from: RunLog } | null = null;
  for (const r of recent) {
    const t = r.minutes * Math.pow(km / r.km, 1.06);
    if (!best || t < best.minutes) best = { minutes: t, from: r };
  }
  return best;
}

export function nextRace(races: Race[], today: DayKey): Race | null {
  return [...races].filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

// ---- Training ---------------------------------------------------------------

export function blocksOn(state: PlannerState, key: DayKey): TrainingBlock[] {
  const wd = parseDay(key).getDay();
  return state.health.blocks.filter((b) => b.weekdays.includes(wd));
}

export function topSet(sets: LiftSet[]): LiftSet | null {
  return sets.reduce<LiftSet | null>((best, s) => (!best || s.kg > best.kg || (s.kg === best.kg && s.reps > best.reps) ? s : best), null);
}

export interface LiftSummary {
  today: LiftSet[];
  todayTop: LiftSet | null;
  volume: number; // kg × reps today
  lastTop: LiftSet | null; // best set of the last session before today
  lastDate: DayKey | null;
}

export function liftSummary(state: PlannerState, lift: string, today: DayKey): LiftSummary {
  const all = state.health.sets.filter((s) => s.lift === lift);
  const todays = all.filter((s) => s.date === today);
  const before = all.filter((s) => s.date < today);
  const lastDate = before.reduce<DayKey | null>((d, s) => (!d || s.date > d ? s.date : d), null);
  return {
    today: todays,
    todayTop: topSet(todays),
    volume: Math.round(todays.reduce((a, s) => a + s.kg * s.reps, 0)),
    lastTop: lastDate ? topSet(before.filter((s) => s.date === lastDate)) : null,
    lastDate,
  };
}

// ---- Fueling ----------------------------------------------------------------

export interface Fuel {
  meals: Meal[];
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export function fuelOn(state: PlannerState, key: DayKey): Fuel {
  const meals = state.health.meals.filter((m) => m.date === key).sort((a, b) => a.time.localeCompare(b.time));
  const sum = (f: (m: Meal) => number) => Math.round(meals.reduce((a, m) => a + f(m), 0));
  return { meals, kcal: sum((m) => m.kcal), protein: sum((m) => m.protein), carbs: sum((m) => m.carbs), fat: sum((m) => m.fat) };
}

/** Calories from macros when the owner leaves kcal blank: 4/4/9 per gram. */
export function kcalFromMacros(protein: number, carbs: number, fat: number): number {
  return Math.round(protein * 4 + carbs * 4 + fat * 9);
}

// ---- Headline ---------------------------------------------------------------

/** A one-line read of the day, built only from logged numbers. */
export function headline(state: PlannerState, today: DayKey): { title: string; sub: string } {
  const r = readiness(state, today);
  const fuel = fuelOn(state, today);
  const t = state.health.targets;
  const run = runsOn(state, today);
  const plan = state.health.plan[parseDay(today).getDay()];
  const bits: string[] = [];
  if (run.length) bits.push(`${run.reduce((a, x) => a + x.km, 0)} km run done`);
  else if (plan.kind !== 'rest') bits.push(`${KIND_LABEL[plan.kind]} ${plan.km} km planned`);
  else bits.push('Rest day on the plan');
  if (fuel.meals.length) bits.push(`${Math.max(0, t.kcal - fuel.kcal).toLocaleString('en-US')} kcal left`);
  if (r.score === null) return { title: 'Good to see you.', sub: [...bits, `Log ${r.missing.slice(0, 2).join(' and ')} to see readiness`].join(' · ') };
  return { title: `${r.label}.`, sub: [`Readiness ${r.score}`, ...bits].join(' · ') };
}

// ---- Plain-English run logging ------------------------------------------------

/**
 * "ran 8 km in 45 min", "ran 5k in 24:30", "jogged 3 miles 30 minutes".
 * Returns null when the text is not a run.
 */
export function parseRunText(text: string): { km: number; minutes: number | null } | null {
  const m = text.trim().match(/^(?:i\s+)?(?:ran|run|jogged|did a run of)\s+(\d+(?:\.\d+)?)\s*(km|k|mi|miles?)\b(.*)$/i);
  if (!m) return null;
  const km = /^mi/i.test(m[2]) ? Number(m[1]) * 1.609344 : Number(m[1]);
  if (!(km > 0)) return null;
  const rest = m[3];
  let minutes: number | null = null;
  const hms = rest.match(/(\d+):(\d{2}):(\d{2})/);
  const ms = rest.match(/(\d+):(\d{2})/);
  const mins = rest.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minutes)\b/i);
  const hrs = rest.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\b/i);
  if (hms) minutes = Number(hms[1]) * 60 + Number(hms[2]) + Number(hms[3]) / 60;
  else if (ms) minutes = Number(ms[1]) + Number(ms[2]) / 60;
  else if (hrs || mins) minutes = (hrs ? Number(hrs[1]) * 60 : 0) + (mins ? Number(mins[1]) : 0);
  return { km: Math.round(km * 100) / 100, minutes };
}
