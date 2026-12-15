// Dot-matrix numbers, like the big counters in the reel. Drawn as SVG dots so
// no web font is needed.
import { s } from './dom.ts';

const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
  '.': ['0', '0', '0', '0', '0', '0', '1'],
  ',': ['0', '0', '0', '0', '0', '1', '1'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '-': ['000', '000', '000', '111', '000', '000', '000'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
};

/** Render text (digits and : . , % -) as dots. `size` is the height in px. */
export function dots(text: string, size = 44, cls = 'dots'): SVGElement {
  const cell = 10;
  let x = 0;
  const circles: SVGElement[] = [];
  for (const ch of text) {
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    const w = g[0].length;
    g.forEach((row, ry) => {
      for (let rx = 0; rx < w; rx += 1) {
        if (row[rx] === '1') circles.push(s('circle', { cx: x + rx * cell + cell / 2, cy: ry * cell + cell / 2, r: 3.6 }));
      }
    });
    x += (w + 1) * cell;
  }
  const width = Math.max(cell, x - cell);
  const height = 7 * cell;
  return s(
    'svg',
    { class: cls, viewBox: `0 0 ${width} ${height}`, width: (width / height) * size, height: size, role: 'img', 'aria-label': text },
    ...circles,
  );
}
