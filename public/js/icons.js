import { html } from './html.js';

// One 24px grid, one stroke weight.
const PATHS = {
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z', 'm20 20-4-4'],
  heart: ['M12 20S4 15.2 4 9.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.4C20 15.2 12 20 12 20Z'],
  bag: ['M5 8h14l1 12H4L5 8Z', 'M9 11V7a3 3 0 0 1 6 0v4'],
  close: ['m6 6 12 12', 'M18 6 6 18'],
  plus: ['M12 5v14', 'M5 12h14'],
  minus: ['M5 12h14'],
  check: ['m5 12.5 4.5 4.5L19 7.5'],
  edit: ['M4 20h4L19 9l-4-4L4 16v4Z', 'm13 7 4 4'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'm6 7 1 13h10l1-13'],
  theme: ['M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z', 'M12 4v16', 'M12 8h6.5', 'M12 12h8', 'M12 16h6.5'],
  back: ['m14 6-6 6 6 6'],
  image: ['M4 5h16v14H4z', 'm4 16 5-5 4 4 2-2 5 5', 'M15.5 9.5h.01'],
  overview: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20H2'],
  bottle: ['M7 10h10v10H7z', 'M10 10V7h4v3', 'M9.5 7V4h5v3'],
  orders: ['M6 3h12v18l-3-2-3 2-3-2-3 2V3Z', 'M9 8h6', 'M9 12h6'],
  tag: ['M4 4h8l8 8-8 8-8-8V4Z', 'M8 8h.01'],
  lock: ['M5 11h14v9H5z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  exit: ['M10 4H5v16h5', 'M10 12h10', 'm16 8 4 4-4 4'],
  spray: ['M8 11h8v9H8z', 'M10 11V8h4v3', 'M10 8V5h4v3', 'M17 5h.01', 'M20 3.5h.01', 'M20 6.5h.01'],
  shop: ['M4 10v10h16V10', 'M3 10l2-6h14l2 6H3Z', 'M10 20v-5h4v5'],
};

export const icon = name =>
  html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name].map(d => html`<path d="${d}"/>`)}</svg>`;
