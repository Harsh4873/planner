// A very small element builder, so views read like markup without a framework.

type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown> & {
  class?: string;
  style?: string;
  on?: Partial<Record<keyof HTMLElementEventMap, (e: never) => void>>;
};

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) applyAttrs(el, attrs);
  append(el, children);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function s(tag: string, attrs: Record<string, string | number | undefined> | null = null, ...children: (SVGElement | string | null | undefined | false)[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, String(v));
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

function applyAttrs(el: HTMLElement, attrs: Attrs): void {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') {
      for (const [ev, fn] of Object.entries(v as Record<string, EventListener>)) el.addEventListener(ev, fn);
    } else if (k === 'class') {
      el.className = String(v);
    } else if (k === 'style') {
      el.setAttribute('style', String(v));
    } else if (k === 'value' && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) {
      el.value = String(v);
    } else if (k === 'checked' && el instanceof HTMLInputElement) {
      el.checked = Boolean(v);
    } else if (v === true) {
      el.setAttribute(k, '');
    } else {
      el.setAttribute(k, String(v));
    }
  }
}

export function append(el: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Svg markup string to a node (used for icons). */
export function svgNode(markup: string, cls = 'ico'): SVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const n = t.content.firstElementChild as SVGElement;
  n.classList.add(...cls.split(' '));
  n.setAttribute('aria-hidden', 'true');
  return n;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function toast(message: string, action?: { label: string; run: () => void }): void {
  let el = document.querySelector<HTMLElement>('.toast');
  if (!el) {
    el = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(el);
  }
  clear(el);
  el.appendChild(h('span', null, message));
  if (action) {
    el.appendChild(
      h('button', { class: 'toast-btn', on: { click: () => { action.run(); el!.classList.remove('show'); } } }, action.label),
    );
  }
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el!.classList.remove('show'), action ? 6000 : 2600);
}

/** A modal sheet. Returns a close function. */
export function sheet(title: string, body: Node, opts: { wide?: boolean } = {}): () => void {
  const close = () => {
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 180);
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  const panel = h(
    'div',
    { class: `sheet glass${opts.wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { class: 'icon-btn', 'aria-label': 'Close', on: { click: close } }, '✕')),
    body,
  );
  const wrap = h('div', { class: 'sheet-wrap', on: { mousedown: (e: MouseEvent) => { if (e.target === wrap) close(); } } }, panel);
  document.body.appendChild(wrap);
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => {
    wrap.classList.add('open');
    panel.querySelector<HTMLElement>('input, textarea, select, button.primary')?.focus();
  });
  return close;
}

export function confirmSheet(title: string, message: string, confirmLabel: string, onYes: () => void, danger = false): void {
  const close = sheet(
    title,
    h(
      'div',
      { class: 'stack' },
      h('p', { class: 'muted' }, message),
      h(
        'div',
        { class: 'row end' },
        h('button', { class: 'pill', on: { click: () => close() } }, 'Cancel'),
        h('button', { class: `pill ${danger ? 'danger' : 'primary'}`, on: { click: () => { close(); onYes(); } } }, confirmLabel),
      ),
    ),
  );
}

/** Repeat an action while a button is held: "hold + to speed up". */
export function holdRepeat(btn: HTMLElement, fn: () => void): void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let delay = 380;
  let fired = false;
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const tick = () => {
    fired = true;
    fn();
    delay = Math.max(50, delay * 0.8);
    timer = setTimeout(tick, delay);
  };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    fired = false;
    delay = 380;
    timer = setTimeout(tick, 420);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, stop);
  btn.addEventListener('click', () => {
    if (!fired) fn();
    fired = false;
  });
}
