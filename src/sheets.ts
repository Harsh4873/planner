// Edit sheets for tasks and events, shared by Today and My week.
import type { DayKey, PlannerEvent, Task } from './types.ts';
import { h, sheet, toast } from './dom.ts';
import { field } from './ui.ts';
import { getState, update } from './store.ts';
import { newEvent, newTask, removeEvent, removeTask } from './actions.ts';
import { fromMinutes, toMinutes, clockLabel, parseDay } from './dates.ts';
import { createGoogleEvent, deleteGoogleEvent, googleStatus, updateGoogleEvent } from './connect.ts';
import type { ShownEvent } from './gcal.ts';

export function fmtTime(hhmm: string | null): string {
  if (!hhmm) return '';
  return getState().settings.clock24 ? hhmm : clockLabel(hhmm);
}

const input = (type: string, value: string, extra: Record<string, unknown> = {}) =>
  h('input', { class: 'input', type, value, ...extra });

export function taskSheet(task: Task | null, defaults: { date?: DayKey | null; time?: string | null } = {}): void {
  const t = task ?? newTask('', defaults.date ?? null, defaults.time ?? null);
  const title = input('text', t.title, { placeholder: 'What is it?', maxlength: 140 });
  const date = input('date', t.date ?? '');
  const time = input('time', t.time ?? '');
  const dur = input('number', t.durationMin ? String(t.durationMin) : '', { min: 0, max: 720, step: 5, placeholder: 'Minutes' });
  const save = () => {
    const name = title.value.trim();
    if (!name) {
      title.focus();
      return;
    }
    update((s) => {
      const target = s.tasks.find((x) => x.id === t.id) ?? (s.tasks.push(t), t);
      target.title = name;
      target.date = date.value || null;
      target.time = target.date && time.value ? time.value : null;
      target.durationMin = dur.value ? Math.max(0, Math.round(Number(dur.value))) || null : null;
    });
    close();
  };
  const body = h(
    'form',
    { class: 'stack', on: { submit: (e: SubmitEvent) => { e.preventDefault(); save(); } } },
    field('Task', title),
    h('div', { class: 'row2' }, field('Day', date, 'Leave empty for quick tasks'), field('Time', time, 'Leave empty for any time')),
    field('Length', dur),
    h(
      'div',
      { class: 'row end' },
      task
        ? h('button', { type: 'button', class: 'pill danger', on: { click: () => {
            const copy = { ...task };
            update((s) => removeTask(s, task.id));
            close();
            toast(`Deleted ${task.title}`, { label: 'Undo', run: () => update((s) => { s.tasks.push(copy); }) });
          } } }, 'Delete')
        : null,
      h('span', { class: 'grow' }),
      h('button', { type: 'submit', class: 'pill primary' }, task ? 'Save' : 'Add task'),
    ),
  );
  const close = sheet(task ? 'Edit task' : 'New task', body);
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/**
 * Event editor. Handles local events (optionally sent to Google) and
 * existing Google events (saved straight back to Google).
 */
export function eventSheet(opts: { local?: PlannerEvent; google?: ShownEvent; day?: DayKey; start?: string }): void {
  const st = getState();
  const isGoogle = Boolean(opts.google);
  const base = opts.local;
  const g = opts.google;
  const day = opts.day ?? base?.date ?? g?.date ?? '';
  const startVal = base?.start ?? g?.start ?? opts.start ?? '09:00';
  const endVal = base?.end ?? g?.end ?? fromMinutes(toMinutes(startVal) + 60);

  const title = input('text', base?.title ?? g?.title ?? '', { placeholder: 'Event name', maxlength: 140 });
  const date = input('date', base && !base.recurrence ? base.date : day);
  const start = input('time', startVal);
  const end = input('time', endVal);
  const cat = h('select', { class: 'input' }, ...st.categories.map((c) => h('option', { value: c.id }, c.label)));
  cat.value = base?.category ?? 'me';
  const repeatDays = new Set<number>(base?.recurrence?.weekdays ?? []);
  const repeatRow = h('div', { class: 'day-toggles' });
  const drawRepeat = () => {
    repeatRow.replaceChildren(
      ...WEEKDAYS.map((w, i) =>
        h('button', { type: 'button', class: `day-toggle${repeatDays.has(i) ? ' on' : ''}`, 'aria-pressed': String(repeatDays.has(i)), on: { click: () => { repeatDays.has(i) ? repeatDays.delete(i) : repeatDays.add(i); drawRepeat(); } } }, w),
      ),
    );
  };
  drawRepeat();
  const canGoogle = googleStatus() === 'on';
  const toGoogle = h('input', { type: 'checkbox', checked: canGoogle && !base });

  const save = async () => {
    const name = title.value.trim();
    if (!name || !date.value || !start.value || !end.value) {
      (name ? date : title).focus();
      return;
    }
    const draft = { title: name, date: date.value, start: start.value, end: end.value, repeat: repeatDays.size ? [...repeatDays].sort() : null };
    if (isGoogle && g?.calendarId) {
      const ok = await updateGoogleEvent(g.calendarId, g.id, draft);
      toast(ok ? 'Saved to Google Calendar' : 'Google Calendar did not save it. Check the Google card in Me.');
      if (ok) close();
      return;
    }
    if (!base && toGoogle.checked && canGoogle) {
      const ok = await createGoogleEvent(draft);
      toast(ok ? `Added ${name} to Google Calendar` : 'Google Calendar did not save it. Kept it here instead.');
      if (ok) {
        close();
        return;
      }
    }
    update((s) => {
      const recurrence = draft.repeat ? { weekdays: draft.repeat, from: base?.recurrence?.from ?? draft.date } : null;
      const existing = base ? s.events.find((x) => x.id === base.id) : null;
      if (existing) Object.assign(existing, { title: name, date: draft.date, start: draft.start, end: draft.end, category: cat.value, recurrence });
      else s.events.push(newEvent({ title: name, date: draft.date, start: draft.start, end: draft.end, category: cat.value, recurrence }));
    });
    close();
  };

  const del = async () => {
    if (isGoogle && g?.calendarId) {
      const ok = await deleteGoogleEvent(g.calendarId, g.id);
      toast(ok ? 'Deleted from Google Calendar' : 'Google Calendar did not delete it.');
      if (ok) close();
      return;
    }
    if (!base) return;
    const copy = JSON.parse(JSON.stringify(base)) as PlannerEvent;
    const oneDay = base.recurrence && opts.day ? opts.day : null;
    update((s) => removeEvent(s, base.id, oneDay));
    close();
    toast(oneDay ? `Removed ${base.title} on ${WEEKDAYS[parseDay(oneDay).getDay()]}` : `Deleted ${base.title}`, {
      label: 'Undo',
      run: () => update((s) => {
        s.events = s.events.filter((x) => x.id !== copy.id);
        s.events.push(copy);
      }),
    });
  };

  const body = h(
    'form',
    { class: 'stack', on: { submit: (e: SubmitEvent) => { e.preventDefault(); void save(); } } },
    isGoogle ? h('p', { class: 'muted small' }, 'From Google Calendar. Changes save back to Google.') : null,
    field('Event', title),
    field(base?.recurrence ? 'Starts' : 'Day', date),
    h('div', { class: 'row2' }, field('From', start), field('To', end)),
    isGoogle ? null : field('Category', cat),
    isGoogle ? null : field('Repeat every week on', repeatRow),
    !isGoogle && !base && canGoogle ? h('label', { class: 'switch-row' }, toGoogle, h('span', null, 'Also add to Google Calendar')) : null,
    !isGoogle && !base && !canGoogle ? h('p', { class: 'hint' }, 'Connect Google in Me to add events to Google Calendar too.') : null,
    g?.link ? h('a', { class: 'small', href: g.link, target: '_blank', rel: 'noopener' }, 'Open in Google Calendar') : null,
    h(
      'div',
      { class: 'row end' },
      base || isGoogle
        ? h('button', { type: 'button', class: 'pill danger', on: { click: () => void del() } }, base?.recurrence && opts.day ? 'Remove this day' : 'Delete')
        : null,
      base?.recurrence
        ? h('button', { type: 'button', class: 'pill danger ghost', on: { click: () => { update((s) => removeEvent(s, base.id, null)); close(); toast(`Deleted every ${base.title}`); } } }, 'Delete series')
        : null,
      h('span', { class: 'grow' }),
      h('button', { type: 'submit', class: 'pill primary' }, base || isGoogle ? 'Save' : 'Add event'),
    ),
  );
  const close = sheet(isGoogle ? 'Google event' : base ? 'Edit event' : 'New event', body);
}
