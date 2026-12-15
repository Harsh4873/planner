import type { Day, GoalItem } from '../data.ts';
import { card, el, empty } from './common.ts';

const KEY = 'planner:goals-done';
function saved(): Record<string, boolean> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, boolean> : {};
  } catch {
    return {};
  }
}
function group(items: GoalItem[], title: string, date: string): HTMLElement {
  const box = card(title);
  if (!items.length) box.append(empty());
  for (const item of items) {
    const label = el('label', 'check-row');
    const check = el('input');
    check.type = 'checkbox';
    const key = JSON.stringify([date, item.id]);
    const state = saved();
    check.checked = typeof state[key] === 'boolean' ? state[key] : !!item.done;
    check.addEventListener('change', () => {
      const next = saved();
      next[key] = check.checked;
      localStorage.setItem(KEY, JSON.stringify(next));
    });
    label.append(check, el('span', '', item.text));
    box.append(label);
  }
  return box;
}
export function goalsView(day: Day): HTMLElement {
  const root = el('div', 'stack');
  const items = day.goals?.items ?? [];
  root.append(
    group(items.filter((item) => item.kind !== 'next'), 'Goals', day.date),
    group(items.filter((item) => item.kind === 'next'), 'Next actions', day.date),
  );
  return root;
}
