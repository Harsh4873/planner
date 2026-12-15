import type { DayKey, PlannerState } from '../types.ts';
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { commandInput, iconButton, pill } from '../ui.ts';
import { eventsOn, tasksOn } from '../state.ts';
import { addDays, fromMinutes, monthGrid, monthKey, monthLabel, nowHHMM, parseDay, rangeLabel, toMinutes, weekDays, weekdayShort } from '../dates.ts';
import { connectInfo, ensureRange, googleEventsOn, googleStatus } from '../connect.ts';
import { eventSheet, fmtTime, taskSheet } from '../sheets.ts';
import { runText } from './today.ts';

let cursor: DayKey | null = null;
let mode: 'week' | 'month' = 'week';
let rerender: () => void = () => undefined;

export function setWeekRerender(fn: () => void): void {
  rerender = fn;
}

const HOUR_PX = 48;

interface Block {
  key: string;
  title: string;
  start: number;
  end: number;
  color: string;
  google: boolean;
  open: () => void;
  col?: number;
  cols?: number;
}

function hue(state: PlannerState, cat: string): string {
  const c = state.categories.find((x) => x.id === cat);
  return c ? `hsl(${c.hue} 85% 68%)` : 'var(--accent)';
}

/** Side-by-side columns for overlapping blocks. */
function layout(blocks: Block[]): Block[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  let group: Block[] = [];
  let groupEnd = -1;
  const flush = () => {
    const colsEnd: number[] = [];
    for (const b of group) {
      let col = colsEnd.findIndex((end) => end <= b.start);
      if (col < 0) { col = colsEnd.length; colsEnd.push(0); }
      colsEnd[col] = b.end;
      b.col = col;
    }
    for (const b of group) b.cols = colsEnd.length;
    group = [];
  };
  for (const b of sorted) {
    if (b.start >= groupEnd && group.length) flush();
    group.push(b);
    groupEnd = Math.max(groupEnd, b.end);
  }
  if (group.length) flush();
  return sorted;
}

export function renderWeek(state: PlannerState, today: DayKey): HTMLElement {
  const at = cursor ?? today;
  const days = weekDays(at);
  const first = mode === 'week' ? days[0] : monthGrid(at)[0];
  const last = mode === 'week' ? days[6] : monthGrid(at)[41];
  ensureRange(first, addDays(last, 1));
  const status = googleStatus();
  const info = connectInfo();
  const move = (n: number) => {
    cursor = mode === 'week' ? addDays(at, n * 7) : shiftMonth(at, n);
    rerender();
  };
  const head = h('header', { class: 'view-head week-head' },
    h('div', null,
      h('p', { class: 'eyebrow' }, mode === 'week' ? 'My week' : 'My month'),
      h('h1', null, mode === 'week' ? rangeLabel(days) : monthLabel(at)),
    ),
    h('div', { class: 'row tight wrap' },
      iconButton('chevron', mode === 'week' ? 'Previous week' : 'Previous month', () => move(-1), 'flip'),
      pill('Today', () => { cursor = null; rerender(); }, 'small'),
      iconButton('chevron', mode === 'week' ? 'Next week' : 'Next month', () => move(1)),
      h('div', { class: 'seg' },
        h('button', { class: mode === 'week' ? 'on' : '', on: { click: () => { mode = 'week'; rerender(); } } }, 'Week'),
        h('button', { class: mode === 'month' ? 'on' : '', on: { click: () => { mode = 'month'; rerender(); } } }, 'Month'),
      ),
    ),
  );
  const add = h('div', { class: 'glass card week-add' },
    h('span', { class: 'orb small' }),
    commandInput('Add to your week: "dentist Tue 4pm", "pilates every mon and wed 8am"', (t) => runText(t, true, today)),
    h('span', { class: `gstate ${status}` }, icon('google'),
      status === 'on' ? (info.busy ? 'Syncing…' : 'Google on') : status === 'reconnect' ? h('a', { href: '#/me' }, 'Reconnect Google') : h('a', { href: '#/me' }, 'Connect Google')),
  );
  const legend = h('div', { class: 'chips legend' }, ...state.categories.map((c) => h('span', { class: 'chip static' }, h('span', { class: 'legend-dot', style: `background:${hue(state, c.id)}` }), c.label)),
    status === 'on' ? h('span', { class: 'chip static' }, h('span', { class: 'legend-dot g' }), 'Google') : null);

  return h('div', { class: 'view week' }, head, add, legend, mode === 'week' ? weekGrid(state, days, today) : monthView(state, at, today));
}

function shiftMonth(at: DayKey, n: number): DayKey {
  const d = parseDay(at);
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function weekGrid(state: PlannerState, days: DayKey[], today: DayKey): HTMLElement {
  const startH = Math.min(state.settings.dayStartHour, 23);
  const endH = Math.max(state.settings.dayEndHour, startH + 1);
  const hours = Array.from({ length: endH - startH + 1 }, (_, i) => startH + i);
  const height = (endH - startH + 1) * HOUR_PX;
  const top = (min: number) => ((min - startH * 60) / 60) * HOUR_PX;

  const allDay = h('div', { class: 'wk-allday' }, h('span', { class: 'wk-gutter small muted' }, 'all day'));
  const cols = h('div', { class: 'wk-cols', style: `height:${height}px` });
  const gutter = h('div', { class: 'wk-gutter-col', style: `height:${height}px` }, ...hours.map((hr) => h('span', { style: `top:${(hr - startH) * HOUR_PX}px` }, fmtTime(`${String(hr).padStart(2, '0')}:00`))));
  const headRow = h('div', { class: 'wk-headrow' }, h('span', { class: 'wk-gutter' }));

  for (const k of days) {
    const isToday = k === today;
    headRow.appendChild(h('div', { class: `wk-dayhead${isToday ? ' today' : ''}` }, h('small', null, weekdayShort(k)), h('b', null, String(parseDay(k).getDate()))));
    const blocks: Block[] = [];
    for (const e of eventsOn(state, k)) {
      blocks.push({ key: e.id, title: e.title, start: toMinutes(e.start), end: Math.max(toMinutes(e.end), toMinutes(e.start) + 15), color: hue(state, e.category), google: false, open: () => eventSheet({ local: e, day: k }) });
    }
    const gAll: HTMLElement[] = [];
    for (const g of googleEventsOn(k)) {
      if (g.allDay || !g.start || !g.end) {
        gAll.push(h('button', { class: 'allday-chip', style: `--c:${g.color}`, on: { click: () => eventSheet({ google: g, day: k }) } }, g.title));
        continue;
      }
      blocks.push({ key: g.key, title: g.title, start: toMinutes(g.start), end: Math.max(toMinutes(g.end), toMinutes(g.start) + 15), color: g.color, google: true, open: () => eventSheet({ google: g, day: k }) });
    }
    for (const t of tasksOn(state, k)) {
      if (!t.time) { gAll.push(h('button', { class: `allday-chip task${t.done ? ' done' : ''}`, on: { click: () => taskSheet(t) } }, t.title)); continue; }
      const st = toMinutes(t.time);
      blocks.push({ key: t.id, title: `${t.done ? '✓ ' : ''}${t.title}`, start: st, end: st + (t.durationMin ?? 30), color: 'var(--text-dim)', google: false, open: () => taskSheet(t) });
    }
    allDay.appendChild(h('div', { class: 'wk-allday-cell' }, ...gAll));
    const col = h('div', { class: `wk-col${isToday ? ' today' : ''}` });
    col.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('.wk-ev')) return;
      const rect = col.getBoundingClientRect();
      const min = startH * 60 + Math.floor(((ev.clientY - rect.top) / HOUR_PX) * 2) * 30;
      eventSheet({ day: k, start: fromMinutes(Math.min(min, 23 * 60)) });
    });
    for (const b of layout(blocks)) {
      const t0 = Math.max(top(b.start), 0);
      const hgt = Math.max(top(b.end) - t0, 18);
      const w = 100 / (b.cols ?? 1);
      col.appendChild(h('button', {
        class: `wk-ev${b.google ? ' google' : ''}${hgt < 34 ? ' tiny' : ''}`,
        style: `top:${t0}px;height:${hgt}px;left:calc(${w * (b.col ?? 0)}% + 2px);width:calc(${w}% - 4px);--c:${b.color}`,
        title: b.title,
        on: { click: b.open },
      }, h('b', null, b.title), hgt >= 34 ? h('small', null, `${fmtTime(fromMinutes(b.start))} – ${fmtTime(fromMinutes(b.end))}`) : null));
    }
    if (isToday) {
      const now = toMinutes(nowHHMM());
      if (now >= startH * 60 && now <= (endH + 1) * 60) col.appendChild(h('div', { class: 'now-line', style: `top:${top(now)}px` }));
    }
    cols.appendChild(col);
  }
  const body = h('div', { class: 'wk-body' }, gutter, cols);
  const grid = h('div', { class: 'glass card wk' }, headRow, allDay, h('div', { class: 'wk-scroll' }, body));
  // Start scrolled near the current hour.
  requestAnimationFrame(() => {
    const sc = grid.querySelector('.wk-scroll');
    if (sc && !sc.scrollTop) sc.scrollTop = Math.max(0, top(Math.max(toMinutes(nowHHMM()) - 90, startH * 60)));
  });
  return grid;
}

function monthView(state: PlannerState, at: DayKey, today: DayKey): HTMLElement {
  const grid = monthGrid(at);
  const mk = monthKey(at);
  return h('div', { class: 'glass card month' },
    h('div', { class: 'month-head' }, ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('span', null, d))),
    h('div', { class: 'month-grid' }, ...grid.map((k) => {
      const items = [
        ...eventsOn(state, k).map((e) => ({ t: e.start, title: e.title, c: hue(state, e.category) })),
        ...googleEventsOn(k).map((g) => ({ t: g.start ?? '00:00', title: g.title, c: g.color })),
        ...tasksOn(state, k).map((t) => ({ t: t.time ?? '99', title: t.title, c: 'var(--text-dim)' })),
      ].sort((a, b) => a.t.localeCompare(b.t));
      return h('button', {
        class: `mcell${monthKey(k) !== mk ? ' out' : ''}${k === today ? ' today' : ''}`,
        on: { click: () => { cursor = k; mode = 'week'; rerender(); } },
        'aria-label': `${k}, ${items.length} items`,
      }, h('span', { class: 'mnum' }, String(parseDay(k).getDate())),
        ...items.slice(0, 3).map((i) => h('span', { class: 'mitem', style: `--c:${i.c}` }, i.title)),
        items.length > 3 ? h('span', { class: 'mmore' }, `+${items.length - 3} more`) : null);
    })),
  );
}

export function resetWeekCursor(): void {
  cursor = null;
}

