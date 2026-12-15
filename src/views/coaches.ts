import type { DayKey, PlannerState } from '../types.ts';
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { trendPill } from '../ui.ts';
import { coachNotes } from '../coaches.ts';
import { lastDays, series } from '../metrics.ts';
import { weekdayShort } from '../dates.ts';

const ICONS: Record<string, string> = { sleep: 'moon', food: 'drop', move: 'run', mind: 'cloud', reading: 'book', plan: 'check' };

export function renderCoaches(state: PlannerState, today: DayKey): HTMLElement {
  const notes = coachNotes(state, today);
  const days = lastDays(today);
  const pick: Record<string, { get: (d: PlannerState['days'][string]) => number | null; max: number }> = {
    sleep: { get: (d) => (d.sleep ? d.sleep.minutes / 60 : null), max: Math.max(10, state.settings.sleepGoalMax + 1) },
    food: { get: (d) => d.water, max: Math.max(state.settings.waterGoal, 1) * 1.25 },
    move: { get: (d) => d.steps || null, max: Math.max(state.settings.stepsGoal, 1) * 1.25 },
    mind: { get: (d) => d.mind.energy, max: 10 },
    reading: { get: (d) => d.reading || null, max: Math.max(state.settings.readingGoal, 1) * 1.5 },
  };
  return h('div', { class: 'view coaches' },
    h('header', { class: 'view-head' }, h('div', null, h('p', { class: 'eyebrow' }, 'Last 7 days'), h('h1', null, 'Coaches'))),
    h('p', { class: 'muted lead' }, 'Short notes from what you logged. Nothing here is guessed: with no data, a coach says so.'),
    h('div', { class: 'grid' }, ...notes.map((n) => {
      const p = pick[n.id];
      const vals = p ? series(state, today, p.get) : null;
      return h('section', { class: 'glass card coach' },
        h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon(ICONS[n.id] ?? 'sparkle')), h('h3', null, n.title), h('span', { class: 'grow' }), trendPill(n.trend)),
        h('p', { class: 'coach-headline' }, n.headline),
        vals ? h('div', { class: 'coach-bars' }, ...vals.map((v, i) => h('div', { class: 'cb' }, h('span', { class: `cb-bar${v === null ? ' empty' : ''}`, style: `--v:${v === null ? 0.04 : Math.min(1, v / p.max)}` }), h('small', null, weekdayShort(days[i])[0])))) : null,
        h('p', { class: 'muted small' }, n.detail),
        h('p', { class: 'coach-tip' }, h('span', { class: 'orb tiny' }), n.tip),
      );
    })),
  );
}
