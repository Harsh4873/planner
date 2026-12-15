import type { Day } from '../data.ts';
import { MACROS, macroSummary } from '../macros.ts';
import { card, el, empty, num } from './common.ts';

export function foodView(day: Day): HTMLElement {
  const root = el('div', 'stack');
  const meals = day.food?.meals ?? [];
  const totals = card('Day totals');
  for (const macro of MACROS) {
    const summary = macroSummary(meals, macro.key);
    const row = el('div', 'macro-row');
    row.append(el('div', 'macro-label', `${macro.label} · target ${num(summary.target)} ${macro.unit}`));
    row.append(el('strong', '', summary.eaten === null
      ? 'No data yet' : `${num(summary.eaten)} ${macro.unit}${summary.partial ? ' · partial' : ''}`));
    if (summary.remaining !== null) {
      row.append(el('span', 'muted', `${num(summary.remaining)} ${macro.unit} remaining`));
    }
    const bar = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${summary.eaten === null ? 0 : Math.min(100, summary.eaten / summary.target * 100)}%`;
    bar.append(fill);
    row.append(bar);
    totals.append(row);
  }

  const list = card('Meals');
  if (!meals.length) list.append(empty());
  for (const meal of meals) {
    const item = el('div', 'list-item');
    item.append(el('strong', '', meal.name));
    if (meal.time) item.append(el('span', 'muted', meal.time));
    const details = MACROS.filter(({ key }) => meal[key] !== undefined)
      .map(({ key, label, unit }) => `${label} ${num(meal[key]!)} ${unit}`);
    if (details.length) item.append(el('p', 'muted', details.join(' · ')));
    if (meal.items?.length) item.append(el('p', 'muted', meal.items.join(', ')));
    list.append(item);
  }
  root.append(totals, list);
  return root;
}
