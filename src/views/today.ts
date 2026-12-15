import type { CardConfig, DayKey, PlannerState, Task } from '../types.ts';
import { h, s, holdRepeat, sheet, toast, confirmSheet } from '../dom.ts';
import { icon } from '../icons.ts';
import { dots } from '../dotmatrix.ts';
import { card, checklist, coachPill, commandInput, emptyState, field, iconButton, pill, progressBar, rings, trendPill } from '../ui.ts';
import { getState, update } from '../store.ts';
import { ensureDay, eventsOn, getDay, quickTasks, tasksOn } from '../state.ts';
import {
  addPages, addSteps, addWater, applyText, carryOver, later, resetCounter, setSleep, shiftOpen, toggleCheck, toggleTask, undoWater,
} from '../actions.ts';
import {
  checklistDone, checklistTrend, counterDays, dayMedals, dayPlan, habitTotals, lastDays, MEDAL_LABELS, MEDAL_STEPS, nextMedal,
  series, sleepQuality, streak, trend, waterLitres, weekMedals, type DayMedals,
} from '../metrics.ts';
import { addDays, dayKey, formatHours, longDay, nowHHMM, spanMinutes, toMinutes, weekDays, weekStart, weekdayShort, fromMinutes } from '../dates.ts';
import { ensureRange, googleEventsOn } from '../connect.ts';
import { eventSheet, fmtTime, taskSheet } from '../sheets.ts';
import { uid } from '../defaults.ts';
import { fuelingCard, readinessCard } from './health.ts';

let today: DayKey = '';

function greeting(): string {
  const hr = new Date().getHours();
  return hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
}

export function renderToday(state: PlannerState, day: DayKey): HTMLElement {
  today = day;
  ensureRange(day, addDays(day, 1));
  const name = state.profile.name.trim();
  const grid = h('div', { class: 'grid' });
  for (const c of state.cards) {
    if (!c.visible) continue;
    const el = renderCard(state, c);
    if (el) grid.appendChild(el);
  }
  return h(
    'div',
    { class: 'view today' },
    h('header', { class: 'view-head' },
      h('div', null, h('p', { class: 'eyebrow' }, longDay(day)), h('h1', null, name ? `${greeting()}, ${name}` : greeting())),
    ),
    grid,
  );
}

function renderCard(state: PlannerState, c: CardConfig): HTMLElement | null {
  switch (c.type) {
    case 'day': return dayCard(state, c);
    case 'tell': return tellCard(state, c);
    case 'rings': return ringsCard(state, c);
    case 'streak': return streakCard(state, c);
    case 'mind': return mindCard(state, c);
    case 'sleep': return sleepCard(state, c);
    case 'water': return waterCard(state, c);
    case 'supplements': return supplementsCard(state, c);
    case 'move': return moveCard(state, c);
    case 'reading': return readingCard(state, c);
    case 'counters': return countersCard(state, c);
    case 'weekdots': return weekDotsCard(state, c);
    case 'quick': return quickCard(state, c);
    case 'checklist': return checklistCard(state, c);
    case 'breathe': return breatheCard(c);
    case 'medals': return medalsCard(state, c);
    case 'checkin': return checkinCard(state, c);
    case 'habitweek': return habitWeekCard(state, c);
    case 'readiness': return readinessCard(state, today, '', c);
    case 'fueling': return fuelingCard(state, today, c);
    default: return null;
  }
}

function habitList(state: PlannerState, c: CardConfig): HTMLElement | null {
  if (!c.items.length) return null;
  const log = getDay(state, today);
  return checklist(
    c.items.map((i) => ({ key: `${c.id}:${i.id}`, label: i.label, done: Boolean(log.checks[`${c.id}:${i.id}`]) })),
    (key) => update((st) => toggleCheck(st, today, key)),
    `${c.id}-${today}`,
  );
}

// ---- Your day -------------------------------------------------------------

type Row =
  | { kind: 'task'; time: string | null; task: Task }
  | { kind: 'event'; time: string | null; title: string; sub: string; color: string | null; open: () => void };

function slotOf(time: string | null): 'Morning' | 'Afternoon' | 'Evening' | 'Anytime' {
  if (!time) return 'Anytime';
  const m = toMinutes(time);
  return m < 720 ? 'Morning' : m < 1020 ? 'Afternoon' : 'Evening';
}

function dayCard(state: PlannerState, c: CardConfig): HTMLElement {
  const rows: Row[] = [];
  for (const t of tasksOn(state, today)) rows.push({ kind: 'task', time: t.time, task: t });
  for (const e of eventsOn(state, today)) {
    const cat = state.categories.find((x) => x.id === e.category);
    rows.push({ kind: 'event', time: e.start, title: e.title, sub: `${fmtTime(e.start)} to ${fmtTime(e.end)}${e.recurrence ? ' · weekly' : ''}`, color: cat ? `hsl(${cat.hue} 80% 70%)` : null, open: () => eventSheet({ local: e, day: today }) });
  }
  for (const g of googleEventsOn(today)) {
    rows.push({ kind: 'event', time: g.start, title: g.title, sub: g.allDay ? 'All day · Google' : `${fmtTime(g.start)} to ${fmtTime(g.end)} · Google`, color: g.color, open: () => eventSheet({ google: g, day: today }) });
  }
  rows.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));

  const open = rows.filter((r) => !(r.kind === 'task' && r.task.done));
  const done = rows.filter((r) => r.kind === 'task' && r.task.done) as Extract<Row, { kind: 'task' }>[];
  const nowM = toMinutes(nowHHMM());

  const body = h('div', { class: 'timeline' });
  if (!rows.length) body.appendChild(emptyState('Nothing planned yet', 'Tell me your day, or tap + to add a task.'));
  let lastSlot = '';
  for (const r of open) {
    const slot = slotOf(r.time);
    if (slot !== lastSlot) {
      body.appendChild(h('div', { class: 'slot' }, slot));
      lastSlot = slot;
    }
    body.appendChild(timelineRow(r, nowM));
  }
  if (done.length) {
    const det = h('details', { class: 'done-fold' }, h('summary', null, icon('chevron', 'ico fold-ico'), `Done (${done.length})`));
    for (const r of done) det.appendChild(timelineRow(r, nowM));
    body.appendChild(det);
  }
  const plan = dayPlan(state, today);
  return card(
    {
      id: c.id, title: c.title, ico: 'sunrise', cls: 'span-2 tall',
      badge: plan.total ? h('span', { class: 'muted small' }, `${plan.done} of ${plan.total} done`) : null,
      actions: [
        iconButton('plus', 'Add a task', () => taskSheet(null, { date: today })),
        pill(h('span', { class: 'row tight' }, icon('shift'), 'Shift'), () => {
          const n = shiftOpen(getState(), today, 0, nowHHMM());
          if (!n) { toast('No open timed tasks left today.'); return; }
          shiftSheet();
        }, 'small'),
      ],
    },
    body,
    h('div', { class: 'card-foot' }, h('button', { class: 'link', on: { click: () => reviewSheet() } }, icon('check'), 'Review today')),
  );
}

function timelineRow(r: Row, nowM: number): HTMLElement {
  if (r.kind === 'task') {
    const t = r.task;
    const past = t.time && !t.done && toMinutes(t.time) < nowM;
    return h('div', { class: `tl-row${t.done ? ' done' : ''}${past ? ' past' : ''}` },
      h('span', { class: 'tl-time' }, t.time ? fmtTime(t.time) : 'any'),
      h('span', { class: 'tl-dot' }),
      h('button', { class: 'tl-main', on: { click: () => taskSheet(t) } },
        h('span', { class: 'tl-title' }, t.title),
        t.durationMin || t.window ? h('span', { class: 'tl-sub' }, [t.window ? `Flexible ${t.window}` : '', t.durationMin ? `${t.durationMin} min` : ''].filter(Boolean).join(' · ')) : null,
      ),
      h('button', { class: `check${t.done ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(t.done), 'aria-label': `Done: ${t.title}`, on: { click: () => update((st) => toggleTask(st, t.id)) } }, t.done ? icon('check') : null),
    );
  }
  return h('div', { class: 'tl-row event' },
    h('span', { class: 'tl-time' }, r.time ? fmtTime(r.time) : 'all day'),
    h('span', { class: 'tl-dot', style: r.color ? `background:${r.color}` : '' }),
    h('button', { class: 'tl-main', on: { click: r.open } }, h('span', { class: 'tl-title' }, r.title), h('span', { class: 'tl-sub' }, r.sub)),
    h('span', { class: 'tl-cal' }, icon('calendar')),
  );
}

function shiftSheet(): void {
  const choose = (m: number) => {
    let n = 0;
    update((st) => { n = shiftOpen(st, today, m, nowHHMM()); });
    close();
    toast(`Moved ${n} task${n === 1 ? '' : 's'} by ${m} min`, { label: 'Undo', run: () => update((st) => { shiftOpen(st, today, -m, fromMinutes(toMinutes(nowHHMM()) + m)); }) });
  };
  const close = sheet('Shift the rest of today', h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'Running late? Move every open timed task from now on.'),
    h('div', { class: 'row wrap' }, ...[15, 30, 60, 120].map((m) => pill(m < 60 ? `+${m} min` : `+${m / 60} h`, () => choose(m)))),
  ));
}

function reviewSheet(): void {
  const st = getState();
  const plan = dayPlan(st, today);
  const habits = habitTotals(st, getDay(st, today));
  const openTasks = st.tasks.filter((t) => t.date !== null && t.date <= today && !t.done);
  const close = sheet('Review today', h('div', { class: 'stack' },
    h('div', { class: 'stat-row' },
      stat(`${plan.done}/${plan.total}`, 'tasks done'),
      stat(`${habits.done}/${habits.total}`, 'habits'),
      stat(String(getDay(st, today).water), 'glasses'),
    ),
    openTasks.length
      ? h('div', { class: 'stack' }, h('p', null, `${openTasks.length} open task${openTasks.length === 1 ? '' : 's'}:`), h('ul', { class: 'plain' }, ...openTasks.map((t) => h('li', null, t.title))),
          h('button', { class: 'pill primary', on: { click: () => { let n = 0; update((s2) => { n = carryOver(s2, today); }); close(); toast(`Moved ${n} to tomorrow`); } } }, 'Move them to tomorrow'))
      : h('p', { class: 'muted' }, 'Everything planned is done. Nice work.'),
  ));
}

function stat(value: string, label: string): HTMLElement {
  return h('div', { class: 'stat' }, h('strong', null, value), h('span', null, label));
}

// ---- Tell me your day -----------------------------------------------------

export function runText(text: string, asEvent = false, day: DayKey = today || dayKey()): void {
  const st0 = getState();
  const before = { tasks: structuredClone(st0.tasks), events: structuredClone(st0.events), runs: structuredClone(st0.health.runs) };
  let res: ReturnType<typeof applyText> = { ok: false, message: '' };
  update((st) => {
    res = applyText(st, text, day, asEvent);
    if (res.ok && !st.quickPhrases.includes(text) && text.length < 40) st.quickPhrases = [text, ...st.quickPhrases].slice(0, 6);
  });
  if (!res.ok) { toast(res.message); return; }
  toast(res.message, {
    label: 'Undo',
    run: () => update((st) => { st.tasks = before.tasks; st.events = before.events; st.health.runs = before.runs; }),
  });
}

function tellCard(state: PlannerState, c: CardConfig): HTMLElement {
  return card({ id: c.id, cls: 'tell' },
    h('div', { class: 'tell-top' },
      h('span', { class: 'orb' }),
      h('div', null, h('h3', null, c.title), h('p', { class: 'muted small' }, 'Try: "move gym to 6 pm" or "pilates every mon 8am"')),
    ),
    commandInput('Or type it here', (t) => runText(t)),
    h('div', { class: 'chips' }, ...state.quickPhrases.slice(0, 4).map((p) => h('button', { class: 'chip', on: { click: () => runText(p) } }, p))),
  );
}

// ---- Rings, streak, mind ---------------------------------------------------

function ringsCard(state: PlannerState, c: CardConfig): HTMLElement {
  const log = getDay(state, today);
  const plan = dayPlan(state, today);
  const habits = habitTotals(state, log);
  const sleepMin = log.sleep?.minutes ?? 0;
  const items = [
    { label: 'Day plan', sub: `${plan.done} of ${plan.total} done`, v: plan.pct },
    { label: 'Water', sub: `${log.water} of ${state.settings.waterGoal} glasses`, v: log.water / state.settings.waterGoal },
    { label: 'Habits', sub: `${habits.done} of ${habits.total}`, v: habits.pct },
    { label: 'Sleep', sub: log.sleep ? `${formatHours(sleepMin)} h` : 'Not logged', v: sleepMin / (state.settings.sleepGoalMin * 60) },
  ];
  return card({ id: c.id, title: c.title, ico: 'rings', cls: 'rings-card' },
    h('div', { class: 'rings-wrap' },
      rings(items.map((i) => i.v)),
      h('div', { class: 'ring-legend' }, ...items.map((i, n) => h('div', { class: 'legend-row' },
        h('span', { class: `legend-dot ring-${n}` }),
        h('span', { class: 'legend-label' }, h('b', null, i.label), h('small', null, i.sub)),
        h('span', { class: 'legend-pct' }, `${Math.round(Math.min(1, i.v) * 100)}%`),
      ))),
    ),
  );
}

function streakCard(state: PlannerState, c: CardConfig): HTMLElement {
  const n = streak(state, today);
  return card({ id: c.id, cls: 'streak-card' },
    h('div', { class: 'streak' }, h('span', { class: 'streak-label' }, icon('flame'), c.title), h('div', { class: 'streak-num' }, dots(String(n), 38), h('span', null, 'd'))),
    h('p', { class: 'muted small' }, n ? 'Days in a row with something logged.' : 'Log anything today to start a streak.'),
  );
}

function mindCard(state: PlannerState, c: CardConfig): HTMLElement {
  const log = getDay(state, today);
  const days = lastDays(today, 7);
  const metrics: { key: 'energy' | 'focus' | 'fatigue'; label: string; sub: string }[] = [
    { key: 'energy', label: 'Energy', sub: 'How charged you feel' },
    { key: 'focus', label: 'Focus', sub: 'How clear your head is' },
    { key: 'fatigue', label: 'Fatigue', sub: 'How tired you are' },
  ];
  return card({ id: c.id, title: c.title, ico: 'cloud', cls: 'span-2 mind-card', actions: [coachPill('Mind coach')] },
    h('div', { class: 'mind-grid' }, ...metrics.map((m) => {
      const v = log.mind[m.key];
      const bars = h('div', { class: 'mini-bars' }, ...days.map((k) => {
        const val = state.days[k]?.mind[m.key] ?? null;
        return h('span', { class: `mini-bar${k === today ? ' today' : ''}`, style: `--v:${val === null ? 0 : val / 10}`, title: `${weekdayShort(k)}: ${val ?? 'not logged'}` });
      }));
      const range = h('input', { type: 'range', min: 1, max: 10, step: 1, value: String(v ?? 5), class: 'range', 'aria-label': `${m.label} today, 1 to 10` });
      range.addEventListener('change', () => update((st) => {
        const d = ensureDay(st, today);
        d.mind[m.key] = Number(range.value);
      }));
      return h('div', { class: 'mind-col' },
        h('div', { class: 'mind-head' }, h('b', null, m.label), h('small', { class: 'muted' }, m.sub)),
        bars,
        h('div', { class: 'mind-val' }, v === null ? h('span', { class: 'muted big' }, '–') : dots(String(v), 30), h('small', { class: 'muted' }, '/10')),
        range,
      );
    })),
  );
}

// ---- Sleep -------------------------------------------------------------------

const GAUGE_MAX = 12 * 60;

function gauge(minutes: number, onSet: (m: number) => void, goalMin: number, goalMax: number): HTMLElement {
  const W = 300;
  const R = 120;
  const cx = W / 2;
  const cy = 140;
  const ticks: SVGElement[] = [];
  const N = 48;
  const angleFor = (m: number) => Math.PI + (Math.min(GAUGE_MAX, Math.max(0, m)) / GAUGE_MAX) * Math.PI;
  const valEl = h('div', { class: 'gauge-val' });
  const wedge = s('path', { class: 'gauge-wedge' });
  const knob = s('circle', { class: 'gauge-knob', r: 11 });
  for (let i = 0; i <= N; i += 1) {
    const a = Math.PI + (i / N) * Math.PI;
    const r1 = R - 18;
    const r2 = R;
    ticks.push(s('line', { x1: cx + r1 * Math.cos(a), y1: cy + r1 * Math.sin(a), x2: cx + r2 * Math.cos(a), y2: cy + r2 * Math.sin(a), class: 'tick', 'data-m': (i / N) * GAUGE_MAX }));
  }
  const draw = (m: number) => {
    const a = angleFor(m);
    const r = R + 6;
    wedge.setAttribute('d', `M ${cx} ${cy} L ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)} Z`);
    knob.setAttribute('cx', String(cx + (R - 9) * Math.cos(a)));
    knob.setAttribute('cy', String(cy + (R - 9) * Math.sin(a)));
    for (const t of ticks) t.classList.toggle('lit', Number(t.getAttribute('data-m')) <= m);
    valEl.replaceChildren(dots(formatHours(m), 46), h('span', { class: 'unit' }, 'h'));
  };
  const label = (text: string, m: number) => {
    const a = angleFor(m);
    return s('text', { x: cx + (R + 24) * Math.cos(a), y: cy + (R + 24) * Math.sin(a), class: 'gauge-label', 'text-anchor': 'middle', transform: `rotate(${(a * 180) / Math.PI + 90} ${cx + (R + 24) * Math.cos(a)} ${cy + (R + 24) * Math.sin(a)})` }, text);
  };
  const svg = s('svg', { viewBox: `0 0 ${W} 160`, class: 'gauge-svg', role: 'slider', 'aria-label': 'Hours slept', 'aria-valuemin': 0, 'aria-valuemax': 12, tabindex: 0 },
    wedge, ...ticks,
    label('Poor', (goalMin - 2.5) * 60), label('Fair', (goalMin - 1) * 60), label('Good', ((goalMin + goalMax) / 2) * 60 - 30), label('Great', (goalMax + 1.2) * 60),
    knob,
  );
  let current = minutes;
  draw(current);
  svg.setAttribute('aria-valuenow', String(Math.round(current / 6) / 10));
  const fromPointer = (e: PointerEvent) => {
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W - cx;
    const y = ((e.clientY - rect.top) / rect.height) * 160 - cy;
    let a = Math.atan2(y, x);
    if (a > 0) a = x < 0 ? Math.PI : 0; // below the line: clamp to the ends
    const frac = (a + Math.PI) / Math.PI;
    return Math.round((Math.max(0, Math.min(1, a < 0 ? frac : a === 0 ? 1 : 0)) * GAUGE_MAX) / 15) * 15;
  };
  let dragging = false;
  svg.addEventListener('pointerdown', (e) => {
    dragging = true;
    svg.setPointerCapture(e.pointerId);
    current = fromPointer(e);
    draw(current);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    current = fromPointer(e);
    draw(current);
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    onSet(current);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { current = Math.min(GAUGE_MAX, current + 15); onSet(current); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { current = Math.max(0, current - 15); onSet(current); }
  });
  return h('div', { class: 'gauge' }, svg, valEl);
}

function sleepCard(state: PlannerState, c: CardConfig): HTMLElement {
  const log = getDay(state, today);
  const st = state.settings;
  const mins = log.sleep?.minutes ?? 0;
  const q = log.sleep ? sleepQuality(mins, st.sleepGoalMin, st.sleepGoalMax) : null;
  const exact = h('div', { class: 'exact hidden' });
  const bed = h('input', { class: 'input', type: 'time', value: log.sleep?.bed ?? '23:00', 'aria-label': 'Went to bed' });
  const wake = h('input', { class: 'input', type: 'time', value: log.sleep?.wake ?? '07:00', 'aria-label': 'Woke up' });
  exact.append(
    h('div', { class: 'row2' }, field('Bed', bed), field('Woke', wake)),
    h('button', { class: 'pill primary small', on: { click: () => update((s2) => setSleep(s2, today, spanMinutes(bed.value, wake.value), bed.value, wake.value)) } }, 'Save times'),
  );
  return card({ id: c.id, title: c.title, ico: 'moon', cls: 'sleep-card', actions: [coachPill('Sleep coach')] },
    h('div', { class: 'row wrap tight' }, trendPill(trend(series(state, today, (d) => (d.sleep ? d.sleep.minutes : null)), st.sleepGoalMin * 60)), h('span', { class: 'muted small' }, `Goal: ${st.sleepGoalMin} to ${st.sleepGoalMax} hours`)),
    gauge(mins, (m) => update((s2) => setSleep(s2, today, m, null, null)), st.sleepGoalMin, st.sleepGoalMax),
    h('div', { class: 'row between small' },
      h('span', null, log.sleep ? `${log.sleep.bed && log.sleep.wake ? `${fmtTime(log.sleep.bed)} to ${fmtTime(log.sleep.wake)} · ` : ''}${q}` : 'Drag the dial to log last night'),
      h('button', { class: 'link', on: { click: () => exact.classList.toggle('hidden') } }, 'Exact times'),
    ),
    exact,
    habitList(state, c),
  );
}

// ---- Food & water ------------------------------------------------------------

function glass(fill: number): SVGElement {
  const f = Math.max(0, Math.min(1, fill));
  const top = 12 + (1 - f) * 96;
  return s('svg', { viewBox: '0 0 100 120', class: 'glass-svg', 'aria-hidden': 'true' },
    s('defs', null, s('clipPath', { id: 'glassClip' }, s('path', { d: 'M12 8 H88 L80 112 Q79 116 74 116 H26 Q21 116 20 112 Z' }))),
    s('rect', { x: 0, y: top, width: 100, height: 120, class: 'water-fill', 'clip-path': 'url(#glassClip)' }),
    s('path', { d: `M12 ${top} Q31 ${top - 4} 50 ${top} T88 ${top}`, class: 'water-top', 'clip-path': 'url(#glassClip)' }),
    s('path', { d: 'M12 8 H88 L80 112 Q79 116 74 116 H26 Q21 116 20 112 Z', class: 'glass-outline' }),
  );
}

function waterCard(state: PlannerState, c: CardConfig): HTMLElement {
  const log = getDay(state, today);
  const st = state.settings;
  const litres = waterLitres(log.water, st.glassMl);
  const goalL = waterLitres(st.waterGoal, st.glassMl);
  const bottleGlasses = st.bottleMl / st.glassMl;
  return card({ id: c.id, title: c.title, ico: 'drop', cls: 'water-card', actions: [coachPill('Food coach')] },
    trendPill(trend(series(state, today, (d) => d.water), st.waterGoal)),
    h('div', { class: 'water' },
      glass(log.water / st.waterGoal),
      h('div', { class: 'water-info' },
        h('div', { class: 'row tight baseline' }, dots(String(Math.round(log.water * 10) / 10), 34), h('span', null, `of ${st.waterGoal} glasses`)),
        h('span', { class: 'muted small' }, `${litres} of ${goalL} L`),
        progressBar(log.water / st.waterGoal, Math.min(12, st.waterGoal)),
        h('span', { class: 'muted small' }, `Goal: ${st.waterGoal} glasses · ${goalL} L`),
        h('div', { class: 'row wrap tight' },
          pill('+ glass', () => update((s2) => addWater(s2, today, 1)), 'small'),
          pill(`+ bottle ${st.bottleMl / 1000} L`, () => update((s2) => addWater(s2, today, bottleGlasses)), 'small'),
          log.waterHistory.length ? pill(h('span', { class: 'row tight' }, icon('later'), 'Undo'), () => update((s2) => { undoWater(s2, today); }), 'small ghost') : null,
        ),
      ),
    ),
    habitList(state, c),
  );
}

// ---- Supplements ---------------------------------------------------------------

function pillArt(hue: number): SVGElement {
  return s('svg', { viewBox: '0 0 80 60', class: 'pill-art', 'aria-hidden': 'true', style: `--h:${hue}` },
    s('circle', { cx: 22, cy: 26, r: 14, class: 'pa-a' }),
    s('circle', { cx: 34, cy: 18, r: 11, class: 'pa-b' }),
    s('rect', { x: 34, y: 20, width: 40, height: 18, rx: 9, transform: 'rotate(-35 54 29)', class: 'pa-c' }),
  );
}

function supplementsCard(state: PlannerState, c: CardConfig): HTMLElement {
  const log = getDay(state, today);
  const list = [...state.supplements].sort((a, b) => a.time.localeCompare(b.time));
  const taken = list.filter((x) => log.supplements[x.id]).length;
  return card({ id: c.id, title: c.title, ico: 'pill', cls: 'span-2 supp-card', badge: list.length ? h('span', { class: 'muted small' }, `${taken} of ${list.length} taken`) : null, actions: [iconButton('plus', 'Add supplement', () => supplementSheet())] },
    list.length
      ? h('div', { class: 'supp-row' }, ...list.map((x) => {
          const on = Boolean(log.supplements[x.id]);
          return h('div', { class: `supp${on ? ' on' : ''}` },
            h('button', { class: 'supp-toggle', 'aria-pressed': String(on), 'aria-label': `${on ? 'Taken' : 'Take'} ${x.name}`, on: { click: () => update((s2) => { const d = ensureDay(s2, today); d.supplements[x.id] = !d.supplements[x.id]; }) } }, icon(on ? 'check' : 'plus')),
            pillArt(x.hue),
            h('span', { class: 'time-chip' }, icon('clock'), fmtTime(x.time)),
            h('button', { class: 'supp-name', on: { click: () => supplementSheet(x.id) } }, x.name),
          );
        }))
      : emptyState('No supplements yet', 'Tap + to add one with the time you take it.'),
  );
}

function supplementSheet(id?: string): void {
  const st = getState();
  const cur = st.supplements.find((x) => x.id === id);
  const name = h('input', { class: 'input', value: cur?.name ?? '', placeholder: 'Vitamin D' });
  const time = h('input', { class: 'input', type: 'time', value: cur?.time ?? '09:00' });
  const hues = [30, 260, 200, 330, 140, 50];
  let hue = cur?.hue ?? hues[st.supplements.length % hues.length];
  const swatches = h('div', { class: 'row tight' });
  const drawSw = () => swatches.replaceChildren(...hues.map((x) => h('button', { type: 'button', class: `swatch${x === hue ? ' on' : ''}`, style: `--h:${x}`, 'aria-label': `Color ${x}`, on: { click: () => { hue = x; drawSw(); } } })));
  drawSw();
  const close = sheet(cur ? 'Edit supplement' : 'Add supplement', h('form', { class: 'stack', on: { submit: (e: SubmitEvent) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    update((s2) => {
      if (cur) Object.assign(s2.supplements.find((x) => x.id === cur.id)!, { name: name.value.trim(), time: time.value || '09:00', hue });
      else s2.supplements.push({ id: uid('sup'), name: name.value.trim(), time: time.value || '09:00', hue });
    });
    close();
  } } },
    field('Name', name), field('Time', time), field('Color', swatches),
    h('div', { class: 'row end' },
      cur ? h('button', { type: 'button', class: 'pill danger', on: { click: () => { update((s2) => { s2.supplements = s2.supplements.filter((x) => x.id !== cur.id); }); close(); } } }, 'Remove') : null,
      h('span', { class: 'grow' }), h('button', { class: 'pill primary', type: 'submit' }, 'Save')),
  ));
}

// ---- Move, reading -------------------------------------------------------------

function moveCard(state: PlannerState, c: CardConfig): HTMLElement {
  const log = getDay(state, today);
  const goal = state.settings.stepsGoal;
  return card({ id: c.id, title: c.title, ico: 'run', cls: 'move-card', actions: [coachPill('Fitness coach')] },
    trendPill(trend(series(state, today, (d) => (d.steps ? d.steps : null)), goal)),
    h('div', { class: 'big-num' }, dots(log.steps.toLocaleString('en-US'), 40), h('span', { class: 'muted small' }, `of ${goal.toLocaleString('en-US')} steps`)),
    progressBar(log.steps / goal),
    h('div', { class: 'row wrap tight' },
      pill('−1,000', () => update((s2) => addSteps(s2, today, -1000)), 'small ghost'),
      pill('tap +1,000', () => update((s2) => addSteps(s2, today, 1000)), 'small'),
      pill('Set', () => {
        const inp = h('input', { class: 'input', type: 'number', min: 0, step: 100, value: String(log.steps) });
        const close = sheet('Steps today', h('form', { class: 'stack', on: { submit: (e: SubmitEvent) => { e.preventDefault(); update((s2) => { const d = ensureDay(s2, today); d.steps = Math.max(0, Math.round(Number(inp.value) || 0)); }); close(); } } },
          field('Steps', inp, 'From your phone or watch'), h('button', { class: 'pill primary', type: 'submit' }, 'Save')));
      }, 'small ghost'),
    ),
    habitList(state, c),
  );
}

function readingCard(state: PlannerState, c: CardConfig): HTMLElement {
  const log = getDay(state, today);
  const goal = state.settings.readingGoal;
  const minus = h('button', { class: 'round-btn', 'aria-label': 'One page less' }, icon('minus'));
  const plus = h('button', { class: 'round-btn solid', 'aria-label': 'One page more' }, icon('plus'));
  const numEl = h('div', { class: 'read-num' }, dots(String(log.reading), 46), h('span', { class: 'muted small' }, 'pages today'));
  const bar = progressBar(log.reading / goal);
  // While holding, count locally and save once on release so the card stays put.
  let pages = log.reading;
  let dirty = false;
  const bump = (n: number) => {
    pages = Math.max(0, pages + n);
    dirty = true;
    numEl.replaceChildren(dots(String(pages), 46), h('span', { class: 'muted small' }, 'pages today'));
    (bar.firstElementChild as HTMLElement).style.width = `${Math.min(1, pages / goal) * 100}%`;
  };
  const commit = () => {
    if (!dirty) return;
    dirty = false;
    const delta = pages - getDay(getState(), today).reading;
    if (delta) update((s2) => addPages(s2, today, delta));
  };
  holdRepeat(plus, () => bump(1));
  holdRepeat(minus, () => bump(-1));
  for (const b of [plus, minus]) {
    b.addEventListener('pointerup', () => setTimeout(commit, 0));
    b.addEventListener('keyup', () => setTimeout(commit, 0));
    b.addEventListener('pointerleave', () => setTimeout(commit, 0));
  }
  return card({ id: c.id, title: c.title, ico: 'book', cls: 'reading-card' },
    h('div', { class: 'read-row' }, minus, numEl, plus),
    bar,
    h('span', { class: 'muted small' }, `Goal ${goal} pages · hold + to speed up`),
  );
}

// ---- Counters, week dots ---------------------------------------------------------

function countersCard(state: PlannerState, c: CardConfig): HTMLElement {
  const featured = state.counters.find((x) => x.id === state.featuredCounter) ?? state.counters[0];
  if (!featured) {
    return card({ id: c.id, title: c.title, ico: 'leaf', actions: [iconButton('plus', 'Add counter', () => counterSheet())] }, emptyState('Nothing tracked', 'Tap + to count days without something.'));
  }
  const days = counterDays(featured, today);
  const next = nextMedal(days);
  const marks = MEDAL_STEPS.slice(0, 6);
  return card({ id: c.id, cls: 'counter-card', actions: [] },
    h('div', { class: 'row between' },
      h('div', { class: 'counter-big' }, dots(String(days), 56), h('div', null, h('b', null, `day${days === 1 ? '' : 's'} ${featured.label.toLowerCase()}`), h('small', { class: 'muted' }, next ? `Next medal at ${next} days` : 'Every medal earned'))),
      h('div', { class: 'medal-badge' }, icon('medal'), h('small', null, `best ${Math.max(featured.best, days)}d`)),
    ),
    h('div', { class: 'milestones' }, ...marks.map((m) => h('div', { class: `ms${days >= m ? ' on' : ''}` }, h('span'), h('small', null, `${m}d`)))),
    h('div', { class: 'counter-list' }, ...state.counters.map((x) => h('div', { class: `counter-row${x.id === featured.id ? ' active' : ''}` },
      h('button', { class: 'counter-name', on: { click: () => update((s2) => { s2.featuredCounter = x.id; }, { touch: false }) } }, x.label),
      h('span', { class: 'counter-days' }, String(counterDays(x, today))),
      h('button', { class: 'link small', on: { click: () => confirmSheet(`Reset ${x.label}?`, `This starts the count again from today. Your best (${Math.max(x.best, counterDays(x, today))} days) is kept.`, 'Reset', () => update((s2) => resetCounter(s2, x.id, today)), true) } }, 'Reset'),
    ))),
    h('button', { class: 'link small', on: { click: () => counterSheet() } }, icon('plus'), 'Something else'),
  );
}

function counterSheet(): void {
  const label = h('input', { class: 'input', placeholder: 'No smoking' });
  const since = h('input', { class: 'input', type: 'date', value: today });
  const close = sheet('Count days without…', h('form', { class: 'stack', on: { submit: (e: SubmitEvent) => {
    e.preventDefault();
    if (!label.value.trim()) return;
    update((s2) => {
      const id = uid('ctr');
      s2.counters.push({ id, label: label.value.trim(), since: since.value || today, best: 0 });
      s2.featuredCounter = id;
    });
    close();
  } } }, field('You name it', label), field('Since', since), h('button', { class: 'pill primary', type: 'submit' }, 'Start counting')));
}

function weekTicks(state: PlannerState, key: string): HTMLElement {
  const days = weekDays(today);
  return h('div', { class: 'week-dots' }, ...days.map((k) => {
    const on = Boolean(state.days[k]?.checks[key]);
    const future = k > today;
    return h('button', {
      class: `wd${on ? ' on' : ''}${k === today ? ' today' : ''}`, disabled: future, 'aria-pressed': String(on), 'aria-label': `${weekdayShort(k)} ${on ? 'done' : 'not done'}`,
      on: { click: () => update((s2) => toggleCheck(s2, k, key)) },
    }, h('span', { class: 'wd-dot' }, on ? icon('check') : null), h('small', null, weekdayShort(k)[0]));
  }));
}

function weekDotsCard(state: PlannerState, c: CardConfig): HTMLElement {
  const count = weekDays(today).filter((k) => state.days[k]?.checks[c.id]).length;
  return card({ id: c.id, title: c.title, ico: 'dumbbell', cls: 'weekdots-card' },
    h('div', { class: 'row tight baseline' }, dots(String(count), 30), h('span', { class: 'muted' }, '/ 7 days this week')),
    weekTicks(state, c.id),
    h('span', { class: 'muted small' }, 'Tap a day to fill it'),
  );
}

// ---- Quick tasks ------------------------------------------------------------------

function quickCard(state: PlannerState, c: CardConfig): HTMLElement {
  const list = quickTasks(state);
  const open = list.filter((t) => !t.done);
  const done = list.filter((t) => t.done);
  const add = commandInput('Add a quick task', (t) => {
    let res: ReturnType<typeof applyText> | null = null;
    update((s2) => { res = applyText(s2, t.match(/^(add|buy|call|email|text|pay|book|order)\b/i) ? t : `add ${t}`, today); });
    if (res) toast((res as ReturnType<typeof applyText>).message);
  }, 'small');
  const rows = open.map((t) => swipeRow(t));
  const det = done.length ? h('details', { class: 'done-fold' }, h('summary', null, icon('chevron', 'ico fold-ico'), `Done (${done.length})`),
    ...done.map((t) => h('div', { class: 'quick-row done' },
      h('button', { class: 'check on', role: 'checkbox', 'aria-checked': 'true', 'aria-label': `Not done: ${t.title}`, on: { click: () => update((s2) => toggleTask(s2, t.id)) } }, icon('check')),
      h('span', { class: 'grow' }, t.title),
      h('button', { class: 'icon-btn small', 'aria-label': `Delete ${t.title}`, on: { click: () => update((s2) => { s2.tasks = s2.tasks.filter((x) => x.id !== t.id); }) } }, icon('trash')),
    ))) : null;
  return card({ id: c.id, title: c.title, ico: 'bolt', cls: 'span-2 quick-card', badge: h('span', { class: 'muted small hide-sm' }, 'swipe right for done, left for later') },
    open.length ? h('div', { class: 'quick-list' }, ...rows) : emptyState('All clear', 'Things without a time land here. Say "add buy flowers".'),
    det,
    add,
  );
}

function swipeRow(t: Task): HTMLElement {
  const row = h('div', { class: 'quick-row' },
    h('button', { class: 'check', role: 'checkbox', 'aria-checked': 'false', 'aria-label': `Done: ${t.title}`, on: { click: () => update((s2) => toggleTask(s2, t.id)) } }),
    h('button', { class: 'quick-title', on: { click: () => taskSheet(t) } }, t.title),
    h('button', { class: 'pill small ghost', on: { click: () => { update((s2) => later(s2, t.id, today)); toast(`${t.title} moved to tomorrow`); } } }, icon('later'), 'Later'),
  );
  let x0 = 0;
  let dx = 0;
  let active = false;
  row.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    active = true;
    x0 = e.clientX;
    dx = 0;
    row.setPointerCapture(e.pointerId);
  });
  row.addEventListener('pointermove', (e) => {
    if (!active) return;
    dx = e.clientX - x0;
    row.style.transform = `translateX(${dx}px)`;
    row.classList.toggle('to-done', dx > 60);
    row.classList.toggle('to-later', dx < -60);
  });
  const end = () => {
    if (!active) return;
    active = false;
    row.style.transform = '';
    if (dx > 80) update((s2) => toggleTask(s2, t.id));
    else if (dx < -80) { update((s2) => later(s2, t.id, today)); toast(`${t.title} moved to tomorrow`); }
    row.classList.remove('to-done', 'to-later');
  };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', end);
  return row;
}

// ---- Habit checklists -------------------------------------------------------------

function checklistCard(state: PlannerState, c: CardConfig): HTMLElement {
  const log = getDay(state, today);
  const doneN = checklistDone(c, log);
  const all = c.items.length > 0 && doneN === c.items.length;
  const ico = c.id === 'people' ? 'heart' : c.id === 'calm' ? 'cloud' : c.id === 'content' ? 'pen' : 'check';
  return card({ id: c.id, title: c.title, ico, cls: 'list-card', actions: c.area ? [coachPill('Coach')] : [] },
    h('div', { class: 'row wrap tight' }, trendPill(checklistTrend(state, c, today)), all ? h('span', { class: 'good-note' }, icon('check'), 'Done for today. You\'re getting there.') : null),
    c.items.length ? habitList(state, c) : emptyState('No habits yet', 'Add some in Edit.'),
  );
}

// ---- Breathe ---------------------------------------------------------------------

let breathTimer: ReturnType<typeof setTimeout> | null = null;

function breatheCard(c: CardConfig): HTMLElement {
  const log = getDay(getState(), today);
  const circle = h('div', { class: 'breath-circle' }, h('span', { class: 'breath-text' }, 'Tap to start'));
  const phases = [
    { name: 'Breathe in', cls: 'in', s: 4 },
    { name: 'Hold', cls: 'hold', s: 4 },
    { name: 'Breathe out', cls: 'out', s: 4 },
    { name: 'Hold', cls: 'hold-out', s: 4 },
  ];
  let running = false;
  const stop = () => {
    running = false;
    if (breathTimer) clearTimeout(breathTimer);
    circle.className = 'breath-circle';
    circle.firstElementChild!.textContent = 'Tap to start';
  };
  const runRound = (round: number, idx: number) => {
    if (!running) return;
    if (idx === phases.length) {
      update((s2) => { const d = ensureDay(s2, today); d.breaths += 1; }, { silent: true });
      if (round >= 4) {
        stop();
        update(() => undefined);
        toast('Four rounds done. Nice.');
        return;
      }
      runRound(round + 1, 0);
      return;
    }
    const p = phases[idx];
    circle.className = `breath-circle ${p.cls}`;
    circle.style.setProperty('--dur', `${p.s}s`);
    circle.firstElementChild!.textContent = `${p.name} · ${round}/4`;
    breathTimer = setTimeout(() => runRound(round, idx + 1), p.s * 1000);
  };
  circle.addEventListener('click', () => {
    if (running) { stop(); return; }
    running = true;
    runRound(1, 0);
  });
  return card({ id: c.id, title: c.title, ico: 'wind', cls: 'breathe-card' },
    circle,
    h('span', { class: 'muted small' }, `Box breathing, 4 rounds · ${log.breaths} round${log.breaths === 1 ? '' : 's'} today`),
  );
}

// ---- Medals, check-in, habit of the week -------------------------------------------

const MEDAL_ICON: Record<keyof DayMedals, string> = { water: 'drop', sleep: 'moon', reading: 'book', steps: 'run', plan: 'check' };

function medalsCard(state: PlannerState, c: CardConfig): HTMLElement {
  const week = weekMedals(state, today);
  const todayM = dayMedals(state, today);
  const keys = Object.keys(week) as (keyof DayMedals)[];
  const next = keys.find((k) => !todayM[k]);
  return card({ id: c.id, title: c.title, ico: 'medal', cls: 'medals-card' },
    h('div', { class: 'medals' }, ...keys.map((k) => h('div', { class: `medal${week[k] ? ' on' : ''}`, title: `${MEDAL_LABELS[k].label}: ${week[k]} day${week[k] === 1 ? '' : 's'} this week` },
      h('span', { class: 'medal-orb' }, icon(MEDAL_ICON[k]), week[k] > 1 ? h('b', null, String(week[k])) : null), h('small', null, MEDAL_LABELS[k].label)))),
    h('p', { class: 'small' }, next ? `Next up: ${MEDAL_LABELS[next].next}` : 'Every medal earned today.'),
    h('button', { class: 'link small', on: { click: () => medalsSheet() } }, 'My medals', icon('chevron')),
  );
}

function medalsSheet(): void {
  const st = getState();
  const days = weekDays(today);
  const keys = Object.keys(MEDAL_LABELS) as (keyof DayMedals)[];
  sheet('Medals this week', h('div', { class: 'medal-table' },
    h('div', { class: 'mt-row head' }, h('span'), ...days.map((k) => h('span', null, weekdayShort(k)))),
    ...keys.map((m) => h('div', { class: 'mt-row' }, h('span', null, MEDAL_LABELS[m].label), ...days.map((k) => h('span', { class: k <= today && dayMedals(st, k)[m] ? 'mt-on' : 'mt-off' }, k <= today && dayMedals(st, k)[m] ? icon('medal') : '·')))),
  ), { wide: true });
}

function checkinCard(state: PlannerState, c: CardConfig): HTMLElement {
  const wk = weekStart(today);
  const cur = state.checkins[wk];
  const all = Object.entries(state.checkins).sort(([a], [b]) => a.localeCompare(b));
  const prev = all.filter(([k]) => k < wk).pop();
  let rating = cur?.rating ?? 0;
  const stars = h('div', { class: 'rating' });
  const drawStars = () => stars.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h('button', { class: `rate${n <= rating ? ' on' : ''}`, 'aria-label': `${n} of 5`, on: { click: () => { rating = n; drawStars(); } } }, String(n))));
  drawStars();
  const text = h('input', { class: 'cmd-input', placeholder: 'How was your week?', value: cur?.text ?? '' });
  const save = () => {
    if (!rating) { toast('Pick a number from 1 to 5 first.'); return; }
    update((s2) => { s2.checkins[wk] = { rating, text: text.value.trim(), at: Date.now() }; });
    toast('Week saved');
  };
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  const talk = all.length >= 2 && prev && cur
    ? `Last week ${prev[1].rating}/5, this week ${cur.rating}/5. ${cur.rating > prev[1].rating ? 'Better.' : cur.rating < prev[1].rating ? 'A harder one.' : 'Steady.'}`
    : `Your weeks start to talk after 2 check-ins.${all.length ? ` You have ${all.length}.` : ''}`;
  return card({ id: c.id, cls: 'checkin-card' },
    h('p', { class: 'checkin-talk' }, talk),
    stars,
    h('div', { class: 'cmd' }, text, h('button', { class: 'cmd-send', 'aria-label': 'Save week', on: { click: save } }, icon('send'))),
  );
}

function habitWeekCard(state: PlannerState, c: CardConfig): HTMLElement {
  const wk = weekStart(today);
  const habit = state.habitOfWeek[wk] ?? '';
  const inp = h('input', { class: 'input ghost-input', placeholder: 'Pick one habit for this week', value: habit, 'aria-label': 'Habit of the week' });
  inp.addEventListener('change', () => update((s2) => { s2.habitOfWeek[wk] = inp.value.trim(); }));
  return card({ id: c.id, title: c.title, ico: 'leaf', cls: 'habitweek-card' },
    inp,
    habit ? weekTicks(state, `habitweek:${wk}`) : h('span', { class: 'muted small' }, 'Type a habit, then tick the days you do it.'),
  );
}
