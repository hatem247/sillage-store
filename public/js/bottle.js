import { html } from './html.js';

const rect = (x, y, w, h, r) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

// Drawn on a 120 x 200 grid, all standing on the same baseline.
const SHAPES = {
  square: {
    label: 'Square', cap: rect(42, 22, 36, 38, 2), neck: rect(48, 60, 24, 11, 1),
    glass: rect(18, 70, 84, 129, 6), liquid: rect(25, 92, 70, 100, 3), shade: 'M25 160h70v29a3 3 0 0 1-3 3H28a3 3 0 0 1-3-3z', shine: rect(30, 78, 6, 108, 3), paper: 56,
  },
  round: {
    label: 'Round', cap: 'M60 22a18 18 0 1 1 0 36 18 18 0 0 1 0-36z', neck: rect(49, 57, 22, 14, 1),
    glass: 'M48 70C20 78 8 108 8 138c0 38 20 61 36 61h32c16 0 36-23 36-61 0-30-12-60-40-68z',
    liquid: 'M20 116h80c3 7 4 14 4 22 0 32-16 54-30 54H46c-14 0-30-22-30-54 0-8 1-15 4-22z',
    shade: 'M20 162h80c-6 18-16 30-26 30H46c-10 0-20-12-26-30z', shine: 'M30 96c-9 14-12 30-10 48 1 6 7 5 6-1-2-15 1-29 8-42 3-5-1-9-4-5z', paper: 56,
  },
  tall: {
    label: 'Tall', cap: rect(43, 4, 34, 32, 2), neck: rect(49, 36, 22, 10, 1),
    glass: rect(32, 45, 56, 154, 4), liquid: rect(38, 70, 44, 123, 2), shade: rect(38, 158, 44, 35, 2), shine: rect(42, 52, 5, 134, 2.5), paper: 42,
  },
  faceted: {
    label: 'Faceted', cap: 'M43 20h34l-5 38H48z', neck: rect(48, 57, 24, 10, 1),
    glass: 'M40 66h40l24 26v88l-16 19H32l-16-19V92z', liquid: 'M23 106h74v71l-12 15H35l-12-15z',
    shade: 'M23 158h74v19l-12 15H35l-12-15z', shine: 'M38 72 23 90v82l7 8V94l14-18z', paper: 54,
  },
};

export const shapeOptions = Object.entries(SHAPES).map(([value, { label }]) => ({ value, label }));

/** Splits a name into at most two balanced lines for the paper label. */
function labelLines(name) {
  const words = name.split(/\s+/);
  if (words.length < 2) return [name];
  let best = 1;
  const worst = at => Math.max(words.slice(0, at).join(' ').length, words.slice(at).join(' ').length);
  for (let i = 2; i < words.length; i += 1) if (worst(i) < worst(best)) best = i;
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

export function bottle({ name, color, shape, size, photo }, { label = true } = {}) {
  if (photo) return html`<img class="bottle photo" src="${photo}" alt="" decoding="async">`;
  const s = SHAPES[shape];
  const lines = labelLines(name);
  const fit = Math.min(14, (s.paper - 6) / (Math.max(...lines.map(l => l.length)) * 0.42));
  return html`<svg class="bottle" viewBox="0 0 120 200" style="--c:${color};--scale:${size >= 100 ? 1 : 0.84}" aria-hidden="true">
    <path class="cap" d="${s.cap}"/><path class="neck" d="${s.neck}"/><path class="glass" d="${s.glass}"/>
    <path class="liquid" d="${s.liquid}"/><path class="shade" d="${s.shade}"/>
    ${label && html`<path class="paper" d="${rect(60 - s.paper / 2, 122, s.paper, 34, 1)}"/>
      ${lines.map((line, i) => html`<text x="60" y="${lines.length === 1 ? 143 : 137 + i * 12}" style="font-size:${fit.toFixed(1)}px">${line}</text>`)}`}
    <path class="shine" d="${s.shine}"/></svg>`;
}

export const metres = reach => `${reach}\u00a0m`;

/** How far, in words people can picture. */
export const distance = reach =>
  reach <= 0.5 ? 'only on the skin' : reach <= 1.5 ? 'about arm’s length' : reach <= 3 ? 'across a table' : 'across a room';

export const ruler = html`<div class="ruler" aria-hidden="true"><span style="--at:1">Arm’s length</span><span style="--at:3">A table</span><span style="--at:5">A room</span></div>`;
