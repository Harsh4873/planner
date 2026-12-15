// Shape of everything the planner stores. One JSON document, kept in this
// browser and (optionally) mirrored to the owner's own Google Drive app folder.

export type ThemeName = 'blue' | 'green' | 'red';
export type DayKey = string; // YYYY-MM-DD in local time
export type Slot = 'morning' | 'afternoon' | 'evening' | 'anytime';

export interface Task {
  id: string;
  title: string;
  /** Day the task belongs to. Null means "whenever" (a quick task with no day). */
  date: DayKey | null;
  /** HH:MM, or null for tasks with no time. */
  time: string | null;
  durationMin: number | null;
  /** Optional flexible window, for example "12:00-14:00". */
  window: string | null;
  done: boolean;
  doneAt: number | null;
  createdAt: number;
}

export interface Recurrence {
  /** 0 = Sunday ... 6 = Saturday. */
  weekdays: number[];
  /** First day the recurrence applies. */
  from: DayKey;
}

export interface PlannerEvent {
  id: string;
  title: string;
  date: DayKey;
  start: string; // HH:MM
  end: string; // HH:MM
  category: string;
  recurrence: Recurrence | null;
  /** Days removed from a recurring series. */
  skip: DayKey[];
}

export interface Category {
  id: string;
  label: string;
  hue: number;
}

export interface ChecklistItem {
  id: string;
  label: string;
}

export type CardType =
  | 'day'
  | 'tell'
  | 'rings'
  | 'streak'
  | 'mind'
  | 'sleep'
  | 'water'
  | 'supplements'
  | 'move'
  | 'reading'
  | 'counters'
  | 'weekdots'
  | 'quick'
  | 'checklist'
  | 'breathe'
  | 'medals'
  | 'checkin'
  | 'habitweek'
  | 'readiness'
  | 'fueling';

export interface CardConfig {
  id: string;
  type: CardType;
  title: string;
  visible: boolean;
  /** Habit items shown on the card, ticked once per day. */
  items: ChecklistItem[];
  /** Coach area this card reports to, if any. */
  area: string | null;
}

export interface Supplement {
  id: string;
  name: string;
  time: string; // HH:MM
  hue: number;
}

export interface Counter {
  id: string;
  label: string;
  /** Day the current run started. Days without = today - since. */
  since: DayKey;
  best: number;
}

export interface SleepLog {
  minutes: number;
  bed: string | null; // HH:MM
  wake: string | null; // HH:MM
}

export interface MindLog {
  energy: number | null; // 1..10
  focus: number | null;
  fatigue: number | null;
}

export interface DayLog {
  water: number; // glasses
  waterHistory: number[]; // glasses added per action, for undo
  sleep: SleepLog | null;
  mind: MindLog;
  reading: number; // pages
  steps: number;
  checks: Record<string, boolean>; // `${cardId}:${itemId}` or `${cardId}` for week dots
  supplements: Record<string, boolean>;
  breaths: number; // completed breathing rounds
}

export interface Goal {
  id: string;
  text: string;
  area: string;
  done: boolean;
}

export interface WheelArea {
  id: string;
  label: string;
  icon: string;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WeeklyCheckin {
  rating: number; // 1..5
  text: string;
  at: number;
}

export interface GoogleSettings {
  /** OAuth client ID typed in the app. The build-time value is used when this is empty. */
  clientId: string;
  /** Whether the owner connected Google on this device. */
  connected: boolean;
  calendarIds: string[];
  defaultCalendarId: string;
  syncEnabled: boolean;
  lastSyncAt: number | null;
  lastSyncedVersion: number | null;
}

export interface Settings {
  waterGoal: number; // glasses
  glassMl: number;
  bottleMl: number;
  sleepGoalMin: number; // hours
  sleepGoalMax: number; // hours
  readingGoal: number; // pages
  stepsGoal: number;
  dayStartHour: number;
  /** Show 24-hour clock times. */
  clock24: boolean;
  dayEndHour: number;
  google: GoogleSettings;
}

export interface Profile {
  name: string;
  theme: ThemeName;
}

export interface PlannerState {
  version: number;
  /** Milliseconds since epoch of the last local change. */
  updatedAt: number;
  profile: Profile;
  settings: Settings;
  tasks: Task[];
  events: PlannerEvent[];
  categories: Category[];
  cards: CardConfig[];
  supplements: Supplement[];
  counters: Counter[];
  featuredCounter: string | null;
  days: Record<DayKey, DayLog>;
  goals: Goal[];
  wheelAreas: WheelArea[];
  /** Month key (YYYY-MM) to area id to score 1..10. */
  wheel: Record<string, Record<string, number>>;
  habitOfWeek: Record<string, string>; // week key (Monday DayKey) -> habit
  checkins: Record<string, WeeklyCheckin>; // week key -> check-in
  notes: Note[];
  quickPhrases: string[];
  health: HealthState;
}

// ---- Health -----------------------------------------------------------------

/** Numbers the owner logs by hand each morning. Null means not logged. */
export interface BodyLog {
  hrv: number | null; // ms
  rhr: number | null; // resting heart rate, bpm
  battery: number | null; // 0..100, how charged the owner feels or a watch says
  sore: string[]; // body areas flagged in the physio check-in
}

export type SessionKind = 'rest' | 'easy' | 'tempo' | 'intervals' | 'long' | 'race';

export interface RunLog {
  id: string;
  date: DayKey;
  km: number;
  minutes: number;
  hr: number | null; // average heart rate
  kind: SessionKind;
  note: string;
}

/** One weekday of the running plan. */
export interface PlanDay {
  kind: SessionKind;
  km: number;
}

export interface Race {
  id: string;
  name: string;
  date: DayKey;
  km: number;
  goalMin: number | null; // goal finish time in minutes
}

export type BlockKind = 'lift' | 'mobility' | 'class' | 'cardio';

export interface TrainingBlock {
  id: string;
  title: string;
  kind: BlockKind;
  minutes: number;
  weekdays: number[]; // 0 = Sunday
  lifts: string[];
}

export interface LiftSet {
  id: string;
  date: DayKey;
  lift: string;
  kg: number;
  reps: number;
}

export interface Meal {
  id: string;
  date: DayKey;
  time: string; // HH:MM
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface HealthTargets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  weeklyKm: number;
}

export interface HealthState {
  body: Record<DayKey, BodyLog>;
  runs: RunLog[];
  /** Index 0 is Sunday, like Date.getDay(). */
  plan: PlanDay[];
  races: Race[];
  blocks: TrainingBlock[];
  sets: LiftSet[];
  meals: Meal[];
  targets: HealthTargets;
}
