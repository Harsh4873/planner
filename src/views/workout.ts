import type { Day } from '../data.ts';
import { card, el, empty } from './common.ts';

export function workoutView(day: Day): HTMLElement {
  const root = el('div', 'stack');
  const workout = day.workout;
  const box = card(workout?.session || 'Workout');
  if (!workout || (!workout.session && !workout.notes && !workout.exercises?.length)) {
    box.append(empty());
  }
  if (workout?.source) box.append(el('p', 'muted', `Source: ${workout.source}`));
  for (const exercise of workout?.exercises ?? []) {
    const line = el('div', 'list-item');
    line.append(el('strong', '', exercise.name));
    const details = [
      exercise.sets !== undefined ? `${exercise.sets} sets` : '',
      exercise.reps ? `${exercise.reps} reps` : '',
      exercise.weight ?? '',
    ].filter(Boolean);
    if (details.length) line.append(el('p', 'muted', details.join(' · ')));
    if (exercise.notes) line.append(el('p', 'muted', exercise.notes));
    box.append(line);
  }
  if (workout?.notes) box.append(el('p', '', workout.notes));
  const link = el('a', 'button gym-link', 'Open harsh.bet/gym');
  link.href = 'https://harsh.bet/gym/';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  box.append(link, el('p', 'muted small', 'The gym app has no public data feed.'));
  root.append(box);
  return root;
}
