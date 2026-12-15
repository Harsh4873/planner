import { paceLabel, parseRunText } from './health.ts';
// Changes to the planner, written as pure functions on a state object so they
// can be tested without a browser. Views wrap them in store.update().

import type { DayKey, PlannerEvent, PlannerState, Task } from './types.ts';
import { uid } from './defaults.ts';
import { addDays, fromMinutes, toMinutes } from './dates.ts';
import { ensureDay, getDay, occursOn } from './state.ts';
import { bestMatch, parseInput, type Parsed } from './parse.ts';
import { counterDays } from './metrics.ts';

export interface ApplyResult {
  ok: boolean;
  message: string;
  /** What was added, so the caller can offer Undo. */
  taskId?: string;
  eventId?: string;
}

export function newTask(title: string, date: DayKey | null, time: string | null, durationMin: number | null = null): Task {
  return { id: uid('t'), title, date, time, durationMin, window: null, done: false, doneAt: null, createdAt: Date.now() };
}

export function newEvent(p: Omit<PlannerEvent, 'id' | 'skip'>): PlannerEvent {
  return { ...p, id: uid('e'), skip: [] };
}

function slotLabel(t: Task): string {
  if (!t.date) return 'Quick tasks';
  return t.time ? `${t.date} at ${t.time}` : t.date;
}

/**
 * "Tell me your day": add a task, a repeating event, move or finish something.
 * `asEvent` is used by the week view's quick add, which makes calendar events.
 */
export function applyText(state: PlannerState, text: string, today: DayKey, asEvent = false): ApplyResult {
  const run = parseRunText(text);
  if (run) {
    const r = { id: uid('run'), date: today, km: run.km, minutes: run.minutes ?? 0, hr: null, kind: 'easy' as const, note: '' };
    state.health.runs.push(r);
    return { ok: true, message: `Logged your ${run.km} km run${run.minutes ? ` (${paceLabel(run.minutes, run.km)})` : ''}` };
  }
  const p: Parsed = parseInput(text, today);
  if (p.kind === 'empty') return { ok: false, message: 'Type something like "dentist Tue 4pm".' };

  if (p.kind === 'done') {
    const open = state.tasks.filter((t) => !t.done && (t.date === today || t.date === null));
    const t = bestMatch(p.target, open);
    if (!t) return { ok: false, message: `No open task matches "${p.target}".` };
    t.done = true;
    t.doneAt = Date.now();
    return { ok: true, message: `Done: ${t.title}`, taskId: t.id };
  }

  if (p.kind === 'move') {
    const candidates = state.tasks.filter((t) => !t.done);
    const t = bestMatch(p.target, candidates);
    if (t) {
      if (p.date) t.date = p.date;
      else if (!t.date) t.date = today;
      if (p.time) t.time = p.time;
      return { ok: true, message: `Moved ${t.title} to ${slotLabel(t)}`, taskId: t.id };
    }
    const e = bestMatch(p.target, state.events);
    if (e) {
      const len = toMinutes(e.end) - toMinutes(e.start);
      if (p.time) {
        e.start = p.time;
        e.end = fromMinutes(toMinutes(p.time) + (len > 0 ? len : 60));
      }
      if (p.date && !e.recurrence) e.date = p.date;
      return { ok: true, message: `Moved ${e.title}`, eventId: e.id };
    }
    return { ok: false, message: `Nothing matches "${p.target}".` };
  }

  // Add.
  if (p.repeat || (asEvent && p.time)) {
    const start = p.time ?? '09:00';
    const e = newEvent({
      title: p.title,
      date: p.date ?? today,
      start,
      end: fromMinutes(toMinutes(start) + (p.durationMin ?? 60)),
      category: guessCategory(p.title),
      recurrence: p.repeat ? { weekdays: p.repeat, from: p.date ?? today } : null,
    });
    state.events.push(e);
    return { ok: true, message: p.repeat ? `Added ${e.title}, repeating weekly` : `Added ${e.title}`, eventId: e.id };
  }
  const t = newTask(p.title, p.date, p.time, p.durationMin);
  state.tasks.push(t);
  return { ok: true, message: `Added ${t.title} to ${t.date ? (t.time ? 'your day' : 'anytime') : 'quick tasks'}`, taskId: t.id };
}

const CATEGORY_WORDS: [string, RegExp][] = [
  ['work', /\b(meeting|call|standup|sync|review|client|work|class|lecture|exam|deadline|interview)\b/i],
  ['family', /\b(mom|dad|family|sister|brother|parents|grandma|grandpa|kids?)\b/i],
  ['social', /\b(dinner|drinks|party|friends?|date|brunch|coffee with)\b/i],
  ['me', /\b(gym|pilates|yoga|run|dentist|doctor|haircut|therapy|walk|workout|read)\b/i],
];

export function guessCategory(title: string): string {
  for (const [id, re] of CATEGORY_WORDS) if (re.test(title)) return id;
  return 'goals';
}

export function toggleTask(state: PlannerState, id: string): void {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  t.done = !t.done;
  t.doneAt = t.done ? Date.now() : null;
}

export function removeTask(state: PlannerState, id: string): void {
  state.tasks = state.tasks.filter((t) => t.id !== id);
}

/** "Later": a quick task goes to tomorrow; a dated one moves a day on. */
export function later(state: PlannerState, id: string, today: DayKey): void {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  t.date = t.date ? addDays(t.date < today ? today : t.date, 1) : addDays(today, 1);
}

/** "Shift": move the rest of today's open timed tasks by `minutes`. */
export function shiftOpen(state: PlannerState, today: DayKey, minutes: number, fromHHMM: string): number {
  let n = 0;
  for (const t of state.tasks) {
    if (t.date === today && t.time && !t.done && toMinutes(t.time) >= toMinutes(fromHHMM) - 30) {
      const m = Math.min(toMinutes(t.time) + minutes, 23 * 60 + 59);
      t.time = fromMinutes(m);
      n += 1;
    }
  }
  return n;
}

/** Review today: carry open tasks to tomorrow. */
export function carryOver(state: PlannerState, today: DayKey): number {
  let n = 0;
  for (const t of state.tasks) {
    if (t.date !== null && t.date <= today && !t.done) {
      t.date = addDays(today, 1);
      n += 1;
    }
  }
  return n;
}

export function addWater(state: PlannerState, day: DayKey, glasses: number): void {
  const d = ensureDay(state, day);
  d.water = Math.max(0, Math.round((d.water + glasses) * 100) / 100);
  d.waterHistory.push(glasses);
}

export function undoWater(state: PlannerState, day: DayKey): boolean {
  const d = ensureDay(state, day);
  const last = d.waterHistory.pop();
  if (last === undefined) return false;
  d.water = Math.max(0, Math.round((d.water - last) * 100) / 100);
  return true;
}

export function setSleep(state: PlannerState, day: DayKey, minutes: number, bed: string | null = null, wake: string | null = null): void {
  const d = ensureDay(state, day);
  const m = Math.max(0, Math.min(14 * 60, Math.round(minutes / 15) * 15));
  d.sleep = { minutes: m, bed, wake };
}

export function toggleCheck(state: PlannerState, day: DayKey, key: string): void {
  const d = ensureDay(state, day);
  d.checks[key] = !d.checks[key];
  if (!d.checks[key]) delete d.checks[key];
}

export function addSteps(state: PlannerState, day: DayKey, n: number): void {
  const d = ensureDay(state, day);
  d.steps = Math.max(0, d.steps + n);
}

export function addPages(state: PlannerState, day: DayKey, n: number): void {
  const d = ensureDay(state, day);
  d.reading = Math.max(0, d.reading + n);
}

export function resetCounter(state: PlannerState, id: string, today: DayKey): void {
  const c = state.counters.find((x) => x.id === id);
  if (!c) return;
  c.best = Math.max(c.best, counterDays(c, today));
  c.since = today;
}

/** Delete one day of a repeating event, or the whole event. */
export function removeEvent(state: PlannerState, id: string, day: DayKey | null): void {
  const e = state.events.find((x) => x.id === id);
  if (!e) return;
  if (day && e.recurrence && occursOn(e, day)) e.skip.push(day);
  else state.events = state.events.filter((x) => x.id !== id);
}

export function waterProgress(state: PlannerState, day: DayKey) {
  const d = getDay(state, day);
  return Math.min(1, d.water / Math.max(1, state.settings.waterGoal));
}
