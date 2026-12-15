import type { DayKey, PlannerState } from '../types.ts';
import { h, s, toast } from '../dom.ts';
import { icon } from '../icons.ts';
import { dots } from '../dotmatrix.ts';
import { checklistDone, focusArea, lastDays, lifeScore } from '../metrics.ts';
import { checkRow, emptyState, iconButton } from '../ui.ts';
import { update } from '../store.ts';
import { ensureDay, getDay } from '../state.ts';
import { uid } from '../defaults.ts';
import { monthKey, monthLabel, weekdayShort } from '../dates.ts';

let tab: 'goals' | 'habits' | 'wheel' = 'goals';
let rerender: () => void = () => undefined;
export function setGoalsRerender(fn: () => void): void {
  rerender = fn;
}

export function renderGoals(state: PlannerState, today: DayKey): HTMLElement {
  const year = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 11 ? 1 : 0);
  const tabs = h('div', { class: 'seg big' }, ...(['goals', 'habits', 'wheel'] as const).map((t) => h('button', { class: tab === t ? 'on' : '', on: { click: () => { tab = t; rerender(); } } }, t === 'goals' ? 'Goals' : t === 'habits' ? 'Habits' : 'Life wheel')));
  const body = tab === 'goals' ? goalsTab(state, year) : tab === 'habits' ? habitsTab(state, today) : wheelTab(state, today);
  return h('div', { class: 'view goals' },
    h('header', { class: 'view-head' }, h('div', null, h('p', { class: 'eyebrow' }, 'Where you are going'), h('h1', null, 'Goals')), tabs),
    body,
  );
}

function goalsTab(state: PlannerState, year: number): HTMLElement {
  const areaSel = h('select', { class: 'input small-select', 'aria-label': 'Life area' }, ...state.wheelAreas.map((a) => h('option', { value: a.id }, a.label)));
  const inp = h('input', { class: 'cmd-input', placeholder: state.goals.length >= 10 ? 'Ten goals is plenty' : 'Add a goal', 'aria-label': 'New goal', disabled: state.goals.length >= 10 });
  const add = () => {
    const v = inp.value.trim();
    if (!v) return;
    update((st) => { st.goals.push({ id: uid('g'), text: v, area: areaSel.value, done: false }); });
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  const done = state.goals.filter((g) => g.done).length;
  const area = (id: string) => state.wheelAreas.find((a) => a.id === id);
  return h('section', { class: 'glass card goals-card' },
    h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('target')), h('h3', null, `Top 10 for ${year}`), h('span', { class: 'grow' }), h('span', { class: 'muted small' }, `${done} of ${state.goals.length} done`)),
    state.goals.length ? h('ol', { class: 'goal-list' }, ...state.goals.map((g, i) => h('li', { class: `goal${g.done ? ' done' : ''}` },
      h('span', { class: 'goal-n' }, String(i + 1)),
      checkRow(g.text, g.done, () => update((st) => { const x = st.goals.find((y) => y.id === g.id); if (x) x.done = !x.done; }),
        h('span', { class: 'row tight' },
          area(g.area) ? h('span', { class: 'tag' }, icon(area(g.area)!.icon), area(g.area)!.label) : null,
          iconButton('up', 'Move up', () => update((st) => { const j = st.goals.findIndex((y) => y.id === g.id); if (j > 0) [st.goals[j - 1], st.goals[j]] = [st.goals[j], st.goals[j - 1]]; }), 'small'),
          iconButton('trash', `Delete ${g.text}`, () => { const copy = { ...g }; const at = i; update((st) => { st.goals = st.goals.filter((y) => y.id !== g.id); }); toast('Goal deleted', { label: 'Undo', run: () => update((st) => { st.goals.splice(at, 0, copy); }) }); }, 'small'),
        )),
    ))) : emptyState('No goals yet', 'Write down up to ten things you want this year.'),
    h('div', { class: 'cmd' }, areaSel, inp, h('button', { class: 'cmd-send', 'aria-label': 'Add goal', on: { click: add } }, icon('plus'))),
  );
}

function habitsTab(state: PlannerState, today: DayKey): HTMLElement {
  const days = lastDays(today, 7);
  const cards = state.cards.filter((c) => c.items.length);
  if (!cards.length) return h('section', { class: 'glass card' }, emptyState('No habits', 'Add habits to cards in Edit.'));
  return h('section', { class: 'glass card habits-card' },
    h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('check')), h('h3', null, 'Habits, last 7 days'), h('span', { class: 'grow' }), h('a', { class: 'link small', href: '#/edit' }, 'Edit habits')),
    h('div', { class: 'habit-table' },
      h('div', { class: 'ht-row head' }, h('span'), ...days.map((k) => h('span', { class: k === today ? 'today' : '' }, weekdayShort(k)[0])), h('span', null, '%')),
      ...cards.flatMap((c) => [
        h('div', { class: 'ht-group' }, c.title),
        ...c.items.map((it) => {
          const key = `${c.id}:${it.id}`;
          const hits = days.filter((k) => state.days[k]?.checks[key]).length;
          return h('div', { class: 'ht-row' }, h('span', { class: 'ht-label' }, it.label),
            ...days.map((k) => h('button', {
              class: `ht-cell${state.days[k]?.checks[key] ? ' on' : ''}`, 'aria-label': `${it.label} on ${k}`,
              on: { click: () => update((st) => { const d = ensureDay(st, k); d.checks[key] = !d.checks[key]; }) },
            })),
            h('span', { class: 'ht-pct' }, `${Math.round((hits / 7) * 100)}`));
        }),
      ]),
    ),
    h('p', { class: 'muted small' }, `Today: ${cards.reduce((a, c) => a + checklistDone(c, getDay(state, today)), 0)} of ${cards.reduce((a, c) => a + c.items.length, 0)} habits done.`),
  );
}

function wheelSvg(state: PlannerState, scores: Record<string, number>): SVGElement {
  const n = state.wheelAreas.length;
  const R = 120;
  const c = 150;
  const pt = (i: number, r: number) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [c + r * Math.cos(a), c + r * Math.sin(a)];
  };
  const rings = [2, 4, 6, 8, 10].map((v) => s('polygon', { points: state.wheelAreas.map((_, i) => pt(i, (v / 10) * R).join(',')).join(' '), class: 'wheel-ring' }));
  const spokes = state.wheelAreas.map((_, i) => { const [x, y] = pt(i, R); return s('line', { x1: c, y1: c, x2: x, y2: y, class: 'wheel-spoke' }); });
  const shape = s('polygon', { points: state.wheelAreas.map((a, i) => pt(i, ((scores[a.id] ?? 0) / 10) * R).join(',')).join(' '), class: 'wheel-shape' });
  const labels = state.wheelAreas.map((a, i) => { const [x, y] = pt(i, R + 18); return s('text', { x, y, class: 'wheel-label', 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, a.label); });
  return s('svg', { viewBox: '0 0 300 300', class: 'wheel', role: 'img', 'aria-label': 'Life wheel' }, ...rings, ...spokes, shape, ...labels);
}

function wheelTab(state: PlannerState, today: DayKey): HTMLElement {
  const mk = monthKey(today);
  const scores = state.wheel[mk] ?? {};
  const ids = state.wheelAreas.map((a) => a.id);
  const score = lifeScore(scores, ids);
  const focus = focusArea(scores, ids);
  const focusLabel = state.wheelAreas.find((a) => a.id === focus)?.label;
  return h('div', { class: 'wheel-wrap' },
    h('section', { class: 'glass card wheel-card' },
      h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('sparkle')), h('h3', null, `Life wheel · ${monthLabel(today)}`)),
      wheelSvg(state, scores),
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat' }, score === null ? h('strong', null, '–') : dots(String(score), 30), h('span', null, 'life score')),
        h('div', { class: 'stat' }, h('strong', null, focusLabel ?? '–'), h('span', null, 'focus this month')),
      ),
    ),
    h('section', { class: 'glass card' },
      h('header', { class: 'card-head' }, h('h3', null, 'Rate each area, 1 to 10')),
      h('div', { class: 'stack' }, ...state.wheelAreas.map((a) => {
        const v = scores[a.id];
        const out = h('b', { class: 'wheel-val' }, v ? String(v) : '–');
        const r = h('input', { type: 'range', min: 1, max: 10, step: 1, value: String(v ?? 5), class: 'range', 'aria-label': `${a.label}, 1 to 10` });
        r.addEventListener('input', () => { out.textContent = r.value; });
        r.addEventListener('change', () => update((st) => { (st.wheel[mk] ??= {})[a.id] = Number(r.value); }));
        return h('label', { class: 'wheel-row' }, h('span', { class: 'row tight' }, icon(a.icon), a.label), r, out);
      })),
    ),
  );
}
