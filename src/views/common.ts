export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
export function card(title?: string): HTMLElement {
  const section = el('section', 'card');
  if (title) section.append(el('h3', '', title));
  return section;
}
export function empty(text = 'No data yet'): HTMLElement { return el('p', 'muted empty', text); }
export function num(value: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 1,
    maximumFractionDigits: 1,
  });
}
