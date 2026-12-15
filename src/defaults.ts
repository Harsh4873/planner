import type { CardConfig, Category, PlannerState, WheelArea, HealthState } from './types.ts';
import { dayKey } from './dates.ts';

export const STATE_VERSION = 1;

let counter = 0;
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1_000_000;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rand}`;
}

const items = (prefix: string, labels: string[]) =>
  labels.map((label, i) => ({ id: `${prefix}${i + 1}`, label }));

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'work', label: 'Work', hue: 215 },
  { id: 'family', label: 'Family', hue: 30 },
  { id: 'social', label: 'Social', hue: 280 },
  { id: 'goals', label: 'Goals', hue: 150 },
  { id: 'me', label: 'Me', hue: 190 },
];

export const DEFAULT_WHEEL: WheelArea[] = [
  { id: 'body', label: 'Body', icon: 'dumbbell' },
  { id: 'mind', label: 'Mind', icon: 'sparkle' },
  { id: 'money', label: 'Money', icon: 'wallet' },
  { id: 'love', label: 'Love', icon: 'heart' },
  { id: 'family', label: 'Family', icon: 'home' },
  { id: 'work', label: 'Work', icon: 'briefcase' },
  { id: 'growth', label: 'Growth', icon: 'book' },
  { id: 'fun', label: 'Fun', icon: 'sun' },
];

export function defaultCards(): CardConfig[] {
  const card = (
    id: string,
    type: CardConfig['type'],
    title: string,
    area: string | null = null,
    list: { id: string; label: string }[] = [],
  ): CardConfig => ({ id, type, title, visible: true, items: list, area });
  return [
    card('day', 'day', 'Your day'),
    card('tell', 'tell', 'Tell me your day'),
    card('rings', 'rings', 'Day rings'),
    card('streak', 'streak', 'Streak'),
    card('mind', 'mind', 'My mind today', 'mind'),
    card('counters', 'counters', 'Days without', 'body'),
    card('weekdots', 'weekdots', 'Gym', 'body'),
    card('supplements', 'supplements', 'Supplements', 'body'),
    card('quick', 'quick', 'Quick tasks'),
    card('people', 'checklist', 'People I love', 'love', items('p', ['Call someone I love', 'Quality time', 'Send a kind message'])),
    card('sleep', 'sleep', 'Sleep', 'body', items('s', ['No caffeine after 2 pm', 'Same wake-up time', 'No phone 30 min before bed'])),
    card('water', 'water', 'Food & water', 'body', items('w', ['Veggies with lunch', 'Protein with every meal', '2 litres of water'])),
    card('move', 'move', 'Move my body', 'body', items('m', ['Quick workout', 'Stretch 10 min'])),
    card('reading', 'reading', 'Reading', 'growth'),
    card('calm', 'checklist', 'Calm mind', 'mind', items('c', ['Screen time under 2 hours', 'No social media before 10 am', 'Journal 5 min'])),
    card('content', 'checklist', 'Content & blog', 'work', items('b', ['Draft one post', 'Edit one reel'])),
    card('breathe', 'breathe', 'Breathe', 'mind'),
    card('medals', 'medals', 'Medals this week'),
    card('checkin', 'checkin', 'How was your week?'),
    card('habitweek', 'habitweek', 'Habit of the week', 'growth'),
    card('readiness', 'readiness', 'Readiness', 'body'),
    card('fueling', 'fueling', 'Daily fueling', 'body'),
  ];
}

export function defaultState(now: Date = new Date()): PlannerState {
  const today = dayKey(now);
  return {
    version: STATE_VERSION,
    updatedAt: now.getTime(),
    profile: { name: '', theme: 'blue' },
    settings: {
      waterGoal: 6,
      glassMl: 250,
      bottleMl: 500,
      sleepGoalMin: 7,
      sleepGoalMax: 9,
      readingGoal: 20,
      stepsGoal: 8000,
      dayStartHour: 6,
      clock24: false,
      dayEndHour: 23,
      google: {
        clientId: '',
        connected: false,
        calendarIds: ['primary'],
        defaultCalendarId: 'primary',
        syncEnabled: false,
        lastSyncAt: null,
        lastSyncedVersion: null,
      },
    },
    tasks: [],
    events: [],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    cards: defaultCards(),
    supplements: [
      { id: 'sup1', name: 'Vitamin D', time: '09:00', hue: 30 },
      { id: 'sup2', name: 'Magnesium', time: '21:30', hue: 260 },
      { id: 'sup3', name: 'Omega-3', time: '13:00', hue: 200 },
    ],
    counters: [
      { id: 'ctr1', label: 'Sugar-free', since: today, best: 0 },
      { id: 'ctr2', label: 'No scrolling at night', since: today, best: 0 },
    ],
    featuredCounter: 'ctr1',
    days: {},
    goals: [],
    wheelAreas: DEFAULT_WHEEL.map((a) => ({ ...a })),
    wheel: {},
    habitOfWeek: {},
    checkins: {},
    notes: [],
    quickPhrases: ['dentist Tue 4pm', 'gym tomorrow 7am', 'pilates every mon 8am', 'add buy flowers'],
    health: defaultHealth(),
  };
}

/** Starter plan and targets for the owner to change. No logged data. */
export function defaultHealth(): HealthState {
  return {
    body: {},
    runs: [],
    plan: [
      { kind: 'long', km: 12 }, // Sun
      { kind: 'rest', km: 0 },
      { kind: 'easy', km: 6 },
      { kind: 'tempo', km: 8 },
      { kind: 'rest', km: 0 },
      { kind: 'easy', km: 5 },
      { kind: 'rest', km: 0 }, // Sat
    ],
    races: [],
    blocks: [
      { id: 'blk1', title: 'Upper body', kind: 'lift', minutes: 45, weekdays: [1, 4], lifts: ['Overhead press', 'Pull-ups', 'One-arm DB row'] },
      { id: 'blk2', title: 'Lower body', kind: 'lift', minutes: 45, weekdays: [2, 5], lifts: ['Squat', 'Romanian deadlift', 'Split squat'] },
      { id: 'blk3', title: 'Mobility, hips and T-spine', kind: 'mobility', minutes: 10, weekdays: [0, 1, 2, 3, 4, 5, 6], lifts: [] },
    ],
    sets: [],
    meals: [],
    targets: { kcal: 2200, protein: 140, carbs: 250, fat: 70, weeklyKm: 30 },
  };
}
