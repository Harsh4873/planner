// Shared pieces the views are built from.
import { h, s } from './dom.ts';
import { icon } from './icons.ts';
import type { Trend } from './metrics.ts';

export function card(opts: { id?: string; title?: string; ico?: string; cls?: string; actions?: Node[]; badge?: Node | null }, ...body: (Node | null | false | undefined)[]): HTMLElement {
  return h(
    'section',
    { class: `card glass ${opts.cls ?? ''}`, 'data-card': opts.id },
    opts.title
      ? h(
          'header',
          { class: 'card-head' },
          opts.ico ? h('span', { class: 'card-ico' }, icon(opts.ico)) : null,
          h('h3', null, opts.title),
          opts.badge ?? null,
          h('span', { class: 'grow' }),
          ...(opts.actions ?? []),
        )
      : null,
    ...body.filter(Boolean) as Node[],
  );
}

export function iconButton(name: string, label: string, onClick: (e: MouseEvent) => void, cls = ''): HTMLButtonElement {
  return h('button', { class: `icon-btn ${cls}`, 'aria-label': label, title: label, on: { click: onClick } }, icon(name));
}

export function pill(label: string | Node, onClick?: (e: MouseEvent) => void, cls = ''): HTMLElement {
  return onClick
    ? h('button', { class: `pill ${cls}`, on: { click: onClick } }, label)
    : h('span', { class: `pill static ${cls}` }, label);
}

export function trendPill(t: Trend): HTMLElement {
  const tone = t === 'On track' ? 'good' : t === 'Needs love' ? 'warn' : '';
  return h('span', { class: `pill static small ${tone}` }, icon('arrowTrend'), t);
}

export function coachPill(label: string): HTMLElement {
  return h('a', { class: 'coach-pill', href: '#/coaches' }, h('span', { class: 'orb tiny' }), label);
}

export function checkRow(label: string, done: boolean, onToggle: () => void, extra?: Node | null, sub?: string | null): HTMLElement {
  return h(
    'div',
    { class: `check-row${done ? ' done' : ''}` },
    h(
      'button',
      { class: `check${done ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(done), 'aria-label': label, on: { click: onToggle } },
      done ? icon('check') : null,
    ),
    h('div', { class: 'check-text' }, h('span', { class: 'check-label' }, label), sub ? h('span', { class: 'check-sub' }, sub) : null),
    extra ?? null,
  );
}

/** Habit list with the finished ones folded under "Done (n)". */
export function checklist(items: { key: string; label: string; done: boolean; sub?: string | null; extra?: Node | null }[], onToggle: (key: string) => void, foldId: string): HTMLElement {
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const wrap = h('div', { class: 'checklist' });
  for (const i of open) wrap.appendChild(checkRow(i.label, false, () => onToggle(i.key), i.extra, i.sub));
  if (done.length) {
    const det = h('details', { class: 'done-fold', 'data-fold': foldId }, h('summary', null, icon('chevron', 'ico fold-ico'), `Done (${done.length})`));
    if (openFolds.has(foldId)) det.open = true;
    det.addEventListener('toggle', () => (det.open ? openFolds.add(foldId) : openFolds.delete(foldId)));
    for (const i of done) det.appendChild(checkRow(i.label, true, () => onToggle(i.key), i.extra, i.sub));
    wrap.appendChild(det);
  }
  return wrap;
}
const openFolds = new Set<string>();

export function progressBar(value: number, segments = 0): HTMLElement {
  const v = Math.max(0, Math.min(1, value));
  if (segments > 0) {
    const filled = Math.round(v * segments);
    return h('div', { class: 'seg-bar', role: 'progressbar', 'aria-valuenow': Math.round(v * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 },
      ...Array.from({ length: segments }, (_, i) => h('span', { class: i < filled ? 'on' : '' })));
  }
  return h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': Math.round(v * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span', { style: `width:${v * 100}%` }));
}

/** Concentric progress rings. */
export function rings(values: number[], size = 132): SVGElement {
  const stroke = 9;
  const gap = 4;
  const c = size / 2;
  const els: SVGElement[] = [];
  values.forEach((v, i) => {
    const r = c - stroke / 2 - i * (stroke + gap);
    if (r <= stroke) return;
    const len = 2 * Math.PI * r;
    els.push(s('circle', { cx: c, cy: c, r, class: `ring-bg ring-${i}`, 'stroke-width': stroke, fill: 'none' }));
    els.push(
      s('circle', {
        cx: c, cy: c, r, class: `ring-fg ring-${i}`, 'stroke-width': stroke, fill: 'none',
        'stroke-dasharray': `${len * Math.max(0.001, Math.min(1, v))} ${len}`,
        'stroke-linecap': 'round', transform: `rotate(-90 ${c} ${c})`,
      }),
    );
  });
  return s('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'rings', 'aria-hidden': 'true' }, ...els);
}

export function emptyState(title: string, text: string): HTMLElement {
  return h('div', { class: 'empty' }, h('strong', null, title), h('span', null, text));
}

export function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint ? h('span', { class: 'hint' }, hint) : null);
}

export function textInput(attrs: Record<string, unknown>): HTMLInputElement {
  return h('input', { class: 'input', type: 'text', ...attrs });
}

/** Single-line input that runs `onSubmit` on Enter and clears itself. */
export function commandInput(placeholder: string, onSubmit: (text: string) => void, cls = ''): HTMLElement {
  const input = h('input', { class: 'cmd-input', type: 'text', placeholder, 'aria-label': placeholder, enterkeyhint: 'send' });
  const go = () => {
    const v = input.value.trim();
    if (!v) return;
    input.value = '';
    onSubmit(v);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') go();
  });
  return h('div', { class: `cmd ${cls}` }, input, h('button', { class: 'cmd-send', 'aria-label': 'Add', on: { click: go } }, icon('send')));
}
