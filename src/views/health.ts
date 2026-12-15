import type { Day } from '../data.ts';
import { addDays } from '../dates.ts';
import { card, el, empty, num } from './common.ts';

const shown = (value: number | undefined, unit = '') =>
  value === undefined ? '—' : `${num(value)}${unit}`;
const summary = (value: number | undefined, unit = '') =>
  value === undefined ? 'No data yet' : `${num(value)}${unit}`;

export function healthView(day: Day, week: Day[]): HTMLElement {
  const root = el('div', 'stack');
  const today = card('This day');
  const health = day.health;
  if (!health) {
    today.append(empty());
  } else {
    const sleepTimes = health.sleep?.bed || health.sleep?.wake
      ? ` · ${health.sleep?.bed ?? '—'}–${health.sleep?.wake ?? '—'}` : '';
    today.append(el('p', '', `Sleep: ${summary(health.sleep?.hours, ' h')}${sleepTimes}`));
    today.append(el('p', '', `Steps: ${summary(health.steps)}`));
    today.append(el('h4', '', 'Workouts done'));
    if (!health.workouts?.length) today.append(empty());
    for (const workout of health.workouts ?? []) {
      today.append(el('p', '', `${workout.type}` +
        `${workout.minutes !== undefined ? ` · ${num(workout.minutes)} min` : ''}` +
        `${workout.kcal !== undefined ? ` · ${num(workout.kcal)} kcal` : ''}` +
        `${workout.notes ? ` · ${workout.notes}` : ''}`));
    }
  }

  const history = card('Last 7 days');
  const table = el('table');
  const head = el('tr');
  for (const text of ['Date', 'Sleep h', 'Steps', 'Workouts']) {
    const cell = el('th', '', text);
    cell.scope = 'col';
    head.append(cell);
  }
  const thead = el('thead');
  thead.append(head);
  table.append(thead);
  const body = el('tbody');
  for (let i = 6; i >= 0; i--) {
    const date = addDays(day.date, -i);
    const value = week.find((item) => item.date === date);
    const row = el('tr');
    const fields = [
      date.slice(5),
      shown(value?.health?.sleep?.hours),
      shown(value?.health?.steps),
      value?.health?.workouts === undefined ? '—' : String(value.health.workouts.length),
    ];
    for (const text of fields) row.append(el('td', '', text));
    body.append(row);
  }
  table.append(body);
  history.append(table);
  root.append(today, history);
  return root;
}
