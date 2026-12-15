import type { CardConfig, PlannerState, Settings } from '../types.ts';
import { h, confirmSheet, toast } from '../dom.ts';
import { icon } from '../icons.ts';
import { field, iconButton } from '../ui.ts';
import { update } from '../store.ts';
import { defaultCards, uid } from '../defaults.ts';

let openCard: string | null = null;
let rerender: () => void = () => undefined;
export function setEditRerender(fn: () => void): void {
  rerender = fn;
}

const TYPE_NOTE: Partial<Record<CardConfig['type'], string>> = {
  day: 'Timeline of today', tell: 'Type your plans in plain words', rings: 'Rings for plan, water, habits, sleep',
  streak: 'Days in a row', mind: 'Energy, focus, fatigue', sleep: 'Sleep dial and habits', water: 'Glasses and food habits',
  supplements: 'Taken today', move: 'Steps and habits', reading: 'Pages per day', counters: 'Days without', weekdots: 'Seven dots a week',
  quick: 'Tasks with no day', checklist: 'Daily habit list', breathe: 'Box breathing', medals: 'Medals this week',
  checkin: 'Weekly rating', habitweek: 'One habit a week',
};

export function renderEdit(state: PlannerState): HTMLElement {
  return h('div', { class: 'view edit' },
    h('header', { class: 'view-head' }, h('div', null, h('p', { class: 'eyebrow' }, 'Make it yours'), h('h1', null, 'Edit'))),
    h('div', { class: 'edit-wrap' },
      cardsSection(state),
      h('div', { class: 'stack' }, goalsSection(state.settings), categoriesSection(state)),
    ),
  );
}

function cardsSection(state: PlannerState): HTMLElement {
  const moveBy = (id: string, d: number) => update((st) => {
    const i = st.cards.findIndex((c) => c.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= st.cards.length) return;
    [st.cards[i], st.cards[j]] = [st.cards[j], st.cards[i]];
  });
  const addList = () => {
    const id = uid('list');
    update((st) => { st.cards.push({ id, type: 'checklist', title: 'New list', visible: true, items: [], area: null }); });
    openCard = id;
    rerender();
  };
  return h('section', { class: 'glass card edit-cards' },
    h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('scissors')), h('h3', null, 'Cards on Today'), h('span', { class: 'grow' }),
      h('button', { class: 'pill small', on: { click: addList } }, icon('plus'), 'Habit list')),
    h('p', { class: 'muted small' }, 'Show, hide, reorder and rename. Tap a card to edit its habits.'),
    h('ul', { class: 'plain edit-list' }, ...state.cards.map((c, i) => {
      const isOpen = openCard === c.id;
      const row = h('li', { class: `edit-row${c.visible ? '' : ' off'}${isOpen ? ' open' : ''}` },
        h('div', { class: 'edit-line' },
          iconButton(c.visible ? 'eye' : 'eyeOff', c.visible ? `Hide ${c.title}` : `Show ${c.title}`, () => update((st) => { const x = st.cards.find((y) => y.id === c.id); if (x) x.visible = !x.visible; }), 'small'),
          h('button', { class: 'edit-name', on: { click: () => { openCard = isOpen ? null : c.id; rerender(); } } }, h('b', null, c.title), h('small', { class: 'muted' }, `${TYPE_NOTE[c.type] ?? ''}${c.items.length ? ` · ${c.items.length} habits` : ''}`)),
          iconButton('up', 'Move up', () => moveBy(c.id, -1), `small${i === 0 ? ' dim' : ''}`),
          iconButton('down', 'Move down', () => moveBy(c.id, 1), `small${i === state.cards.length - 1 ? ' dim' : ''}`),
        ),
        isOpen ? cardEditor(c) : null,
      );
      return row;
    })),
    h('button', { class: 'link small', on: { click: () => confirmSheet('Reset the cards?', 'This puts back the original cards and habit lists. Your logged days stay.', 'Reset cards', () => update((st) => { st.cards = defaultCards(); })) } }, icon('refresh'), 'Reset cards to the original set'),
  );
}

function cardEditor(c: CardConfig): HTMLElement {
  const title = h('input', { class: 'input', value: c.title, 'aria-label': 'Card title' });
  title.addEventListener('change', () => update((st) => { const x = st.cards.find((y) => y.id === c.id); if (x && title.value.trim()) x.title = title.value.trim(); }));
  const itemInput = h('input', { class: 'cmd-input', placeholder: 'Add a habit', 'aria-label': 'New habit' });
  const addItem = () => {
    const v = itemInput.value.trim();
    if (!v) return;
    update((st) => { st.cards.find((y) => y.id === c.id)?.items.push({ id: uid('i'), label: v }); });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.edit-row.open .cmd-input')?.focus());
  };
  itemInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addItem(); });
  const canHaveItems = !['day', 'tell', 'rings', 'streak', 'mind', 'supplements', 'reading', 'counters', 'weekdots', 'quick', 'breathe', 'medals', 'checkin', 'habitweek'].includes(c.type);
  return h('div', { class: 'card-editor stack' },
    field('Title', title),
    canHaveItems ? h('div', { class: 'stack tight' },
      ...c.items.map((it) => {
        const inp = h('input', { class: 'input', value: it.label, 'aria-label': 'Habit' });
        inp.addEventListener('change', () => update((st) => { const x = st.cards.find((y) => y.id === c.id)?.items.find((y) => y.id === it.id); if (x && inp.value.trim()) x.label = inp.value.trim(); }));
        return h('div', { class: 'row tight' }, inp, iconButton('trash', `Remove ${it.label}`, () => update((st) => { const x = st.cards.find((y) => y.id === c.id); if (x) x.items = x.items.filter((y) => y.id !== it.id); }), 'small'));
      }),
      h('div', { class: 'cmd small' }, itemInput, h('button', { class: 'cmd-send', 'aria-label': 'Add habit', on: { click: addItem } }, icon('plus'))),
    ) : null,
    c.type === 'checklist' && c.id.startsWith('list') ? h('button', { class: 'pill small danger', on: { click: () => confirmSheet(`Delete ${c.title}?`, 'The card goes away. Ticks you logged stay in your data.', 'Delete', () => update((st) => { st.cards = st.cards.filter((y) => y.id !== c.id); }), true) } }, 'Delete this card') : null,
  );
}

function goalsSection(st: Settings): HTMLElement {
  const num = (label: string, key: keyof Settings, min: number, max: number, step: number, hint?: string) => {
    const inp = h('input', { class: 'input', type: 'number', min, max, step, value: String(st[key]) });
    inp.addEventListener('change', () => {
      const v = Number(inp.value);
      if (!Number.isFinite(v) || v < min || v > max) { toast(`${label} should be between ${min} and ${max}.`); inp.value = String(st[key]); return; }
      update((s) => {
        (s.settings as unknown as Record<string, number>)[key] = v;
        if (s.settings.sleepGoalMax < s.settings.sleepGoalMin) s.settings.sleepGoalMax = s.settings.sleepGoalMin;
        if (s.settings.dayEndHour <= s.settings.dayStartHour) s.settings.dayEndHour = Math.min(23, s.settings.dayStartHour + 1);
      });
    });
    return field(label, inp, hint);
  };
  return h('section', { class: 'glass card' },
    h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('target')), h('h3', null, 'Daily goals')),
    h('div', { class: 'row2' },
      num('Water (glasses)', 'waterGoal', 1, 30, 1),
      num('Glass size (ml)', 'glassMl', 100, 1000, 50),
      num('Bottle size (ml)', 'bottleMl', 200, 2000, 50),
      num('Steps', 'stepsGoal', 500, 50000, 500),
      num('Sleep from (h)', 'sleepGoalMin', 4, 12, 0.5),
      num('Sleep to (h)', 'sleepGoalMax', 4, 13, 0.5),
      num('Reading (pages)', 'readingGoal', 1, 300, 1),
      num('Week starts at (hour)', 'dayStartHour', 0, 22, 1, 'First hour on My week'),
      num('Week ends at (hour)', 'dayEndHour', 1, 23, 1),
    ),
  );
}

function categoriesSection(state: PlannerState): HTMLElement {
  const input = h('input', { class: 'cmd-input', placeholder: 'New category', 'aria-label': 'New category' });
  const add = () => {
    const v = input.value.trim();
    if (!v) return;
    update((st) => { st.categories.push({ id: uid('cat'), label: v, hue: Math.floor(Math.random() * 360) }); });
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  return h('section', { class: 'glass card' },
    h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('calendar')), h('h3', null, 'Event categories')),
    h('div', { class: 'stack tight' }, ...state.categories.map((c) => {
      const name = h('input', { class: 'input', value: c.label, 'aria-label': 'Category name' });
      name.addEventListener('change', () => update((st) => { const x = st.categories.find((y) => y.id === c.id); if (x && name.value.trim()) x.label = name.value.trim(); }));
      const hue = h('input', { type: 'range', min: 0, max: 359, value: String(c.hue), class: 'range hue', 'aria-label': `${c.label} color` });
      hue.addEventListener('change', () => update((st) => { const x = st.categories.find((y) => y.id === c.id); if (x) x.hue = Number(hue.value); }));
      const used = state.events.some((e) => e.category === c.id);
      return h('div', { class: 'row tight cat-row' }, h('span', { class: 'legend-dot', style: `background:hsl(${c.hue} 85% 68%)` }), name, hue,
        iconButton('trash', used ? `${c.label} is used by events` : `Remove ${c.label}`, () => {
          if (used) { toast('Some events use this category. Change them first.'); return; }
          update((st) => { st.categories = st.categories.filter((y) => y.id !== c.id); });
        }, 'small'));
    })),
    h('div', { class: 'cmd small' }, input, h('button', { class: 'cmd-send', 'aria-label': 'Add category', on: { click: add } }, icon('plus'))),
  );
}
