import './styles.css';
import { h } from './dom.ts';
import { icon } from './icons.ts';
import { getState, subscribe } from './store.ts';
import { onConnectChange, googleStatus } from './connect.ts';
import { dayKey } from './dates.ts';
import { renderToday } from './views/today.ts';
import { renderWeek, setWeekRerender } from './views/week.ts';
import { renderNotes, setNotesRerender } from './views/notes.ts';
import { renderCoaches } from './views/coaches.ts';
import { renderEdit, setEditRerender } from './views/edit.ts';
import { renderGoals, setGoalsRerender } from './views/goals.ts';
import { renderMe } from './views/me.ts';
import { renderHealth, setHealthRerender } from './views/health.ts';

type Route = 'today' | 'week' | 'health' | 'notes' | 'coaches' | 'edit' | 'goals' | 'me';

const NAV: { id: Route; label: string; ico: string }[] = [
  { id: 'today', label: 'Today', ico: 'sunrise' },
  { id: 'week', label: 'My week', ico: 'calendar' },
  { id: 'health', label: 'Health', ico: 'heart' },
  { id: 'notes', label: 'Notes', ico: 'note' },
  { id: 'coaches', label: 'Coaches', ico: 'chat' },
  { id: 'edit', label: 'Edit', ico: 'scissors' },
  { id: 'goals', label: 'Goals', ico: 'target' },
  { id: 'me', label: 'Me', ico: 'user' },
];

function route(): Route {
  const r = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] as Route;
  return NAV.some((n) => n.id === r) ? r : 'today';
}

const app = document.getElementById('app')!;
const main = h('main', { class: 'main', id: 'main', tabindex: -1 });
const nav = h('nav', { class: 'nav glass', 'aria-label': 'Planner' });
app.replaceChildren(
  h('a', { class: 'skip', href: '#main' }, 'Skip to content'),
  h('div', { class: 'bg', 'aria-hidden': 'true' }, h('span', { class: 'blob b1' }), h('span', { class: 'blob b2' }), h('span', { class: 'blob b3' })),
  nav,
  main,
);

function drawNav(r: Route): void {
  const g = googleStatus();
  nav.replaceChildren(
    h('div', { class: 'brand' }, h('span', { class: 'orb small' }), h('span', null, 'Planner')),
    h('ul', { class: 'plain nav-list' }, ...NAV.map((n) => h('li', null, h('a', { href: `#/${n.id}`, class: `nav-link${n.id === r ? ' on' : ''}`, 'aria-current': n.id === r ? 'page' : undefined }, icon(n.ico), h('span', null, n.label))))),
    h('a', { class: `nav-google ${g}`, href: '#/me', title: 'Google Calendar' }, icon('google'), h('span', null, g === 'on' ? 'Google on' : g === 'reconnect' ? 'Reconnect' : 'Connect Google')),
  );
}

let pending = false;
let lastRoute: Route | null = null;
const KEEP = '.wk-scroll, .notes-list ul';

function typing(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (!a || !main.contains(a)) return false;
  return a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|number|email|)$/.test((a as HTMLInputElement).type));
}

function render(force = false): void {
  // Don't pull an input out from under someone typing; redraw when they leave it.
  if (!force && typing()) {
    pending = true;
    return;
  }
  pending = false;
  const r = route();
  const state = getState();
  document.documentElement.dataset.theme = state.profile.theme;
  const today = dayKey();
  const scroll = window.scrollY;
  const inner = [...main.querySelectorAll<HTMLElement>(KEEP)].map((el) => el.scrollTop);
  let view: HTMLElement;
  switch (r) {
    case 'week': view = renderWeek(state, today); break;
    case 'health': view = renderHealth(state, today); break;
    case 'notes': view = renderNotes(state); break;
    case 'coaches': view = renderCoaches(state, today); break;
    case 'edit': view = renderEdit(state); break;
    case 'goals': view = renderGoals(state, today); break;
    case 'me': view = renderMe(state); break;
    default: view = renderToday(state, today);
  }
  main.replaceChildren(view);
  drawNav(r);
  const meta = document.querySelector('meta[name="theme-color"]');
  const tc = getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim();
  if (meta && tc) meta.setAttribute('content', tc);
  if (r === lastRoute) {
    window.scrollTo(0, scroll);
    main.querySelectorAll<HTMLElement>(KEEP).forEach((el, i) => { if (inner[i]) el.scrollTop = inner[i]; });
  } else {
    window.scrollTo(0, 0);
    document.title = `${NAV.find((n) => n.id === r)?.label ?? 'Today'} · Planner`;
  }
  lastRoute = r;
}

main.addEventListener('focusout', () => {
  setTimeout(() => { if (pending && !typing()) render(); }, 0);
});

for (const set of [setWeekRerender, setNotesRerender, setEditRerender, setGoalsRerender, setHealthRerender]) set(() => render(true));

subscribe(() => render());
onConnectChange(() => render());
window.addEventListener('hashchange', () => render(true));

// Roll over to the new day, and keep "now" fresh on Today and My week.
let day = dayKey();
setInterval(() => {
  if (dayKey() !== day) { day = dayKey(); render(); return; }
  const r = route();
  if ((r === 'today' || r === 'week') && document.visibilityState === 'visible' && !document.querySelector('.sheet-wrap')) render();
}, 60_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });

render(true);
