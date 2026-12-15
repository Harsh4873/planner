// Plain-language input: "dentist Tue 4pm", "pilates every mon 8am",
// "move gym to 6 pm", "add buy flowers". Deterministic, no network.

import type { DayKey } from './types.ts';
import { addDays, dayKey, parseDay } from './dates.ts';

export type Parsed =
  | {
      kind: 'add';
      title: string;
      date: DayKey | null;
      time: string | null;
      durationMin: number | null;
      /** Weekdays (0 = Sunday) for a weekly repeat. */
      repeat: number[] | null;
    }
  | { kind: 'move'; target: string; date: DayKey | null; time: string | null }
  | { kind: 'done'; target: string }
  | { kind: 'empty' };

const DAYS: Record<string, number> = {
  sun: 0, sunday: 0, sundays: 0,
  mon: 1, monday: 1, mondays: 1,
  tue: 2, tues: 2, tuesday: 2, tuesdays: 2,
  wed: 3, weds: 3, wednesday: 3, wednesdays: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, thursdays: 4,
  fri: 5, friday: 5, fridays: 5,
  sat: 6, saturday: 6, saturdays: 6,
};

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4,
  jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

const DAY_WORD = Object.keys(DAYS).sort((a, b) => b.length - a.length).join('|');
const MONTH_WORD = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

const pad = (n: number) => String(n).padStart(2, '0');

function to24(h: number, m: number, ampm: string | undefined): string | null {
  let hour = h;
  if (ampm) {
    const pm = ampm.toLowerCase().startsWith('p');
    if (hour < 1 || hour > 12) return null;
    if (pm && hour !== 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
  }
  if (hour > 23 || m > 59) return null;
  return `${pad(hour)}:${pad(m)}`;
}

/** Next date on or after `today` that falls on `weekday`. */
function upcoming(today: DayKey, weekday: number, skipToday = false): DayKey {
  const d = parseDay(today).getDay();
  let diff = (weekday - d + 7) % 7;
  if (diff === 0 && skipToday) diff = 7;
  return addDays(today, diff);
}

function tidyTitle(s: string): string {
  const t = s
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.-]+|[\s,.-]+$/g, '')
    .replace(/\b(at|on|for|from|by|the)\s*$/i, '')
    .trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

interface Extract {
  rest: string;
  date: DayKey | null;
  time: string | null;
  durationMin: number | null;
  repeat: number[] | null;
  dateGiven: boolean;
}

function extract(input: string, today: DayKey): Extract {
  let s = ` ${input} `;
  let date: DayKey | null = null;
  let time: string | null = null;
  let durationMin: number | null = null;
  let repeat: number[] | null = null;
  const cut = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = s.match(re);
    if (m && fn(m) !== false) s = s.replace(m[0], ' ');
  };

  // Repeats: "every mon and wed", "every weekday", "every day", "daily".
  cut(new RegExp(`\\b(?:every|each)\\s+((?:(?:${DAY_WORD})(?:\\s*(?:,|and|&)\\s*)?)+)\\b`, 'i'), (m) => {
    const found = m[1].toLowerCase().match(new RegExp(DAY_WORD, 'g')) ?? [];
    repeat = [...new Set(found.map((w) => DAYS[w]))].sort();
  });
  if (!repeat) cut(/\b(?:every\s+weekday|weekdays)\b/i, () => { repeat = [1, 2, 3, 4, 5]; });
  if (!repeat) cut(/\b(?:every\s+weekend|weekends)\b/i, () => { repeat = [0, 6]; });
  if (!repeat) cut(/\b(?:every\s*day|daily)\b/i, () => { repeat = [0, 1, 2, 3, 4, 5, 6]; });

  // Durations: "for 30 min", "1h", "for 2 hours", "90m".
  cut(/\b(?:for\s+)?(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/i, (m) => {
    const n = parseFloat(m[1]);
    durationMin = /^h/i.test(m[2]) ? Math.round(n * 60) : Math.round(n);
    if (!durationMin) return false;
  });

  // Time ranges: "4-5pm", "16:00-17:30", "9am to 11am".
  cut(/\b(?:at\s+|from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?\s*(?:-|–|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)\b/i, (m) => {
    const endAmpm = m[6];
    const startAmpm = m[3] ?? endAmpm;
    const start = to24(+m[1], +(m[2] ?? 0), startAmpm);
    const end = to24(+m[4], +(m[5] ?? 0), endAmpm);
    if (!start || !end) return false;
    time = start;
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    let diff = eh * 60 + em - (sh * 60 + sm);
    if (diff <= 0) diff += 720;
    durationMin = diff;
  });
  if (!time) {
    cut(/\b(?:at\s+|from\s+)?(\d{1,2}):(\d{2})\s*(?:-|–|to)\s*(\d{1,2}):(\d{2})\b/, (m) => {
      const start = to24(+m[1], +m[2], undefined);
      const end = to24(+m[3], +m[4], undefined);
      if (!start || !end) return false;
      time = start;
      const diff = +m[3] * 60 + +m[4] - (+m[1] * 60 + +m[2]);
      durationMin = diff > 0 ? diff : diff + 1440;
    });
  }

  // Single times: "4pm", "4:30 pm", "at 16:00", "noon", "midnight".
  if (!time) cut(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?=\s|$|[,.!])/i, (m) => {
    const t = to24(+m[1], +(m[2] ?? 0), m[3].replace(/\./g, ''));
    if (!t) return false;
    time = t;
  });
  if (!time) cut(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/, (m) => { time = `${pad(+m[1])}:${m[2]}`; });
  if (!time) cut(/\bat\s+(\d{1,2})\b/i, (m) => {
    const h = +m[1];
    if (h < 1 || h > 12) return false;
    // "at 4" means the afternoon for small numbers, the morning for 7 to 11.
    time = to24(h, 0, h >= 7 && h <= 11 ? 'am' : 'pm');
  });
  if (!time) cut(/\b(?:at\s+)?noon\b/i, () => { time = '12:00'; });
  if (!time) cut(/\b(?:at\s+)?midnight\b/i, () => { time = '00:00'; });

  // Dates.
  cut(/\b(today|tonight|this evening|this morning|this afternoon)\b/i, (m) => {
    date = today;
    const w = m[1].toLowerCase();
    if (!time && (w === 'tonight' || w === 'this evening')) time = '20:00';
    if (!time && w === 'this morning') time = '09:00';
    if (!time && w === 'this afternoon') time = '14:00';
  });
  if (!date) cut(/\b(?:tomorrow|tmrw|tmr)\b/i, () => { date = addDays(today, 1); });
  if (!date) cut(/\bday after tomorrow\b/i, () => { date = addDays(today, 2); });
  if (!date) cut(/\bin\s+(\d+)\s+days?\b/i, (m) => { date = addDays(today, +m[1]); });
  if (!date) cut(/\bnext\s+week\b/i, () => { date = upcoming(today, 1, true); });
  if (!date && !repeat) cut(new RegExp(`\\b(?:on\\s+)?(next\\s+|this\\s+)?(${DAY_WORD})\\b`, 'i'), (m) => {
    const wd = DAYS[m[2].toLowerCase()];
    const next = Boolean(m[1] && /next/i.test(m[1]));
    date = upcoming(today, wd, next);
  });
  if (!date) cut(new RegExp(`\\b(?:on\\s+)?(${MONTH_WORD})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), (m) => {
    date = resolveMonthDay(today, MONTHS[m[1].toLowerCase()], +m[2]);
    if (!date) return false;
  });
  if (!date) cut(new RegExp(`\\b(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_WORD})\\b`, 'i'), (m) => {
    date = resolveMonthDay(today, MONTHS[m[2].toLowerCase()], +m[1]);
    if (!date) return false;
  });
  if (!date) cut(/\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
    const year = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined;
    date = resolveMonthDay(today, +m[1] - 1, +m[2], year);
    if (!date) return false;
  });

  // A time with no day means today.
  const dateGiven = date !== null;
  if (time && !date && !repeat) date = today;

  return { rest: s, date, dateGiven, time, durationMin, repeat };
}

function resolveMonthDay(today: DayKey, month: number, day: number, year?: number): DayKey | null {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const t = parseDay(today);
  let y = year ?? t.getFullYear();
  let d = new Date(y, month, day);
  if (d.getMonth() !== month) return null;
  if (year === undefined && dayKey(d) < today) {
    y += 1;
    d = new Date(y, month, day);
  }
  return dayKey(d);
}

export function parseInput(input: string, today: DayKey = dayKey()): Parsed {
  const text = input.trim();
  if (!text) return { kind: 'empty' };

  const move = text.match(/^(?:move|shift|reschedule|push)\s+(.+?)\s+(?:to|for)\s+(.+)$/i);
  if (move) {
    const e = extract(move[2], today);
    if (e.time || e.dateGiven) return { kind: 'move', target: move[1].trim(), date: e.dateGiven ? e.date : null, time: e.time };
  }
  const done = text.match(/^(?:done|did|finished|check off|tick)\s*:?\s+(.+)$/i);
  if (done) return { kind: 'done', target: done[1].trim() };

  const stripped = text.replace(/^(?:add|remind me to|i need to|need to|todo:?|to do:?)\s+/i, '');
  const e = extract(stripped, today);
  const title = tidyTitle(e.rest);
  if (!title) return { kind: 'empty' };
  return { kind: 'add', title, date: e.date, time: e.time, durationMin: e.durationMin, repeat: e.repeat };
}

/** Find the best task or event title match for "move gym ..." style commands. */
export function bestMatch<T extends { title: string }>(target: string, list: T[]): T | null {
  const q = target.toLowerCase().trim();
  if (!q) return null;
  let best: T | null = null;
  let score = 0;
  for (const item of list) {
    const t = item.title.toLowerCase();
    let s = 0;
    if (t === q) s = 100;
    else if (t.startsWith(q)) s = 80;
    else if (t.includes(q)) s = 60;
    else {
      const words = q.split(/\s+/);
      const hits = words.filter((w) => w.length > 2 && t.includes(w)).length;
      s = hits ? 20 + (hits / words.length) * 30 : 0;
    }
    if (s > score) {
      score = s;
      best = item;
    }
  }
  return best;
}
