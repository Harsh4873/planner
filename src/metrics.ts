// Numbers the cards show, worked out from the stored logs. Pure functions.

import type { CardConfig, Counter, DayKey, DayLog, PlannerState } from './types.ts';
import { addDays, daysBetween, weekDays } from './dates.ts';
import { getDay, tasksOn } from './state.ts';

export const MEDAL_STEPS = [1, 3, 7, 14, 30, 90, 180, 365];

export function dayPlan(state: PlannerState, key: DayKey) {
  const list = tasksOn(state, key);
  const done = list.filter((t) => t.done).length;
  return { done, total: list.length, pct: list.length ? done / list.length : 0 };
}

export function waterLitres(glasses: number, glassMl: number): number {
  return Math.round(glasses * glassMl) / 1000;
}

export type SleepQuality = 'poor' | 'fair' | 'good' | 'great';

export function sleepQuality(minutes: number, goalMin = 7, goalMax = 9): SleepQuality {
  const h = minutes / 60;
  if (h < goalMin - 2) return 'poor';
  if (h < goalMin) return 'fair';
  if (h <= goalMax && h >= goalMin + 1) return 'great';
  return 'good';
}

export function checklistDone(card: CardConfig, log: DayLog): number {
  return card.items.filter((i) => log.checks[`${card.id}:${i.id}`]).length;
}

/** All habit items across visible checklist-style cards for a day. */
export function habitTotals(state: PlannerState, log: DayLog) {
  let done = 0;
  let total = 0;
  for (const c of state.cards) {
    if (!c.visible || c.items.length === 0) continue;
    total += c.items.length;
    done += checklistDone(c, log);
  }
  return { done, total, pct: total ? done / total : 0 };
}

export function hasActivity(state: PlannerState, key: DayKey): boolean {
  const d = state.days[key];
  if (state.tasks.some((t) => t.done && t.date === key)) return true;
  if (!d) return false;
  return (
    d.water > 0 ||
    d.sleep !== null ||
    d.reading > 0 ||
    d.steps > 0 ||
    d.breaths > 0 ||
    Object.values(d.checks).some(Boolean) ||
    Object.values(d.supplements).some(Boolean) ||
    d.mind.energy !== null ||
    d.mind.focus !== null ||
    d.mind.fatigue !== null
  );
}

/** Days in a row with something logged, ending today (or yesterday if today is still empty). */
export function streak(state: PlannerState, today: DayKey): number {
  let key = hasActivity(state, today) ? today : addDays(today, -1);
  let n = 0;
  while (hasActivity(state, key) && n < 3650) {
    n += 1;
    key = addDays(key, -1);
  }
  return n;
}

export function counterDays(c: Counter, today: DayKey): number {
  return Math.max(0, daysBetween(c.since, today));
}

export function nextMedal(days: number): number | null {
  return MEDAL_STEPS.find((s) => s > days) ?? null;
}

export interface DayMedals {
  water: boolean;
  sleep: boolean;
  reading: boolean;
  steps: boolean;
  plan: boolean;
}

export function dayMedals(state: PlannerState, key: DayKey): DayMedals {
  const d = getDay(state, key);
  const s = state.settings;
  const plan = dayPlan(state, key);
  return {
    water: d.water >= s.waterGoal,
    sleep: d.sleep !== null && d.sleep.minutes >= s.sleepGoalMin * 60,
    reading: d.reading >= s.readingGoal,
    steps: d.steps >= s.stepsGoal,
    plan: plan.total > 0 && plan.done === plan.total,
  };
}

export const MEDAL_LABELS: Record<keyof DayMedals, { label: string; next: string }> = {
  water: { label: 'Water', next: 'Drink your water' },
  sleep: { label: 'Sleep', next: 'Log your sleep' },
  reading: { label: 'Reading', next: 'Read your pages' },
  steps: { label: 'Steps', next: 'Log your steps' },
  plan: { label: 'Day plan', next: 'Finish your day plan' },
};

/** For each medal kind, how many days this week earned it. */
export function weekMedals(state: PlannerState, today: DayKey): Record<keyof DayMedals, number> {
  const out = { water: 0, sleep: 0, reading: 0, steps: 0, plan: 0 };
  for (const k of weekDays(today)) {
    if (k > today) break;
    const m = dayMedals(state, k);
    for (const key of Object.keys(out) as (keyof DayMedals)[]) if (m[key]) out[key] += 1;
  }
  return out;
}

export type Trend = 'Just starting' | 'On track' | 'Getting there' | 'Needs love';

/** Compare the last seven logged values with a goal. */
export function trend(values: (number | null)[], goal: number): Trend {
  const logged = values.filter((v): v is number => v !== null);
  if (logged.length < 2 || goal <= 0) return 'Just starting';
  const avg = logged.reduce((a, b) => a + b, 0) / logged.length;
  if (avg >= goal) return 'On track';
  if (avg >= goal * 0.6) return 'Getting there';
  return 'Needs love';
}

export function lastDays(today: DayKey, n = 7): DayKey[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
}

export function series(state: PlannerState, today: DayKey, pick: (d: DayLog) => number | null, n = 7): (number | null)[] {
  return lastDays(today, n).map((k) => (state.days[k] ? pick(state.days[k]) : null));
}

export function checklistTrend(state: PlannerState, card: CardConfig, today: DayKey): Trend {
  if (!card.items.length) return 'Just starting';
  const vals = series(state, today, (d) => checklistDone(card, d) / card.items.length);
  return trend(vals, 0.8);
}

export function lifeScore(scores: Record<string, number> | undefined, areaIds: string[]): number | null {
  if (!scores) return null;
  const vals = areaIds.map((id) => scores[id]).filter((v): v is number => typeof v === 'number');
  if (!vals.length) return null;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

export function focusArea(scores: Record<string, number> | undefined, areaIds: string[]): string | null {
  if (!scores) return null;
  let best: string | null = null;
  let low = Infinity;
  for (const id of areaIds) {
    const v = scores[id];
    if (typeof v === 'number' && v < low) {
      low = v;
      best = id;
    }
  }
  return best;
}
