import './styles.css';
import { addDays, dateLabel, isDate, today } from './dates.ts';
import {
  clearImportedDays, forgetPassphrase, getLocalDays, getPassphrase, importDays,
  loadDay, savePassphrase, verifyPassphrase, type Section,
} from './data.ts';
import { WrongPassphraseError } from './envelope.ts';
import { el, card } from './views/common.ts';
import { foodView } from './views/food.ts';
import { calendarView } from './views/calendar.ts';
import { goalsView } from './views/goals.ts';
import { workoutView } from './views/workout.ts';
import { healthView } from './views/health.ts';

const tabs: { id: Section; label: string }[] = [
  { id: 'food', label: 'Food' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'goals', label: 'Goals' },
  { id: 'workout', label: 'Workout' },
  { id: 'health', label: 'Health' },
];
const app = document.getElementById('app');
if (!app) throw new Error('Planner root is missing.');
const header = el('header', 'site-header');
header.append(el('h1', '', 'Planner'));
const nav = el('nav', 'tabs');
nav.setAttribute('aria-label', 'Planner tabs');
const main = el('main', 'content');
app.replaceChildren(header, nav, main);

function route(): { tab: Section; date: string } {
  const match = /^#\/(food|calendar|goals|workout|health)(?:\?(.*))?$/.exec(location.hash);
  const date = new URLSearchParams(match?.[2] ?? '').get('d');
  return { tab: (match?.[1] as Section | undefined) ?? 'food', date: isDate(date) ? date : today() };
}

function href(tab: Section, date: string): string {
  return `#/${tab}?d=${date}`;
}

function dateSwitcher(tab: Section, date: string): HTMLElement {
  const bar = el('nav', 'date-switcher');
  bar.setAttribute('aria-label', 'Choose day');
  const previous = el('a', 'date-button', '←');
  previous.href = href(tab, addDays(date, -1));
  previous.setAttribute('aria-label', 'Previous day');
  const current = el('strong', 'date-label', dateLabel(date));
  current.setAttribute('aria-label', `Selected date: ${dateLabel(date)}`);
  const todayLink = el('a', 'date-button', 'Today');
  todayLink.href = href(tab, today());
  todayLink.setAttribute('aria-label', 'Go to today');
  const next = el('a', 'date-button', '→');
  next.href = href(tab, addDays(date, 1));
  next.setAttribute('aria-label', 'Next day');
  bar.append(previous, todayLink, current, next);
  return bar;
}

function toolsPanel(): HTMLElement {
  const details = el('details', 'tools-panel');
  details.open = !getPassphrase();
  details.append(el('summary', '', 'Data on this device'));
  const body = el('div', 'tools-body');

  if (!getPassphrase()) {
    const unlock = card('Unlock encrypted days');
    const form = el('form', 'stack-sm');
    const label = el('label', '', 'Passphrase');
    const input = el('input');
    input.type = 'password';
    input.required = true;
    input.autocomplete = 'current-password';
    label.append(input);
    const button = el('button', 'button', 'Unlock');
    const status = el('p', 'muted');
    status.setAttribute('role', 'status');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      button.disabled = true;
      status.textContent = 'Checking…';
      try {
        const result = await verifyPassphrase(input.value);
        savePassphrase(input.value);
        input.value = '';
        if (result === 'empty') sessionMessage = 'Unlocked. No encrypted days exist yet.';
        void render();
      } catch (error) {
        status.textContent = error instanceof WrongPassphraseError
          ? "That passphrase doesn't unlock the planner data."
          : error instanceof Error ? error.message : 'Could not unlock planner data.';
      } finally {
        button.disabled = false;
      }
    });
    form.append(label, button, status);
    unlock.append(form);
    body.append(unlock);
  } else {
    const box = card('Encrypted days unlocked');
    const forget = el('button', 'button secondary', 'Forget on this device');
    forget.addEventListener('click', () => {
      forgetPassphrase();
      sessionMessage = '';
      void render();
    });
    box.append(forget);
    body.append(box);
  }

  const imports = card('Import JSON locally');
  imports.append(el('p', 'muted small', 'Paste a day or an array of days, or choose a JSON file. Data stays on this device.'));
  const textLabel = el('label', '', 'Day JSON');
  const textarea = el('textarea');
  textarea.rows = 4;
  textarea.placeholder = '{"date":"YYYY-MM-DD", ...}';
  textLabel.append(textarea);
  const fileLabel = el('label', '', 'Choose JSON file');
  const file = el('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.addEventListener('change', async () => {
    const selected = file.files?.[0];
    if (selected) textarea.value = await selected.text();
  });
  fileLabel.append(file);
  const save = el('button', 'button', 'Import JSON');
  const clear = el('button', 'button secondary', 'Clear imported data');
  const status = el('p', 'muted small');
  status.setAttribute('role', 'status');
  save.addEventListener('click', () => {
    try {
      const count = importDays(JSON.parse(textarea.value));
      sessionMessage = `Imported ${count} day${count === 1 ? '' : 's'} on this device.`;
      void render();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Invalid JSON.';
    }
  });
  clear.addEventListener('click', () => {
    clearImportedDays();
    sessionMessage = 'Imported data cleared.';
    void render();
  });
  imports.append(textLabel, fileLabel, save, clear, status);
  body.append(imports);
  details.append(body);
  return details;
}

let renderNumber = 0;
let sessionMessage = '';
async function render(): Promise<void> {
  const number = ++renderNumber;
  const { tab, date } = route();
  if (location.hash !== href(tab, date)) {
    location.replace(href(tab, date));
    return;
  }
  nav.replaceChildren(...tabs.map(({ id, label }) => {
    const link = el('a', id === tab ? 'tab active' : 'tab', label);
    link.href = href(id, date);
    if (id === tab) link.setAttribute('aria-current', 'page');
    return link;
  }));
  const title = tabs.find((item) => item.id === tab)!.label;
  const view = el('section', 'view');
  view.append(el('h2', '', title), dateSwitcher(tab, date));
  if (sessionMessage) view.append(el('p', 'status-message', sessionMessage));
  const locked = !getPassphrase();
  const localDays = locked ? getLocalDays() : [];
  if (locked) {
    view.append(el('p', 'locked', localDays.length
      ? 'Encrypted days locked. Local imports are available.'
      : 'Encrypted days locked. Unlock to view planner data.'));
  }
  view.append(toolsPanel());
  if (locked && !localDays.some((day) => day.date === date)) {
    main.replaceChildren(view);
    document.title = `${title} · Planner`;
    return;
  }
  const content = el('div', 'stack');
  content.append(el('p', 'muted', 'Loading…'));
  view.append(content);
  main.replaceChildren(view);
  document.title = `${title} · Planner`;

  try {
    const day = await loadDay(date);
    if (number !== renderNumber) return;
    let panel: HTMLElement;
    if (tab === 'food') panel = foodView(day);
    else if (tab === 'goals') panel = goalsView(day);
    else if (tab === 'workout') panel = workoutView(day);
    else if (tab === 'calendar') panel = await calendarView(day, render);
    else {
      const week = await Promise.all(Array.from({ length: 7 }, (_, i) => loadDay(addDays(date, i - 6))));
      panel = healthView(day, week);
    }
    if (number === renderNumber) content.replaceChildren(panel);
  } catch (error) {
    if (number !== renderNumber) return;
    content.replaceChildren(el('p', 'error', error instanceof WrongPassphraseError
      ? "That passphrase doesn't unlock the planner data." : 'Could not load this day.'));
  }
}

window.addEventListener('hashchange', () => { void render(); });
void render();
