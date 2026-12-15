import { decryptJson, clearDerivedKeys, WrongPassphraseError } from './envelope.ts';
import { isDate, TIME_RE } from './dates.ts';

export interface Meal {
  name: string;
  time?: string;
  kcal?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  fiber_g?: number;
  items?: string[];
}
export interface CalendarEvent {
  title: string;
  start?: string;
  end?: string;
  allDay?: boolean;
}
export interface GoalItem {
  id: string;
  text: string;
  kind?: 'goal' | 'next';
  done?: boolean;
}
export interface Exercise {
  name: string;
  sets?: number;
  reps?: string;
  weight?: string;
  notes?: string;
}
export interface HealthWorkout {
  type: string;
  minutes?: number;
  kcal?: number;
  notes?: string;
}
export interface Day {
  date: string;
  updatedAt?: string;
  food?: { meals: Meal[] };
  calendar?: { events: CalendarEvent[] };
  goals?: { items: GoalItem[] };
  workout?: { session?: string; source?: string; notes?: string; exercises?: Exercise[] };
  health?: { sleep?: { hours?: number; bed?: string; wake?: string }; steps?: number; workouts?: HealthWorkout[] };
}
export type Section = 'food' | 'calendar' | 'goals' | 'workout' | 'health';
export const SECTIONS: Section[] = ['food', 'calendar', 'goals', 'workout', 'health'];

const LOCAL_KEY = 'planner:local-days';
const PASS_KEY = 'planner:passphrase';
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
const string = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;
const number = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
const time = (value: unknown): string | undefined =>
  typeof value === 'string' && TIME_RE.test(value) ? value : undefined;
const bool = (value: unknown): boolean | undefined =>
  typeof value === 'boolean' ? value : undefined;
const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.map(string).filter((item): item is string => !!item) : undefined;
const entries = <T>(value: unknown, normalize: (value: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(normalize).filter((item): item is T => item !== null) : [];

export function normalizeDay(input: unknown): Day | null {
  const raw = record(input);
  if (!raw || !isDate(raw.date)) return null;
  const day: Day = { date: raw.date };
  if (typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))) {
    day.updatedAt = raw.updatedAt;
  }

  const food = record(raw.food);
  if (food) {
    day.food = { meals: entries(food.meals, (value) => {
      const meal = record(value);
      const name = string(meal?.name);
      return name ? {
        name,
        time: time(meal?.time),
        kcal: number(meal?.kcal),
        protein_g: number(meal?.protein_g),
        carbs_g: number(meal?.carbs_g),
        fat_g: number(meal?.fat_g),
        fiber_g: number(meal?.fiber_g),
        items: strings(meal?.items),
      } : null;
    }) };
  }

  const calendar = record(raw.calendar);
  if (calendar) {
    day.calendar = { events: entries(calendar.events, (value) => {
      const event = record(value);
      const title = string(event?.title);
      return title ? {
        title,
        start: time(event?.start),
        end: time(event?.end),
        allDay: bool(event?.allDay),
      } : null;
    }) };
  }

  const goals = record(raw.goals);
  if (goals) {
    day.goals = { items: entries(goals.items, (value) => {
      const goal = record(value);
      const id = string(goal?.id);
      const text = string(goal?.text);
      return id && text ? {
        id,
        text,
        kind: goal?.kind === 'next' ? 'next' as const
          : goal?.kind === 'goal' ? 'goal' as const : undefined,
        done: bool(goal?.done),
      } : null;
    }) };
  }

  const workout = record(raw.workout);
  if (workout) {
    day.workout = {
      session: string(workout.session),
      source: string(workout.source),
      notes: string(workout.notes),
      exercises: Array.isArray(workout.exercises) ? entries(workout.exercises, (value) => {
        const exercise = record(value);
        const name = string(exercise?.name);
        return name ? {
          name,
          sets: number(exercise?.sets),
          reps: string(exercise?.reps),
          weight: string(exercise?.weight),
          notes: string(exercise?.notes),
        } : null;
      }) : undefined,
    };
  }

  const health = record(raw.health);
  if (health) {
    const sleep = record(health.sleep);
    day.health = {
      steps: number(health.steps),
      sleep: sleep ? {
        hours: number(sleep.hours),
        bed: time(sleep.bed),
        wake: time(sleep.wake),
      } : undefined,
      workouts: Array.isArray(health.workouts) ? entries(health.workouts, (value) => {
        const workout = record(value);
        const type = string(workout?.type);
        return type ? {
          type,
          minutes: number(workout?.minutes),
          kcal: number(workout?.kcal),
          notes: string(workout?.notes),
        } : null;
      }) : undefined,
    };
  }
  return day;
}

function localStorageGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function localStorageSet(key: string, value: string): void {
  localStorage.setItem(key, value);
}
export function getPassphrase(): string | null {
  return localStorageGet(PASS_KEY);
}
export function savePassphrase(passphrase: string): void {
  localStorageSet(PASS_KEY, passphrase);
  clearDayCache();
}
export function forgetPassphrase(): void {
  try { localStorage.removeItem(PASS_KEY); } catch { /* unavailable */ }
  clearDayCache();
  clearDerivedKeys();
}
export function getLocalDays(): Day[] {
  try {
    const parsed: unknown = JSON.parse(localStorageGet(LOCAL_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.map(normalizeDay).filter((day): day is Day => !!day) : [];
  } catch {
    return [];
  }
}
export function importDays(input: unknown): number {
  const values = Array.isArray(input) ? input : [input];
  const valid = values.map(normalizeDay).filter((day): day is Day => !!day);
  if (valid.length === 0) throw new Error('No valid day objects found.');
  const byDate = new Map(getLocalDays().map((day) => [day.date, day]));
  for (const day of valid) byDate.set(day.date, day);
  localStorageSet(LOCAL_KEY, JSON.stringify([...byDate.values()]));
  return valid.length;
}
export function clearImportedDays(): void {
  try { localStorage.removeItem(LOCAL_KEY); } catch { /* unavailable */ }
}
function mergeDay(remote: Day | null, local: Day | undefined, date: string): Day {
  if (!remote) return local ?? { date };
  return local ? { ...remote, ...local, date } : remote;
}

let indexPromise: Promise<string[]> | null = null;
const dayPromises = new Map<string, Promise<Day | null>>();
const base = () => (import.meta.env?.BASE_URL ?? '/planner/') + 'data/';
export function clearDayCache(): void {
  dayPromises.clear();
  indexPromise = null;
}
export function getIndexDates(): Promise<string[]> {
  indexPromise ??= (async () => {
    try {
      const response = await fetch(base() + 'index.json');
      if (!response.ok) return [];
      const body: unknown = await response.json();
      const dates = record(body)?.dates;
      return record(body)?.v === 1 && Array.isArray(dates)
        ? [...new Set(dates.filter(isDate))].sort() : [];
    } catch {
      return [];
    }
  })();
  return indexPromise;
}
async function fetchedDay(date: string, passphrase: string): Promise<Day | null> {
  try {
    const response = await fetch(base() + `days/${date}.json.enc`);
    if (!response.ok) return null;
    const decrypted = await decryptJson(await response.json(), passphrase);
    const day = normalizeDay(decrypted);
    return day?.date === date ? day : null;
  } catch (error) {
    if (error instanceof WrongPassphraseError) throw error;
    return null;
  }
}
export async function loadDay(date: string, passphrase = getPassphrase()): Promise<Day> {
  if (!isDate(date)) throw new Error('Invalid date.');
  const dates = await getIndexDates();
  let remote: Day | null = null;
  if (passphrase && dates.includes(date)) {
    const key = JSON.stringify([date, passphrase]);
    let promise = dayPromises.get(key);
    if (!promise) {
      promise = fetchedDay(date, passphrase);
      dayPromises.set(key, promise);
    }
    remote = await promise;
  }
  return mergeDay(remote, getLocalDays().find((day) => day.date === date), date);
}
export async function verifyPassphrase(passphrase: string): Promise<'verified' | 'empty'> {
  try {
    const indexResponse = await fetch(base() + 'index.json');
    if (!indexResponse.ok) throw new Error('Index unavailable.');
    const index: unknown = await indexResponse.json();
    const rawDates = record(index)?.dates;
    if (record(index)?.v !== 1 || !Array.isArray(rawDates)) throw new Error('Invalid index.');
    const dates = [...new Set(rawDates.filter(isDate))].sort();
    for (const date of dates) {
      const response = await fetch(base() + `days/${date}.json.enc`);
      if (response.status === 404) continue;
      if (!response.ok) throw new Error('Day unavailable.');
      await decryptJson(await response.json(), passphrase);
      return 'verified';
    }
    return 'empty';
  } catch (error) {
    if (error instanceof WrongPassphraseError) throw error;
    throw new Error('Could not check planner data. Try again online.');
  }
}
