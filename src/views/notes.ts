import type { Note, PlannerState } from '../types.ts';
import { h, toast } from '../dom.ts';
import { icon } from '../icons.ts';
import { emptyState, iconButton } from '../ui.ts';
import { update } from '../store.ts';
import { uid } from '../defaults.ts';

let selected: string | null = null;
let query = '';
let rerender: () => void = () => undefined;
export function setNotesRerender(fn: () => void): void {
  rerender = fn;
}

function stamp(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function titleOf(n: Note): string {
  return n.title.trim() || n.body.trim().split('\n')[0].slice(0, 60) || 'Untitled';
}

export function renderNotes(state: PlannerState): HTMLElement {
  const q = query.trim().toLowerCase();
  const list = [...state.notes]
    .filter((n) => !q || `${n.title}\n${n.body}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  if (selected && !state.notes.some((n) => n.id === selected)) selected = null;
  const cur = state.notes.find((n) => n.id === selected) ?? null;

  const newNote = () => {
    const id = uid('n');
    update((s) => { s.notes.push({ id, title: '', body: '', pinned: false, createdAt: Date.now(), updatedAt: Date.now() }); });
    selected = id;
    rerender();
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.note-title')?.focus());
  };

  const search = h('input', { class: 'input search', type: 'search', placeholder: 'Search notes', value: query, 'aria-label': 'Search notes' });
  search.addEventListener('input', () => {
    query = search.value;
    const pos = search.selectionStart;
    rerender();
    const again = document.querySelector<HTMLInputElement>('.notes .search');
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  });

  const side = h('aside', { class: 'glass card notes-list' },
    h('div', { class: 'row tight' }, h('span', { class: 'search-wrap grow' }, icon('search'), search), iconButton('plus', 'New note', newNote, 'solid')),
    list.length
      ? h('ul', { class: 'plain' }, ...list.map((n) => h('li', null, h('button', {
          class: `note-item${n.id === selected ? ' on' : ''}`,
          on: { click: () => { selected = n.id; rerender(); } },
        }, h('span', { class: 'row tight' }, n.pinned ? icon('pin', 'ico tiny-ico') : null, h('b', null, titleOf(n))), h('small', { class: 'muted' }, `${stamp(n.updatedAt)} · ${n.body.trim().slice(0, 50) || 'No text'}`)))))
      : emptyState(q ? 'No matches' : 'No notes yet', q ? 'Try another word.' : 'Tap + to write your first note.'),
  );

  let editor: HTMLElement;
  if (cur) {
    const title = h('input', { class: 'note-title', placeholder: 'Title', value: cur.title, 'aria-label': 'Note title' });
    const body = h('textarea', { class: 'note-body', placeholder: 'Write anything…', 'aria-label': 'Note text' });
    body.value = cur.body;
    const saved = h('small', { class: 'muted' }, `Saved ${stamp(cur.updatedAt)}`);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const save = () => {
      update((s) => {
        const n = s.notes.find((x) => x.id === cur.id);
        if (n) { n.title = title.value; n.body = body.value; n.updatedAt = Date.now(); }
      }, { silent: true });
      saved.textContent = 'Saved just now';
      const item = document.querySelector('.note-item.on b');
      if (item) item.textContent = titleOf({ ...cur, title: title.value, body: body.value });
    };
    const later = () => { saved.textContent = 'Saving…'; if (timer) clearTimeout(timer); timer = setTimeout(save, 400); };
    title.addEventListener('input', later);
    body.addEventListener('input', later);
    title.addEventListener('blur', () => { if (timer) { clearTimeout(timer); save(); } });
    body.addEventListener('blur', () => { if (timer) { clearTimeout(timer); save(); } });
    editor = h('section', { class: 'glass card note-editor' },
      h('div', { class: 'row between' },
        saved,
        h('div', { class: 'row tight' },
          iconButton('pin', cur.pinned ? 'Unpin' : 'Pin to top', () => update((s) => { const n = s.notes.find((x) => x.id === cur.id); if (n) n.pinned = !n.pinned; }), cur.pinned ? 'on' : ''),
          iconButton('trash', 'Delete note', () => {
            const copy = { ...cur, title: title.value, body: body.value };
            update((s) => { s.notes = s.notes.filter((x) => x.id !== cur.id); });
            selected = null;
            toast('Note deleted', { label: 'Undo', run: () => { update((s) => { s.notes.push(copy); }); selected = copy.id; rerender(); } });
          }),
        ),
      ),
      title,
      body,
    );
  } else {
    editor = h('section', { class: 'glass card note-editor empty-editor' }, emptyState('Pick a note', 'Or start a new one. Notes save as you type.'), h('button', { class: 'pill primary', on: { click: newNote } }, icon('plus'), 'New note'));
  }

  return h('div', { class: `view notes${cur ? ' has-note' : ''}` },
    h('header', { class: 'view-head' }, h('div', null, h('p', { class: 'eyebrow' }, `${state.notes.length} note${state.notes.length === 1 ? '' : 's'}`), h('h1', null, 'Notes')),
      cur ? h('button', { class: 'pill small back-btn', on: { click: () => { selected = null; rerender(); } } }, 'All notes') : null),
    h('div', { class: 'notes-wrap' }, side, editor),
  );
}
