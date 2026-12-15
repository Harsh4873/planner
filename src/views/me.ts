import type { PlannerState, ThemeName } from '../types.ts';
import { h, confirmSheet, toast } from '../dom.ts';
import { icon } from '../icons.ts';
import { field } from '../ui.ts';
import { getState, lastSaveError, previousBackup, replaceState, update } from '../store.ts';
import { defaultState } from '../defaults.ts';
import { normalizeState } from '../state.ts';
import { hasBuildClientId } from '../google.ts';
import { connectGoogle, connectInfo, disconnectGoogle, googleStatus, invalidateRanges, reloadCalendars, syncNow } from '../connect.ts';
import { dayKey } from '../dates.ts';

export const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'blue', label: 'Blue' },
  { id: 'green', label: 'Green' },
  { id: 'red', label: 'Red' },
];

export function renderMe(state: PlannerState): HTMLElement {
  const name = h('input', { class: 'input', value: state.profile.name, placeholder: 'What should the planner call you?', maxlength: 40 });
  name.addEventListener('change', () => update((s) => { s.profile.name = name.value.trim(); }));
  const clock = h('input', { type: 'checkbox', checked: state.settings.clock24 });
  clock.addEventListener('change', () => update((s) => { s.settings.clock24 = clock.checked; }));
  return h('div', { class: 'view me' },
    h('header', { class: 'view-head' }, h('div', null, h('p', { class: 'eyebrow' }, 'Settings'), h('h1', null, 'Me'))),
    h('div', { class: 'me-wrap' },
      h('section', { class: 'glass card' },
        h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('user')), h('h3', null, 'Profile')),
        field('Name', name),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Theme'),
          h('div', { class: 'theme-picker' }, ...THEMES.map((t) => h('button', {
            class: `theme-swatch t-${t.id}${state.profile.theme === t.id ? ' on' : ''}`, 'aria-pressed': String(state.profile.theme === t.id),
            on: { click: () => update((s) => { s.profile.theme = t.id; }) },
          }, h('span', { class: 'sw' }), t.label)))),
        h('label', { class: 'switch-row' }, clock, h('span', null, '24-hour clock')),
      ),
      googleSection(state),
      dataSection(),
    ),
  );
}

function googleSection(state: PlannerState): HTMLElement {
  const g = state.settings.google;
  const status = googleStatus();
  const info = connectInfo();
  const built = hasBuildClientId();
  const idInput = h('input', { class: 'input mono', value: g.clientId, placeholder: built ? 'Set by the site build' : '1234567890-abc.apps.googleusercontent.com', spellcheck: false, autocomplete: 'off' });
  idInput.addEventListener('change', () => update((s) => { s.settings.google.clientId = idInput.value.trim(); }, { touch: false }));

  const label = { 'no-client': 'Not set up yet', off: 'Not connected', reconnect: 'Signed out, reconnect to sync', on: 'Connected' }[status];
  const tone = status === 'on' ? 'good' : status === 'reconnect' ? 'warn' : '';
  const go = () => { void connectGoogle(); };
  const sync = h('input', { type: 'checkbox', checked: g.syncEnabled, disabled: status !== 'on' });
  sync.addEventListener('change', () => {
    update((s) => { s.settings.google.syncEnabled = sync.checked; }, { touch: false });
    if (sync.checked) void syncNow();
  });

  return h('section', { class: 'glass card google-card', id: 'connections' },
    h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('google')), h('h3', null, 'Google Calendar'), h('span', { class: 'grow' }), h('span', { class: `pill static small ${tone}` }, info.busy ? 'Working…' : label)),
    h('p', { class: 'muted small' }, 'Your events show on Today and My week, and new events can go straight to your calendar. Sign-in happens in a Google window. Nothing goes to any server except Google.'),
    status === 'no-client'
      ? h('div', { class: 'stack' },
          h('p', { class: 'small' }, 'Google needs an OAuth client ID for this site before it can connect. The README has the five steps.'),
          field('OAuth client ID', idInput, 'Paste it here, or set it in the site build.'),
          h('button', { class: 'pill primary', on: { click: () => { if (idInput.value.trim()) { update((s) => { s.settings.google.clientId = idInput.value.trim(); }, { touch: false }); go(); } else toast('Paste a client ID first.'); } } }, icon('google'), 'Save and connect'))
      : h('div', { class: 'row wrap tight' },
          status === 'on'
            ? h('button', { class: 'pill', on: { click: () => confirmSheet('Disconnect Google?', 'Google events stop showing here. Nothing is deleted from your calendar.', 'Disconnect', disconnectGoogle, true) } }, 'Disconnect')
            : h('button', { class: 'pill primary', on: { click: go } }, icon('google'), status === 'reconnect' ? 'Reconnect' : 'Connect Google'),
          status === 'on' ? h('button', { class: 'pill', on: { click: () => { void reloadCalendars().then(invalidateRanges); } } }, icon('refresh'), 'Refresh') : null),
    info.lastError ? h('p', { class: 'error small' }, info.lastError) : null,
    status === 'on' && info.calendars.length ? h('div', { class: 'stack tight' },
      h('span', { class: 'field-label' }, 'Calendars to show'),
      ...info.calendars.map((c) => {
        const box = h('input', { type: 'checkbox', checked: g.calendarIds.includes(c.id) });
        box.addEventListener('change', () => {
          update((s) => {
            const ids = new Set(s.settings.google.calendarIds);
            if (box.checked) ids.add(c.id); else ids.delete(c.id);
            s.settings.google.calendarIds = [...ids];
          }, { touch: false });
          invalidateRanges();
        });
        return h('label', { class: 'switch-row' }, box, h('span', { class: 'legend-dot', style: `background:${c.backgroundColor ?? '#8ab4f8'}` }), h('span', null, c.summary ?? c.id));
      }),
      field('New events go to', (() => {
        const sel = h('select', { class: 'input' }, ...info.calendars.filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer' || c.primary).map((c) => h('option', { value: c.id }, c.summary ?? c.id)));
        sel.value = g.defaultCalendarId;
        sel.addEventListener('change', () => update((s) => { s.settings.google.defaultCalendarId = sel.value; }, { touch: false }));
        return sel;
      })()),
    ) : null,
    h('div', { class: 'divider' }),
    h('label', { class: 'switch-row' }, sync, h('span', null, h('b', null, 'Sync my planner through Google Drive'), h('small', { class: 'muted block' }, 'Keeps phone and laptop in step. Saved in a hidden app folder only this app can read.'))),
    g.syncEnabled ? h('div', { class: 'row wrap tight' },
      h('button', { class: 'pill small', disabled: status !== 'on', on: { click: () => { void syncNow(); } } }, icon('refresh'), 'Sync now'),
      h('span', { class: 'muted small' }, info.syncNote ?? (g.lastSyncAt ? `Last synced ${new Date(g.lastSyncAt).toLocaleString()}` : 'Not synced yet'))) : null,
    status !== 'no-client' && !built ? h('details', { class: 'small' }, h('summary', null, 'Client ID'), field('OAuth client ID', idInput)) : null,
  );
}

function dataSection(): HTMLElement {
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const next = normalizeState(JSON.parse(await f.text()));
      next.settings.google = { ...getState().settings.google };
      confirmSheet('Replace your planner?', `This loads ${f.name} in place of what is here now. The current data is kept as a backup you can restore.`, 'Replace', () => { replaceState(next); toast('Planner loaded'); }, true);
    } catch (e) {
      toast(e instanceof Error ? `That file did not load: ${e.message}` : 'That file did not load.');
    }
    file.value = '';
  });
  const exportJson = () => {
    const st = getState();
    const copy = { ...st, settings: { ...st.settings, google: { ...st.settings.google, clientId: '' } } };
    const blob = new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `planner-${dayKey()}.json` });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  const backup = previousBackup();
  const err = lastSaveError();
  return h('section', { class: 'glass card' },
    h('header', { class: 'card-head' }, h('span', { class: 'card-ico' }, icon('download')), h('h3', null, 'Your data')),
    h('p', { class: 'muted small' }, 'Everything is saved in this browser. Export a copy any time.'),
    err ? h('p', { class: 'error small' }, `Saving failed: ${err}`) : null,
    h('div', { class: 'row wrap tight' },
      h('button', { class: 'pill', on: { click: exportJson } }, icon('download'), 'Export'),
      h('button', { class: 'pill', on: { click: () => file.click() } }, icon('upload'), 'Import'),
      backup ? h('button', { class: 'pill', on: { click: () => confirmSheet('Restore the backup?', `This puts back the copy saved ${new Date(backup.updatedAt).toLocaleString()}.`, 'Restore', () => { replaceState(backup); toast('Backup restored'); }) } }, icon('later'), 'Restore backup') : null,
      h('button', { class: 'pill danger', on: { click: () => confirmSheet('Start over?', 'This clears tasks, events, notes and logs on this device. A backup is kept until the next big change.', 'Start over', () => { const fresh = defaultState(); fresh.settings.google = { ...getState().settings.google }; replaceState(fresh); toast('Fresh start'); }, true) } }, icon('trash'), 'Start over'),
    ),
    file,
  );
}
