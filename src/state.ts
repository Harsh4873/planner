// Pure state helpers: loading, repairing and reading the planner document.
// Nothing here touches the DOM or storage, so it runs in tests as is.

import type { DayKey, DayLog, PlannerEvent, PlannerState, Task } from './types.ts';
import { defaultCards, defaultState, STATE_VERSION } from './defaults.ts';
import { parseDay, toMinutes } from './dates.ts';

export function emptyDay(): DayLog {
  return {
    water: 0,
    waterHistory: [],
    sleep: null,
    mind: { energy: null, focus: null, fatigue: null },
    reading: 0,
    steps: 0,
    checks: {},
    supplements: {},
    breaths: 0,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Turn whatever came out of storage (or an imported backup) into a complete,
 * current state. Unknown fields are dropped, missing ones get defaults, and a
 * document that is not a planner at all is refused.
 */
export function normalizeState(raw: unknown, now: Date = new Date()): PlannerState {
  const base = defaultState(now);
  if (!isObject(raw)) return base;
  if (typeof raw.version !== 'number' || raw.version > STATE_VERSION) {
    throw new Error('This file is not a planner backup this version can read.');
  }
  const r = raw as Partial<PlannerState>;
  const settings = { ...base.settings, ...(isObject(r.settings) ? r.settings : {}) };
  settings.google = { ...base.settings.google, ...(isObject(r.settings?.google) ? r.settings!.google : {}) };

  const days: Record<DayKey, DayLog> = {};
  if (isObject(r.days)) {
    for (const [k, v] of Object.entries(r.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !isObject(v)) continue;
      const d = { ...emptyDay(), ...(v as Partial<DayLog>) };
      d.mind = { ...emptyDay().mind, ...(isObject(d.mind) ? d.mind : {}) };
      d.checks = isObject(d.checks) ? d.checks : {};
      d.supplements = isObject(d.supplements) ? d.supplements : {};
      d.waterHistory = Array.isArray(d.waterHistory) ? d.waterHistory : [];
      days[k] = d;
    }
  }

  // Keep the owner's card setup, and add any card type a newer version brought.
  let cards = Array.isArray(r.cards) && r.cards.length ? r.cards : base.cards;
  const known = new Set(cards.map((c) => c.id));
  for (const c of defaultCards()) if (!known.has(c.id)) cards = [...cards, { ...c, visible: false }];
  cards = cards.map((c) => ({ ...c, items: Array.isArray(c.items) ? c.items : [], area: c.area ?? null }));

  return {
    version: STATE_VERSION,
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : base.updatedAt,
    profile: { ...base.profile, ...(isObject(r.profile) ? r.profile : {}) },
    settings,
    tasks: Array.isArray(r.tasks) ? r.tasks.map(normalizeTask) : [],
    events: Array.isArray(r.events) ? r.events.map(normalizeEvent) : [],
    categories: Array.isArray(r.categories) && r.categories.length ? r.categories : base.categories,
    cards,
    supplements: Array.isArray(r.supplements) ? r.supplements : base.supplements,
    counters: Array.isArray(r.counters) ? r.counters : base.counters,
    featuredCounter: typeof r.featuredCounter === 'string' ? r.featuredCounter : base.featuredCounter,
    days,
    goals: Array.isArray(r.goals) ? r.goals : [],
    wheelAreas: Array.isArray(r.wheelAreas) && r.wheelAreas.length ? r.wheelAreas : base.wheelAreas,
    wheel: isObject(r.wheel) ? (r.wheel as PlannerState['wheel']) : {},
    habitOfWeek: isObject(r.habitOfWeek) ? (r.habitOfWeek as Record<string, string>) : {},
    checkins: isObject(r.checkins) ? (r.checkins as PlannerState['checkins']) : {},
    notes: Array.isArray(r.notes) ? r.notes : [],
    quickPhrases: Array.isArray(r.quickPhrases) ? r.quickPhrases : base.quickPhrases,
  };
}

function normalizeTask(t: Partial<Task>): Task {
  return {
    id: String(t.id ?? ''),
    title: String(t.title ?? ''),
    date: t.date ?? null,
    time: t.time ?? null,
    durationMin: t.durationMin ?? null,
    window: t.window ?? null,
    done: Boolean(t.done),
    doneAt: t.doneAt ?? null,
    createdAt: t.createdAt ?? Date.now(),
  };
}

function normalizeEvent(e: Partial<PlannerEvent>): PlannerEvent {
  return {
    id: String(e.id ?? ''),
    title: String(e.title ?? ''),
    date: String(e.date ?? ''),
    start: e.start ?? '09:00',
    end: e.end ?? '10:00',
    category: e.category ?? 'me',
    recurrence: e.recurrence ?? null,
    skip: Array.isArray(e.skip) ? e.skip : [],
  };
}

export function getDay(state: PlannerState, key: DayKey): DayLog {
  return state.days[key] ?? emptyDay();
}

/** Get the day log for writing, creating it if needed. */
export function ensureDay(state: PlannerState, key: DayKey): DayLog {
  if (!state.days[key]) state.days[key] = emptyDay();
  return state.days[key];
}

/** Does the local event happen on `key`, counting weekly repeats? */
export function occursOn(e: PlannerEvent, key: DayKey): boolean {
  if (e.skip.includes(key)) return false;
  if (!e.recurrence) return e.date === key;
  if (key < e.recurrence.from) return false;
  return e.recurrence.weekdays.includes(parseDay(key).getDay());
}

export function eventsOn(state: PlannerState, key: DayKey): PlannerEvent[] {
  return state.events.filter((e) => occursOn(e, key)).sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
}

/** Tasks planned for a given day, timed first. */
export function tasksOn(state: PlannerState, key: DayKey): Task[] {
  return state.tasks
    .filter((t) => t.date === key)
    .sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99') || a.createdAt - b.createdAt);
}

/** Tasks with no day and no time: "things without a time land here". */
export function quickTasks(state: PlannerState): Task[] {
  return state.tasks
    .filter((t) => t.date === null)
    .sort((a, b) => a.createdAt - b.createdAt);
}
