// Every perfume gets its own colour world, worked out from its liquid colour.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const toLinear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function toOklch(hex) {
  const [r, g, b] = [1, 3, 5].map(i => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, C: Math.hypot(A, B), h: Math.atan2(B, A) };
}

function toHex({ L, C, h }) {
  // Screens can't show every colour, so saturation steps down until this one fits.
  for (let c = C; ; c -= 0.005) {
    const [A, B] = [Math.max(c, 0) * Math.cos(h), Math.max(c, 0) * Math.sin(h)];
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (c <= 0 || rgb.every(v => v >= -0.0005 && v <= 1.0005)) {
      return `#${rgb.map(v => Math.round(clamp(toGamma(clamp(v, 0, 1)), 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
    }
  }
}

const cache = new Map();

/** `day` and `night` each hold a `bg` that fills the space and the `ink` on it. `liquid` is the juice, a little more vivid than the paint value. */
export function world(hex) {
  if (!cache.has(hex)) {
    const { L, C, h } = toOklch(hex);
    const vivid = C < 0.02 ? C : clamp(C * 1.25, 0.1, 0.17);
    cache.set(hex, {
      day: { bg: toHex({ L: 0.67 + (clamp(L, 0.35, 0.85) - 0.35) * 0.38, C: vivid, h }), ink: toHex({ L: 0.2, C: Math.min(vivid, 0.05), h }) },
      night: { bg: toHex({ L: 0.27, C: Math.min(vivid, 0.075), h }), ink: toHex({ L: 0.92, C: Math.min(vivid, 0.06), h }) },
      liquid: toHex({ L: clamp(L, 0.42, 0.8), C: C < 0.02 ? C : clamp(C * 1.35, 0.1, 0.2), h }),
    });
  }
  return cache.get(hex);
}

/** Both versions go into the page and the stylesheet picks one, so changing the theme needs no redraw. */
const variables = hex => {
  const { day, night, liquid } = world(hex);
  return { '--day': day.bg, '--day-ink': day.ink, '--night': night.bg, '--night-ink': night.ink, '--liquid': liquid };
};
export const worldStyle = hex => Object.entries(variables(hex)).map(([name, value]) => `${name}:${value}`).join(';');
export const wearWorld = (element, hex) => Object.entries(variables(hex)).forEach(([name, value]) => element.style.setProperty(name, value));

/** For the 3D scenes, which paint their own background. */
export const worldNow = hex => world(hex)[document.documentElement.dataset.theme === 'dark' ? 'night' : 'day'];
