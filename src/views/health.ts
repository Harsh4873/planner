// Health: Overview, Body, Running, Training and Fueling, from what the owner logs.
import type { BlockKind, CardConfig, DayKey, PlannerState, SessionKind, TrainingBlock } from '../types.ts';
import { h, s, sheet, toast, confirmSheet } from '../dom.ts';
import { icon } from '../icons.ts';
import { dots } from '../dotmatrix.ts';
import { card, checkRow, emptyState, field, iconButton, pill, progressBar, rings } from '../ui.ts';
import { getState, update } from '../store.ts';
import { getDay } from '../state.ts';
import { addWater, toggleCheck } from '../actions.ts';
import { uid } from '../defaults.ts';
import { addDays, daysBetween, formatHours, longDay, monthDay, nowHHMM, parseDay, weekdayShort } from '../dates.ts';
import { waterLitres } from '../metrics.ts';
import {
  baseline,
  blocksOn,
  bodyOn,
  durationLabel,
  ensureBody,
  fuelOn,
  headline,
  hrvStatus,
  KIND_LABEL,
  kcalFromMacros,
  liftSummary,
  nextRace,
  paceLabel,
  plannedKm,
  projectFinish,
  readiness,
  runsOn,
  runWeekStreak,
  sleepScore,
  SORE_AREAS,
  trainingLoad,
  weekKm,
} from '../health.ts';

type Tab = 'overview' | 'body' | 'running' | 'training' | 'fueling';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'body', label: 'Body' },
  { id: 'running', label: 'Running' },
  { id: 'training', label: 'Training' },
  { id: 'fueling', label: 'Fueling' },
];

let rerender: () => void = () => undefined;
export function setHealthRerender(fn: () => void): void {
  rerender = fn;
}

function currentTab(): Tab {
  const sub = location.hash.replace(/^#\/?/, '').split('/')[1] as Tab | undefined;
  return TABS.some((t) => t.id === sub) ? sub! : 'overview';
}

export function renderHealth(state: PlannerState, today: DayKey): HTMLElement {
  const tab = currentTab();
  const tabs = h('div', { class: 'seg big health-tabs', role: 'tablist' }, ...TABS.map((t) =>
    h('a', { class: tab === t.id ? 'on' : '', href: `#/health/${t.id}`, role: 'tab', 'aria-selected': String(tab === t.id) }, t.label)));
  const body =
    tab === 'body' ? bodyTab(state, today)
      : tab === 'running' ? runningTab(state, today)
        : tab === 'training' ? trainingTab(state, today)
          : tab === 'fueling' ? fuelingTab(state, today)
            : overviewTab(state, today);
  return h('div', { class: `view health health-${tab}` }, tabs, body);
}

// ---- small pieces -------------------------------------------------------------

const fmtKm = (km: number) => (Math.round(km * 10) / 10).toString();

function numberInput(label: string, value: number | null, onCommit: (v: number | null) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
  const el = h('input', { class: 'input num', type: 'number', inputmode: 'decimal', value: value === null ? '' : String(value), 'aria-label': label, ...attrs });
  el.addEventListener('change', () => {
    const raw = el.value.trim();
    const v = raw === '' ? null : Number(raw);
    onCommit(v === null || Number.isFinite(v) ? v : null);
  });
  return el;
}

function tile(label: string, value: string, sub: string, tone = ''): HTMLElement {
  return h('div', { class: `htile ${tone}` }, h('span', { class: 'htile-label' }, label), h('strong', null, value), h('span', { class: 'htile-sub' }, sub));
}

function bars(values: (number | null)[], labels: string[], todayIndex: number, unit = ''): HTMLElement {
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  return h('div', { class: 'hbars' }, ...values.map((v, i) =>
    h('div', { class: `hbar-col${i === todayIndex ? ' today' : ''}`, title: v === null ? `${labels[i]}: not logged` : `${labels[i]}: ${v}${unit}` },
      h('span', { class: `hbar${v === null ? ' none' : ''}`, style: `--v:${(v ?? 0) / max}` }),
      h('span', { class: 'hbar-label' }, labels[i]))));
}

function semiGauge(value: number | null, label: string): SVGElement {
  const r = 52;
  const len = Math.PI * r;
  const v = value === null ? 0 : Math.max(0, Math.min(1, value / 100));
  return s('svg', { viewBox: '0 0 128 74', class: 'semi', role: 'img', 'aria-label': label },
    s('path', { d: `M12 66 A${r} ${r} 0 0 1 116 66`, class: 'semi-bg', fill: 'none', 'stroke-width': 9, 'stroke-linecap': 'round' }),
    v > 0 ? s('path', { d: `M12 66 A${r} ${r} 0 0 1 116 66`, class: 'semi-fg', fill: 'none', 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-dasharray': `${len * v} ${len}` }) : null,
  );
}

// ---- Overview -------------------------------------------------------------------

function overviewTab(state: PlannerState, today: DayKey): HTMLElement {
  const head = headline(state, today);
  return h('div', { class: 'stack' },
    h('header', { class: 'health-hero' },
      h('p', { class: 'eyebrow' }, longDay(today)),
      h('h1', null, head.title),
      h('p', { class: 'serif-sub' }, head.sub),
    ),
    h('div', { class: 'grid' },
      readinessCard(state, today, 'span-2'),
      volumeCard(state, today),
      latestRunCard(state, today),
      fuelingCard(state, today),
      teamCard(state, today),
    ),
  );
}

/** Readiness, also used as a Today card. */
export function readinessCard(state: PlannerState, today: DayKey, cls = '', c?: CardConfig): HTMLElement {
  const r = readiness(state, today);
  const b = bodyOn(state, today);
  const sl = getDay(state, today).sleep;
  const hrvBase = baseline(state, today, (x) => x.hrv);
  return card({ id: c?.id, title: c?.title ?? 'Readiness', ico: 'heart', cls: `readiness-card accent-card ${cls}`, actions: [h('a', { class: 'link small', href: '#/health/body' }, 'Log body')] },
    h('div', { class: 'ready-row' },
      h('div', null,
        r.score === null ? h('div', { class: 'big-num' }, h('span', { class: 'huge dim' }, '–'), h('span', { class: 'unit' }, 'of 100')) : h('div', { class: 'big-num' }, dots(String(r.score), 40), h('span', { class: 'unit' }, 'of 100')),
        h('p', { class: 'muted small' }, r.score === null ? `Log ${r.missing.slice(0, 2).join(' and ')} to see it.` : `${r.label} · ${r.parts.map((p) => p.label).join(', ')}`),
      ),
      semiGauge(r.score, `Readiness ${r.score ?? 'not known'}`),
    ),
    h('div', { class: 'chips' },
      h('span', { class: 'chip static' }, `HRV ${b.hrv ?? '–'}${b.hrv !== null ? ' ms' : ''}${hrvBase !== null && b.hrv !== null ? ` · ${hrvStatus(b.hrv, hrvBase)}` : ''}`),
      h('span', { class: 'chip static' }, `Sleep ${sl ? formatHours(sl.minutes) + ' h' : '–'}`),
      h('span', { class: 'chip static' }, `Battery ${b.battery ?? '–'}`),
    ),
  );
}

function volumeCard(state: PlannerState, today: DayKey): HTMLElement {
  const w = weekKm(state, today);
  const goal = state.health.targets.weeklyKm || plannedKm(state);
  const idx = w.days.indexOf(today);
  return card({ title: 'Weekly volume', ico: 'run', cls: 'volume-card', actions: [h('a', { class: 'link small', href: '#/health/running' }, 'Plan')] },
    h('div', { class: 'big-num' }, dots(fmtKm(w.total), 34), h('span', { class: 'unit' }, 'km')),
    h('span', { class: 'muted small' }, goal ? `of ${goal} km · ${Math.round((w.total / goal) * 100)}%` : 'Set a weekly goal in Running'),
    bars(w.km.map((k, i) => (w.days[i] > today ? null : k)), w.days.map((d) => weekdayShort(d).slice(0, 1)), idx, ' km'),
  );
}

function latestRunCard(state: PlannerState, today: DayKey): HTMLElement {
  const last = [...state.health.runs].filter((r) => r.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];
  return card({ title: 'Latest run', ico: 'bolt', cls: 'latest-card' },
    last
      ? h('div', { class: 'stack tight' },
        h('div', { class: 'big-num' }, dots(fmtKm(last.km), 30), h('span', { class: 'unit' }, 'km')),
        h('span', null, `${paceLabel(last.minutes, last.km)}${last.hr ? ` · ${last.hr} bpm` : ''}`),
        h('span', { class: 'muted small' }, `${KIND_LABEL[last.kind]} · ${last.date === today ? 'today' : monthDay(last.date)}${last.minutes ? ` · ${durationLabel(last.minutes)}` : ''}`))
      : emptyState('No runs yet', 'Log one in Running, or type "ran 5 km in 28 min" on Today.'),
  );
}

/** Fueling ring and macros, also used as a Today card. */
export function fuelingCard(state: PlannerState, today: DayKey, c?: CardConfig): HTMLElement {
  const f = fuelOn(state, today);
  const t = state.health.targets;
  const log = getDay(state, today);
  const litres = waterLitres(log.water, state.settings.glassMl);
  const macro = (label: string, v: number, goal: number, cls: string) =>
    h('div', { class: `macro ${cls}` }, h('div', { class: 'row between small' }, h('span', null, label), h('span', null, `${v}/${goal} g`)), progressBar(goal ? v / goal : 0));
  return card({ id: c?.id, title: c?.title ?? 'Daily fueling', ico: 'leaf', cls: 'fuel-card', actions: [h('a', { class: 'link small', href: '#/health/fueling' }, 'Log meal')] },
    h('div', { class: 'fuel-top' },
      h('div', { class: 'fuel-ring' }, rings([t.kcal ? f.kcal / t.kcal : 0, t.protein ? f.protein / t.protein : 0], 112),
        h('div', { class: 'fuel-ring-in' }, h('strong', null, f.kcal.toLocaleString()), h('span', null, `/ ${t.kcal.toLocaleString()} kcal`))),
      h('div', { class: 'stack tight grow' },
        macro('Carbs', f.carbs, t.carbs, 'm-carbs'), macro('Protein', f.protein, t.protein, 'm-protein'), macro('Fat', f.fat, t.fat, 'm-fat'),
        h('span', { class: 'muted small' }, `Water ${litres} L · ${f.meals.length} meal${f.meals.length === 1 ? '' : 's'} logged`),
      ),
    ),
  );
}

function teamCard(state: PlannerState, today: DayKey): HTMLElement {
  const r = readiness(state, today);
  const plan = state.health.plan[parseDay(today).getDay()];
  const ran = runsOn(state, today);
  const f = fuelOn(state, today);
  const t = state.health.targets;
  const sl = getDay(state, today).sleep;
  const goalMin = state.settings.sleepGoalMin * 60;
  const coach = ran.length ? `Done: ${fmtKm(ran.reduce((a, x) => a + x.km, 0))} km today` : plan.kind === 'rest' ? 'Rest day on the plan' : `${KIND_LABEL[plan.kind]}, ${plan.km} km today`;
  const fuel = f.meals.length ? `${Math.max(0, t.protein - f.protein)} g protein to go` : 'No meals logged yet';
  const rec = sl ? (sl.minutes < goalMin ? `Sleep ${Math.round(goalMin - sl.minutes)} min under goal` : 'Sleep on target') : r.score !== null ? `Readiness ${r.score}` : 'Log sleep to start';
  const member = (name: string, ico: string, line: string, href: string) =>
    h('a', { class: 'member', href }, h('span', { class: 'member-ico' }, icon(ico)), h('strong', null, name), h('span', { class: 'muted small' }, line), h('span', { class: 'small link' }, 'Open →'));
  return card({ title: 'Your team', ico: 'sparkle', cls: 'team-card' },
    h('div', { class: 'team' },
      member('Coach', 'run', coach, '#/health/running'),
      member('Nutrition', 'leaf', fuel, '#/health/fueling'),
      member('Recovery', 'moon', rec, '#/health/body'),
    ),
  );
}

// ---- Body -------------------------------------------------------------------------

function bodyTab(state: PlannerState, today: DayKey): HTMLElement {
  const r = readiness(state, today);
  const b = bodyOn(state, today);
  const st = state.settings;
  const sl = getDay(state, today).sleep;
  const sScore = sleepScore(sl?.minutes ?? null, st.sleepGoalMin, st.sleepGoalMax);
  const hrvBase = baseline(state, today, (x) => x.hrv);
  const rhrBase = baseline(state, today, (x) => x.rhr);
  const load = trainingLoad(state, today);
  const set = (fn: (bl: ReturnType<typeof ensureBody>) => void) => update((s2) => fn(ensureBody(s2, today)));
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const battery = h('input', { type: 'range', min: 0, max: 100, step: 1, value: String(b.battery ?? 50), class: 'range', 'aria-label': 'Body battery, 0 to 100' });
  battery.addEventListener('change', () => set((x) => { x.battery = Number(battery.value); }));

  return h('div', { class: 'stack' },
    h('header', { class: 'health-hero' },
      h('p', { class: 'eyebrow' }, 'Logged by hand · nothing is guessed'),
      h('h1', null, 'Body ', h('span', { class: 'serif-sub inline' }, r.score === null ? 'log a few numbers to begin' : r.label.toLowerCase())),
    ),
    h('div', { class: 'grid' },
      card({ title: 'Training readiness', ico: 'heart', cls: 'span-2 readiness-big' },
        h('div', { class: 'big-num' }, h('span', { class: 'huge' }, r.score === null ? '–' : String(r.score)), h('span', { class: 'unit' }, '/ 100'), r.score !== null ? h('span', { class: 'pill static small good' }, r.label) : null),
        h('p', { class: 'muted' }, r.score === null ? `Missing: ${r.missing.join(', ')}.` : `From ${r.parts.map((p) => `${p.label.toLowerCase()} ${p.score}`).join(', ')}${load.label === 'High' ? ', minus a little for high load' : ''}.`),
        h('div', { class: 'htiles' },
          tile('Sleep score', sScore === null ? '–' : `${sScore} / 100`, sl ? formatHours(sl.minutes) + ' h slept' : 'Log sleep on Today'),
          tile('Recovery', load.label === 'High' ? 'Take it easy' : load.label === 'Not enough data' ? '–' : 'Nearly clear', `${Math.round(load.acute)} min this week`),
          tile('HRV status', hrvStatus(b.hrv, hrvBase), hrvBase !== null ? `${Math.round(hrvBase)} ms · 7 day avg` : 'Needs 2 days of HRV'),
          tile('Acute load', load.label, load.ratio !== null ? `${load.ratio.toFixed(2)} ratio` : 'Needs 3 active days'),
        ),
      ),
      card({ title: 'Body battery', ico: 'bolt', cls: 'battery-card accent-card' },
        h('div', { class: 'big-num' }, b.battery === null ? h('span', { class: 'huge dim' }, '–') : dots(String(b.battery), 40), h('span', { class: 'unit' }, b.battery === null ? 'not logged' : 'charged')),
        progressBar((b.battery ?? 0) / 100, 10),
        field('How charged do you feel?', battery, 'Or copy the number from your watch.'),
      ),
      card({ title: "This morning's numbers", ico: 'pen', cls: 'morning-card' },
        h('div', { class: 'row2' },
          field('HRV (ms)', numberInput('HRV in milliseconds', b.hrv, (v) => set((x) => { x.hrv = v; }), { min: 5, max: 300 })),
          field('Resting HR (bpm)', numberInput('Resting heart rate', b.rhr, (v) => set((x) => { x.rhr = v; }), { min: 25, max: 140 })),
        ),
        h('span', { class: 'muted small' }, rhrBase !== null ? `Resting HR 7 day avg: ${Math.round(rhrBase)} bpm` : 'Averages show after two days.'),
      ),
      card({ title: 'Physio check-in', ico: 'check', cls: 'span-2 physio-card' },
        h('div', { class: 'chips' },
          h('button', { class: `chip${b.sore.length ? '' : ' on'}`, 'aria-pressed': String(!b.sore.length), on: { click: () => set((x) => { x.sore = []; }) } }, b.sore.length ? 'All clear' : 'All clear ✓'),
          ...SORE_AREAS.map((a) => h('button', { class: `chip${b.sore.includes(a) ? ' on warn' : ''}`, 'aria-pressed': String(b.sore.includes(a)), on: { click: () => set((x) => { x.sore = x.sore.includes(a) ? x.sore.filter((y) => y !== a) : [...x.sore, a]; }) } }, a)),
        ),
        h('p', { class: 'muted small' }, b.sore.length ? `Flagged: ${b.sore.join(', ')}. Readiness counts it.` : 'Nothing flagged today.'),
      ),
      card({ title: 'HRV & pulse', ico: 'heart', cls: 'span-2 hrv-card' },
        h('div', { class: 'two-col' },
          h('div', null, h('span', { class: 'muted small' }, 'HRV, ms'), bars(days.map((d) => bodyOn(state, d).hrv), days.map((d) => weekdayShort(d).slice(0, 1)), 6, ' ms')),
          h('div', null, h('span', { class: 'muted small' }, 'Resting HR, bpm'), bars(days.map((d) => bodyOn(state, d).rhr), days.map((d) => weekdayShort(d).slice(0, 1)), 6, ' bpm')),
        ),
      ),
    ),
  );
}

// ---- Running -----------------------------------------------------------------------

const RUN_KINDS: SessionKind[] = ['rest', 'easy', 'tempo', 'intervals', 'long', 'race'];

/** "45", "45:30" or "1:52:00" to minutes. */
export function parseDuration(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const parts = t.split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] + parts[1] / 60;
  if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / 60;
  return null;
}

function runningTab(state: PlannerState, today: DayKey): HTMLElement {
  const H = state.health;
  const race = nextRace(H.races, today);
  const proj = race ? projectFinish(H.runs, race.km, today) : projectFinish(H.runs, 42.195, today);
  const w = weekKm(state, today);
  const planKm = plannedKm(state);
  const plannedRuns = w.days.filter((d) => H.plan[parseDay(d).getDay()].kind !== 'rest').length;
  const doneRuns = w.days.filter((d) => runsOn(state, d).length).length;
  const streakN = runWeekStreak(state, today);

  const raceBlock = race
    ? h('div', { class: 'stack tight' },
      h('p', { class: 'eyebrow' }, `Projected ${race.name} finish`),
      h('div', { class: 'big-num' }, h('span', { class: 'huge' }, proj ? durationLabel(proj.minutes) : '–:––'), race.goalMin ? h('span', { class: 'unit' }, `/ ${durationLabel(race.goalMin)} goal`) : null),
      h('div', { class: 'row wrap tight' },
        proj && race.goalMin
          ? h('span', { class: `pill static small ${proj.minutes <= race.goalMin ? 'good' : ''}` }, proj.minutes <= race.goalMin ? 'On pace for your goal' : `${durationLabel(proj.minutes - race.goalMin)} to shave · ${paceLabel(race.goalMin, race.km)} needed`)
          : null,
        h('span', { class: 'pill static small' }, `${Math.max(0, Math.ceil(daysBetween(today, race.date) / 7))} weeks left`),
      ),
      h('span', { class: 'muted small' }, proj ? `From your ${fmtKm(proj.from.km)} km on ${monthDay(proj.from.date)} (Riegel formula).` : 'Log a run of 3 km or more to see a projection.'))
    : h('div', { class: 'stack tight' },
      h('p', { class: 'eyebrow' }, 'Projected marathon finish'),
      h('div', { class: 'big-num' }, h('span', { class: 'huge' }, proj ? durationLabel(proj.minutes) : '–:––')),
      h('span', { class: 'muted small' }, proj ? `From your ${fmtKm(proj.from.km)} km on ${monthDay(proj.from.date)}. Add a race to aim at it.` : 'Log a run of 3 km or more to see a projection.'));

  const races = card({ title: 'Upcoming races', ico: 'medal', cls: 'races-card', actions: [pill('+ Add race', () => raceSheet(), 'small')] },
    H.races.filter((r) => r.date >= today).length
      ? h('ul', { class: 'plain stack tight' }, ...[...H.races].filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date)).map((r) =>
        h('li', { class: 'race-row' }, h('div', null, h('strong', null, r.name), h('span', { class: 'muted small block' }, `${fmtKm(r.km)} km · ${monthDay(r.date)} · ${daysBetween(today, r.date)} days`)),
          iconButton('trash', `Delete ${r.name}`, () => { const copy = { ...r }; update((s2) => { s2.health.races = s2.health.races.filter((x) => x.id !== r.id); }); toast('Race removed', { label: 'Undo', run: () => update((s2) => { s2.health.races.push(copy); }) }); }, 'small'))))
      : emptyState('No races yet', 'Add one to see a countdown and goal pace.'),
  );

  const weekCard = card({ title: 'This week', ico: 'calendar', cls: 'span-2 runweek-card', badge: streakN ? h('span', { class: 'pill static small' }, `${streakN}-week streak`) : null, actions: [h('span', { class: 'muted small' }, `${doneRuns} of ${plannedRuns} runs done`)] },
    h('div', { class: 'run-week' }, ...w.days.map((d, i) => {
      const p = H.plan[parseDay(d).getDay()];
      const did = w.km[i] > 0;
      return h('div', { class: `rw-day${d === today ? ' today' : ''}${did ? ' done' : ''}${p.kind === 'rest' ? ' rest' : ''}` },
        h('span', { class: 'rw-name' }, weekdayShort(d)),
        h('span', { class: 'rw-dot' }, did ? icon('check') : null),
        h('span', { class: 'rw-km' }, did ? `${fmtKm(w.km[i])} km` : p.kind === 'rest' ? 'Rest' : `${p.km} km`));
    })),
    h('div', { class: 'row between small' }, h('span', null, `${fmtKm(w.total)} of ${planKm} km planned`), h('strong', null, `${planKm ? Math.round((w.total / planKm) * 100) : 0}%`)),
    progressBar(planKm ? w.total / planKm : 0, 28),
  );

  const planCard = card({ title: 'Running plan', ico: 'run', cls: 'span-2 plan-card', actions: [h('span', { class: 'muted small hide-sm' }, 'Tap a day to change it')] },
    h('div', { class: 'plan-row' }, ...[1, 2, 3, 4, 5, 6, 0].map((wd) => {
      const p = H.plan[wd];
      const isToday = parseDay(today).getDay() === wd;
      return h('button', { class: `plan-day k-${p.kind}${isToday ? ' today' : ''}`, on: { click: () => planSheet(wd) }, 'aria-label': `Change ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][wd]}` },
        h('span', { class: 'row between' }, h('span', { class: 'small' }, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][wd]), isToday ? h('span', { class: 'tag today-tag' }, 'Today') : null),
        h('span', { class: 'muted small' }, KIND_LABEL[p.kind]),
        p.kind === 'rest' ? h('span', { class: 'plan-km muted' }, '—') : h('span', { class: 'plan-km' }, String(p.km), h('small', null, ' km')));
    })),
    h('div', { class: 'row tight small' }, h('span', { class: 'muted' }, 'Weekly goal'),
      numberInput('Weekly kilometre goal', H.targets.weeklyKm, (v) => update((s2) => { s2.health.targets.weeklyKm = Math.max(0, v ?? 0); }), { class: 'input num tiny', min: 0, max: 400 }), h('span', { class: 'muted' }, 'km')),
  );

  return h('div', { class: 'stack' },
    h('header', { class: 'health-hero' }, h('p', { class: 'eyebrow' }, longDay(today)), h('h1', null, 'Running ', h('span', { class: 'serif-sub inline' }, race ? `next up, ${race.name}` : `${fmtKm(w.total)} km this week`))),
    h('div', { class: 'grid' },
      card({ cls: 'span-2 project-card' }, raceBlock),
      races,
      weekCard,
      logRunCard(today),
      planCard,
      recentRunsCard(state, today),
    ),
  );
}

function logRunCard(today: DayKey): HTMLElement {
  const km = h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: 0.1, step: 0.1, placeholder: '8', 'aria-label': 'Distance in km' });
  const time = h('input', { class: 'input', type: 'text', placeholder: '45:30', 'aria-label': 'Time, minutes or h:mm:ss' });
  const hr = h('input', { class: 'input num', type: 'number', inputmode: 'numeric', min: 40, max: 230, placeholder: '148', 'aria-label': 'Average heart rate' });
  const kind = h('select', { class: 'input', 'aria-label': 'Run type' }, ...RUN_KINDS.filter((k) => k !== 'rest').map((k) => h('option', { value: k }, KIND_LABEL[k])));
  const date = h('input', { class: 'input', type: 'date', value: today, max: today, 'aria-label': 'Run date' });
  const err = h('p', { class: 'error small hidden' });
  const save = () => {
    const d = Number(km.value);
    const mins = parseDuration(time.value);
    if (!(d > 0)) { err.textContent = 'Add the distance.'; err.classList.remove('hidden'); km.focus(); return; }
    if (time.value.trim() && mins === null) { err.textContent = 'Write the time as 45, 45:30 or 1:52:00.'; err.classList.remove('hidden'); time.focus(); return; }
    const run = { id: uid('run'), date: date.value || today, km: Math.round(d * 100) / 100, minutes: mins ?? 0, hr: hr.value ? Number(hr.value) : null, kind: kind.value as SessionKind, note: '' };
    update((s2) => { s2.health.runs.push(run); });
    toast(`Logged ${fmtKm(run.km)} km${run.minutes ? ` at ${paceLabel(run.minutes, run.km)}` : ''}`, { label: 'Undo', run: () => update((s2) => { s2.health.runs = s2.health.runs.filter((x) => x.id !== run.id); }) });
  };
  return card({ title: 'Log a run', ico: 'plus', cls: 'logrun-card' },
    h('div', { class: 'row2' }, field('Distance (km)', km), field('Time', time), field('Avg HR', hr), field('Type', kind), field('Date', date)),
    err,
    h('div', { class: 'row between' }, h('span', { class: 'muted small' }, 'Or type "ran 8 km in 45 min" on Today.'), h('button', { class: 'pill primary', on: { click: save } }, 'Log run')),
  );
}

function recentRunsCard(state: PlannerState, today: DayKey): HTMLElement {
  const list = [...state.health.runs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  return card({ title: 'Recent runs', ico: 'clock', cls: 'span-2 runs-card' },
    list.length
      ? h('ul', { class: 'plain run-list' }, ...list.map((r) => h('li', { class: 'run-row' },
        h('span', { class: 'run-date' }, r.date === today ? 'Today' : monthDay(r.date)),
        h('strong', null, `${fmtKm(r.km)} km`),
        h('span', { class: 'muted small grow' }, [KIND_LABEL[r.kind], r.minutes ? durationLabel(r.minutes) : null, r.minutes ? paceLabel(r.minutes, r.km) : null, r.hr ? `${r.hr} bpm` : null].filter(Boolean).join(' · ')),
        iconButton('trash', `Delete the ${fmtKm(r.km)} km run`, () => { const copy = { ...r }; update((s2) => { s2.health.runs = s2.health.runs.filter((x) => x.id !== r.id); }); toast('Run deleted', { label: 'Undo', run: () => update((s2) => { s2.health.runs.push(copy); }) }); }, 'small'))))
      : emptyState('Nothing logged', 'Your runs show here, newest first.'),
  );
}

function planSheet(wd: number): void {
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  let close: () => void = () => undefined;
  const kmInput = h('input', { class: 'input num', type: 'number', min: 0, step: 0.5, 'aria-label': 'Kilometres' });
  const kind = h('select', { class: 'input', 'aria-label': 'Session' }, ...RUN_KINDS.map((k) => h('option', { value: k }, KIND_LABEL[k])));
  const cur = getState().health.plan[wd];
  kind.value = cur.kind;
  kmInput.value = String(cur.km);
  close = sheet(`${names[wd]} on the plan`, h('form', { class: 'stack', on: { submit: (e: SubmitEvent) => {
    e.preventDefault();
    update((s2) => { s2.health.plan[wd] = { kind: kind.value as SessionKind, km: kind.value === 'rest' ? 0 : Math.max(0, Number(kmInput.value) || 0) }; });
    close();
  } } },
  h('div', { class: 'row2' }, field('Session', kind), field('Kilometres', kmInput)),
  h('div', { class: 'row end' }, h('button', { type: 'submit', class: 'pill primary' }, 'Save')),
  ));
}

function raceSheet(): void {
  const name = h('input', { class: 'input', type: 'text', placeholder: 'City Marathon', 'aria-label': 'Race name', maxlength: 60 });
  const date = h('input', { class: 'input', type: 'date', 'aria-label': 'Race date' });
  const km = h('select', { class: 'input', 'aria-label': 'Distance' },
    h('option', { value: '5' }, '5 km'), h('option', { value: '10' }, '10 km'), h('option', { value: '21.0975' }, 'Half marathon'), h('option', { value: '42.195', selected: true }, 'Marathon'), h('option', { value: '50' }, '50 km'));
  const goal = h('input', { class: 'input', type: 'text', placeholder: '3:59:59', 'aria-label': 'Goal time' });
  const err = h('p', { class: 'error small hidden' });
  let close: () => void = () => undefined;
  close = sheet('Add a race', h('form', { class: 'stack', on: { submit: (e: SubmitEvent) => {
    e.preventDefault();
    const g = goal.value.trim() ? parseDuration(goal.value) : null;
    if (!name.value.trim() || !date.value) { err.textContent = 'Add a name and a date.'; err.classList.remove('hidden'); return; }
    if (goal.value.trim() && g === null) { err.textContent = 'Write the goal as 3:59:59 or 25:00.'; err.classList.remove('hidden'); return; }
    update((s2) => { s2.health.races.push({ id: uid('race'), name: name.value.trim(), date: date.value, km: Number(km.value), goalMin: g }); });
    close();
  } } },
  field('Name', name), h('div', { class: 'row2' }, field('Date', date), field('Distance', km)), field('Goal time (optional)', goal), err,
  h('div', { class: 'row end' }, h('button', { type: 'submit', class: 'pill primary' }, 'Add race')),
  ));
}

// ---- Training ----------------------------------------------------------------------

let trainingOffset = 0;

function trainingTab(state: PlannerState, today: DayKey): HTMLElement {
  const day = addDays(today, trainingOffset);
  const blocks = blocksOn(state, day);
  const log = getDay(state, day);
  const done = blocks.filter((b) => log.checks[`train:${b.id}`]).length;
  const minutes = blocks.reduce((a, b) => a + b.minutes, 0);
  const dayLabel = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${weekdayShort(addDays(today, n))} ${parseDay(addDays(today, n)).getDate()}`);
  const plan = state.health.plan[parseDay(day).getDay()];

  return h('div', { class: 'stack' },
    h('header', { class: 'health-hero' }, h('p', { class: 'eyebrow' }, longDay(day)), h('h1', null, 'Training ', h('span', { class: 'serif-sub inline' }, plan.kind === 'rest' ? 'no run on the plan' : `${KIND_LABEL[plan.kind].toLowerCase()}, ${plan.km} km`))),
    h('div', { class: 'grid' },
      card({ title: `${trainingOffset === 0 ? "Today's" : `${dayLabel(trainingOffset)}'s`} blueprint`, ico: 'dumbbell', cls: 'span-2 blueprint-card',
        actions: [h('div', { class: 'seg' }, ...[0, 1, 2].map((n) => h('button', { class: trainingOffset === n ? 'on' : '', on: { click: () => { trainingOffset = n; rerender(); } } }, dayLabel(n))))] },
      h('div', { class: 'row wrap tight' },
        h('span', { class: 'pill static small' }, `${weekdayShort(day)} ${monthDay(day)} · ${plan.kind === 'rest' ? 'Rest day' : KIND_LABEL[plan.kind]}`),
        h('strong', null, `${Math.floor(minutes / 60)}h ${minutes % 60}m`),
        h('span', { class: 'muted small' }, `${done} / ${blocks.length} blocks done`),
      ),
      blocks.length ? h('div', { class: 'stack' }, ...blocks.map((b) => blockRow(state, b, day, today))) : emptyState('Nothing planned', 'Add a block below and pick the days it repeats.'),
      ),
      blocksCard(state),
    ),
  );
}

function blockRow(state: PlannerState, b: TrainingBlock, day: DayKey, today: DayKey): HTMLElement {
  const key = `train:${b.id}`;
  const done = Boolean(getDay(state, day).checks[key]);
  const head = checkRow(b.title, done, () => update((s2) => toggleCheck(s2, day, key)), h('span', { class: 'tag' }, `${b.minutes} min`), `${b.kind === 'lift' ? `${b.lifts.length} lifts` : b.kind[0].toUpperCase() + b.kind.slice(1)} · ${b.minutes} min`);
  if (b.kind !== 'lift' || !b.lifts.length) return h('div', { class: `block-row k-${b.kind}` }, head);
  return h('div', { class: `block-row k-${b.kind}` }, head,
    h('p', { class: 'eyebrow small' }, day === today ? 'Exercise sheet · log each set' : 'Exercise sheet'),
    h('div', { class: 'lift-list' }, ...b.lifts.map((lift) => liftRow(state, lift, day, day === today))),
  );
}

function liftRow(state: PlannerState, lift: string, day: DayKey, canLog: boolean): HTMLElement {
  const sum = liftSummary(state, lift, day);
  const kg = h('input', { class: 'input num tiny', type: 'number', inputmode: 'decimal', min: 0, step: 0.5, placeholder: 'kg', 'aria-label': `${lift} weight in kg` });
  const reps = h('input', { class: 'input num tiny', type: 'number', inputmode: 'numeric', min: 1, step: 1, placeholder: 'reps', 'aria-label': `${lift} reps` });
  const add = () => {
    const k = Number(kg.value);
    const r = Math.round(Number(reps.value));
    if (!(r > 0) || !(k >= 0) || kg.value === '') { (kg.value === '' ? kg : reps).focus(); return; }
    update((s2) => { s2.health.sets.push({ id: uid('set'), date: day, lift, kg: k, reps: r }); });
  };
  reps.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  return h('div', { class: 'lift-row' },
    h('div', { class: 'grow' },
      h('strong', null, lift),
      h('span', { class: 'muted small block' }, `${sum.today.length} ${sum.today.length === 1 ? 'set' : 'sets'}${sum.lastTop ? ` · last time top ${sum.lastTop.kg} kg × ${sum.lastTop.reps}` : ' · no earlier sessions'}`)),
    h('span', { class: 'small lift-top' }, sum.todayTop ? `Top ${sum.todayTop.kg} kg × ${sum.todayTop.reps} · ${sum.volume.toLocaleString('en-US')} kg lifted` : ''),
    canLog ? h('span', { class: 'row tight' }, kg, reps, iconButton('plus', `Log a set of ${lift}`, add, 'small'),
      sum.today.length ? iconButton('later', `Remove the last ${lift} set`, () => update((s2) => { const last = [...s2.health.sets].reverse().find((x) => x.lift === lift && x.date === day); if (last) s2.health.sets = s2.health.sets.filter((x) => x.id !== last.id); }), 'small') : null) : null,
  );
}

function blocksCard(state: PlannerState): HTMLElement {
  const days = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  return card({ title: 'Training blocks', ico: 'scissors', cls: 'blocks-card', actions: [pill('+ Add block', () => blockSheet(null), 'small')] },
    state.health.blocks.length
      ? h('ul', { class: 'plain stack tight' }, ...state.health.blocks.map((b) => h('li', { class: 'race-row' },
        h('div', null, h('strong', null, b.title), h('span', { class: 'muted small block' }, `${b.minutes} min · ${[1, 2, 3, 4, 5, 6, 0].filter((d) => b.weekdays.includes(d)).map((d) => days[d]).join(' ') || 'no days'}${b.lifts.length ? ` · ${b.lifts.join(', ')}` : ''}`)),
        h('span', { class: 'row tight' },
          iconButton('pen', `Edit ${b.title}`, () => blockSheet(b), 'small'),
          iconButton('trash', `Delete ${b.title}`, () => confirmSheet('Delete this block?', `${b.title} leaves the plan. Logged sets stay.`, 'Delete', () => update((s2) => { s2.health.blocks = s2.health.blocks.filter((x) => x.id !== b.id); }), true), 'small')))))
      : emptyState('No blocks', 'A block is one part of a session, like Upper body or Mobility.'),
  );
}

function blockSheet(b: TrainingBlock | null): void {
  const title = h('input', { class: 'input', type: 'text', value: b?.title ?? '', placeholder: 'Upper body', 'aria-label': 'Block name', maxlength: 60 });
  const kind = h('select', { class: 'input', 'aria-label': 'Kind' }, ...(['lift', 'mobility', 'class', 'cardio'] as BlockKind[]).map((k) => h('option', { value: k, selected: b?.kind === k }, k[0].toUpperCase() + k.slice(1))));
  const minutes = h('input', { class: 'input num', type: 'number', min: 5, max: 300, step: 5, value: String(b?.minutes ?? 45), 'aria-label': 'Minutes' });
  const lifts = h('textarea', { class: 'input', rows: 3, placeholder: 'One lift per line', 'aria-label': 'Lifts, one per line' });
  lifts.value = (b?.lifts ?? []).join('\n');
  const picked = new Set<number>(b?.weekdays ?? [1]);
  const dayBtns = h('div', { class: 'day-toggles' }, ...[1, 2, 3, 4, 5, 6, 0].map((d) => {
    const btn = h('button', { type: 'button', class: `day-toggle${picked.has(d) ? ' on' : ''}`, 'aria-pressed': String(picked.has(d)) }, ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][d]);
    btn.addEventListener('click', () => { if (picked.has(d)) picked.delete(d); else picked.add(d); btn.classList.toggle('on'); btn.setAttribute('aria-pressed', String(picked.has(d))); });
    return btn;
  }));
  let close: () => void = () => undefined;
  close = sheet(b ? 'Edit block' : 'Add a block', h('form', { class: 'stack', on: { submit: (e: SubmitEvent) => {
    e.preventDefault();
    if (!title.value.trim()) { title.focus(); return; }
    const next: TrainingBlock = {
      id: b?.id ?? uid('blk'), title: title.value.trim(), kind: kind.value as BlockKind, minutes: Math.max(5, Number(minutes.value) || 30),
      weekdays: [...picked].sort(), lifts: lifts.value.split('\n').map((x) => x.trim()).filter(Boolean),
    };
    update((s2) => { const i = s2.health.blocks.findIndex((x) => x.id === next.id); if (i >= 0) s2.health.blocks[i] = next; else s2.health.blocks.push(next); });
    close();
  } } },
  field('Name', title), h('div', { class: 'row2' }, field('Kind', kind), field('Minutes', minutes)), field('Days', dayBtns), field('Lifts', lifts, 'Only for lift blocks.'),
  h('div', { class: 'row end' }, h('button', { type: 'submit', class: 'pill primary' }, b ? 'Save' : 'Add block')),
  ));
}

// ---- Fueling --------------------------------------------------------------------------

function fuelingTab(state: PlannerState, today: DayKey): HTMLElement {
  const f = fuelOn(state, today);
  const t = state.health.targets;
  const left = t.kcal - f.kcal;
  const plan = state.health.plan[parseDay(today).getDay()];
  const log = getDay(state, today);
  const st = state.settings;
  const macro = (label: string, v: number, goal: number, cls: string) => h('div', { class: `macro big ${cls}` },
    h('span', { class: 'small muted' }, h('span', { class: 'legend-dot' }), ` ${label}`),
    h('div', { class: 'big-num' }, h('strong', { class: 'mnum-lg' }, `${v}g`), h('span', { class: 'unit' }, `/ ${goal}g`)),
    progressBar(goal ? v / goal : 0),
    h('span', { class: 'small muted' }, v >= goal ? 'Target reached' : `${goal - v}g left`));

  return h('div', { class: 'stack' },
    h('header', { class: 'health-hero' }, h('p', { class: 'eyebrow' }, longDay(today)), h('h1', null, 'Fueling ', h('span', { class: 'serif-sub inline' }, plan.kind === 'rest' ? 'rest day, keep protein high' : `${KIND_LABEL[plan.kind].toLowerCase()} day, fuel the run`))),
    h('div', { class: 'grid' },
      card({ cls: 'span-2 cal-card', title: 'Daily calories', ico: 'flame', actions: [pill('Targets', () => targetsSheet(), 'small ghost')] },
        h('div', { class: 'row wrap tight baseline' },
          h('span', { class: 'huge' }, f.kcal.toLocaleString()), h('span', { class: 'unit' }, `/ ${t.kcal.toLocaleString()} kcal`),
          h('span', { class: `pill static small ${left >= 0 ? 'good' : 'warn'}` }, left >= 0 ? `${left.toLocaleString()} kcal left · ${t.kcal ? Math.round((f.kcal / t.kcal) * 100) : 0}% fueled` : `${(-left).toLocaleString()} kcal over`),
        ),
        h('div', { class: 'cal-body' },
          h('div', { class: 'plate' }, macroDonut(f.protein, f.carbs, f.fat), h('div', { class: 'plate-in' }, h('strong', null, String(f.meals.length)), h('span', null, f.meals.length === 1 ? 'meal' : 'meals'))),
          h('div', { class: 'stack grow' }, macro('Protein', f.protein, t.protein, 'm-protein'), macro('Carbs', f.carbs, t.carbs, 'm-carbs'), macro('Fat', f.fat, t.fat, 'm-fat')),
        ),
      ),
      card({ title: 'Hydration', ico: 'drop', cls: 'hydra-card accent-card' },
        h('div', { class: 'big-num' }, dots(String(waterLitres(log.water, st.glassMl)), 34), h('span', { class: 'unit' }, `of ${waterLitres(st.waterGoal, st.glassMl)} L`)),
        progressBar(log.water / st.waterGoal, Math.min(12, st.waterGoal)),
        h('div', { class: 'row wrap tight' },
          pill('+ glass', () => update((s2) => addWater(s2, today, 1)), 'small'),
          pill(`+ bottle ${st.bottleMl / 1000} L`, () => update((s2) => addWater(s2, today, st.bottleMl / st.glassMl)), 'small')),
      ),
      mealsCard(today, f),
    ),
  );
}

/** Donut split by calories from each macro. Empty ring when nothing is logged. */
function macroDonut(protein: number, carbs: number, fat: number): SVGElement {
  const parts = [{ v: protein * 4, cls: 'm-protein' }, { v: carbs * 4, cls: 'm-carbs' }, { v: fat * 9, cls: 'm-fat' }];
  const total = parts.reduce((a, p) => a + p.v, 0);
  const r = 54;
  const len = 2 * Math.PI * r;
  let at = 0;
  const arcs: SVGElement[] = [s('circle', { cx: 70, cy: 70, r, class: 'donut-bg', fill: 'none', 'stroke-width': 16 })];
  if (total > 0) {
    for (const p of parts) {
      const share = p.v / total;
      if (share <= 0) continue;
      arcs.push(s('circle', { cx: 70, cy: 70, r, class: `donut ${p.cls}`, fill: 'none', 'stroke-width': 16, 'stroke-dasharray': `${Math.max(0, share * len - 3)} ${len}`, 'stroke-dashoffset': String(-at * len), transform: 'rotate(-90 70 70)' }));
      at += share;
    }
  }
  return s('svg', { viewBox: '0 0 140 140', class: 'donut-svg', role: 'img', 'aria-label': total ? `Calories: ${Math.round((parts[0].v / total) * 100)}% protein, ${Math.round((parts[1].v / total) * 100)}% carbs, ${Math.round((parts[2].v / total) * 100)}% fat` : 'No meals logged' }, ...arcs);
}

function mealsCard(today: DayKey, f: ReturnType<typeof fuelOn>): HTMLElement {
  const name = h('input', { class: 'input', type: 'text', placeholder: 'Greek yogurt and berries', 'aria-label': 'Meal name', maxlength: 80 });
  const time = h('input', { class: 'input', type: 'time', value: nowHHMM(), 'aria-label': 'Meal time' });
  const n = (label: string, ph: string) => h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: 0, placeholder: ph, 'aria-label': label });
  const kcal = n('Calories', 'auto');
  const p = n('Protein in grams', '30');
  const c = n('Carbs in grams', '40');
  const fat = n('Fat in grams', '10');
  const save = () => {
    if (!name.value.trim()) { name.focus(); return; }
    const pv = Number(p.value) || 0;
    const cv = Number(c.value) || 0;
    const fv = Number(fat.value) || 0;
    const meal = { id: uid('meal'), date: today, time: time.value || nowHHMM(), name: name.value.trim(), kcal: kcal.value ? Number(kcal.value) : kcalFromMacros(pv, cv, fv), protein: pv, carbs: cv, fat: fv };
    update((s2) => { s2.health.meals.push(meal); });
    toast(`Logged ${meal.name}`, { label: 'Undo', run: () => update((s2) => { s2.health.meals = s2.health.meals.filter((x) => x.id !== meal.id); }) });
  };
  return card({ title: "Today's meals", ico: 'leaf', cls: 'span-2 meals-card' },
    f.meals.length
      ? h('ul', { class: 'plain meal-list' }, ...f.meals.map((m) => h('li', { class: 'meal-row' },
        h('span', { class: 'meal-dot' }),
        h('div', { class: 'grow' }, h('strong', null, m.name), h('span', { class: 'muted small block' }, `${m.time} · ${m.kcal} kcal · P ${m.protein} · C ${m.carbs} · F ${m.fat}`)),
        iconButton('trash', `Delete ${m.name}`, () => { const copy = { ...m }; update((s2) => { s2.health.meals = s2.health.meals.filter((x) => x.id !== m.id); }); toast('Meal deleted', { label: 'Undo', run: () => update((s2) => { s2.health.meals.push(copy); }) }); }, 'small'))))
      : emptyState('Nothing logged yet', 'Add what you eat to see calories and macros fill up.'),
    h('div', { class: 'meal-form' },
      field('Meal', name), field('Time', time), field('kcal', kcal, 'Blank: from macros'), field('Protein g', p), field('Carbs g', c), field('Fat g', fat),
    ),
    h('div', { class: 'row end' }, h('button', { class: 'pill primary', on: { click: save } }, 'Log meal')),
  );
}

function targetsSheet(): void {
  {
    const t = getState().health.targets;
    const n = (label: string, v: number) => h('input', { class: 'input num', type: 'number', min: 0, value: String(v), 'aria-label': label });
    const kcal = n('Calories', t.kcal);
    const p = n('Protein', t.protein);
    const c = n('Carbs', t.carbs);
    const f = n('Fat', t.fat);
    let close: () => void = () => undefined;
    close = sheet('Daily targets', h('form', { class: 'stack', on: { submit: (e: SubmitEvent) => {
      e.preventDefault();
      update((s2) => { Object.assign(s2.health.targets, { kcal: Math.max(0, Number(kcal.value) || 0), protein: Math.max(0, Number(p.value) || 0), carbs: Math.max(0, Number(c.value) || 0), fat: Math.max(0, Number(f.value) || 0) }); });
      close();
    } } },
    h('div', { class: 'row2' }, field('Calories (kcal)', kcal), field('Protein (g)', p), field('Carbs (g)', c), field('Fat (g)', f)),
    h('span', { class: 'muted small' }, `Macros add up to ${kcalFromMacros(t.protein, t.carbs, t.fat)} kcal at the current targets.`),
    h('div', { class: 'row end' }, h('button', { type: 'submit', class: 'pill primary' }, 'Save')),
    ));
  }
}

