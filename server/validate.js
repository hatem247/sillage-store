import { UserError } from './errors.js';

export const SHAPES = ['square', 'round', 'tall', 'faceted'];
export const STATUSES = ['New', 'Shipped', 'Delivered', 'Cancelled'];

/** Runs each rule, collecting one message per field so forms can show them all at once. */
function check(input, rules) {
  const values = {};
  const fields = {};
  for (const [name, rule] of Object.entries(rules)) {
    try {
      values[name] = rule(input?.[name]);
    } catch (error) {
      if (typeof error !== 'string') throw error;
      fields[name] = error;
    }
  }
  if (Object.keys(fields).length) throw new UserError(422, 'Check the highlighted fields.', fields);
  return values;
}

const text = (label, max, { optional = false } = {}) => value => {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!v && !optional) throw `Enter ${label}.`;
  if (v.length > max) throw `Keep this under ${max} characters.`;
  return v;
};

const number = (label, min, max, { step = 1 } = {}) => value => {
  const v = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw `Enter ${label}.`;
  if (v < min || v > max) throw `Use a number from ${min} to ${max.toLocaleString('en-US')}.`;
  if (!Number.isInteger(v / step)) throw step === 1 ? 'Use a whole number.' : `Use steps of ${step}.`;
  return v;
};

const oneOf = (options, message) => value => {
  if (!options.includes(value)) throw message;
  return value;
};

const flag = Boolean;

export const productInput = input => check(input, {
  name: text('a name', 60),
  family: text('a scent family', 30),
  notes: text('at least one note', 120),
  description: text('a description', 400, { optional: true }),
  price: number('a price', 1, 1_000_000),
  stock: number('the stock count', 0, 100_000),
  size: number('the bottle size', 1, 1000),
  color: value => {
    if (!/^#[0-9a-f]{6}$/i.test(value ?? '')) throw 'Choose a liquid colour.';
    return value.toLowerCase();
  },
  shape: oneOf(SHAPES, 'Choose a bottle shape.'),
  reach: number('how far it carries', 0.5, 5, { step: 0.5 }),
  wear: number('how long it lasts', 1, 24),
  live: flag,
});

export const stockInput = input => check(input, { stock: number('the stock count', 0, 100_000) }).stock;

export const discountInput = input => check(input, {
  code: value => {
    const v = String(value ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(v)) throw 'Use 3 to 20 letters and numbers, no spaces.';
    return v;
  },
  percent: number('a percentage', 1, 90),
  active: flag,
});

export const customerInput = input => check(input, {
  name: text('your full name', 80),
  phone: value => {
    const v = String(value ?? '').trim();
    const digits = v.replace(/\D/g, '').length;
    if (!/^\+?[0-9 ]+$/.test(v) || digits < 8 || digits > 16) throw 'Enter a phone number with 8 to 16 digits.';
    return v;
  },
  address: text('your delivery address', 240),
});

export function linesInput(lines) {
  if (!Array.isArray(lines) || lines.length > 100) throw new UserError(422, 'Your cart could not be read. Reload the page.');
  const merged = new Map();
  for (const line of lines) {
    const { id, qty } = line ?? {};
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(qty) || qty < 1) {
      throw new UserError(422, 'Your cart could not be read. Reload the page.');
    }
    merged.set(id, (merged.get(id) ?? 0) + qty);
  }
  return [...merged].map(([id, qty]) => ({ id, qty }));
}

export function passwordInput(value) {
  const v = typeof value === 'string' ? value : '';
  if (v.length < 8 || v.length > 200) {
    throw new UserError(422, 'Check the highlighted fields.', { password: 'Use at least 8 characters.' });
  }
  return v;
}
