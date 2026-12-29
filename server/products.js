import { randomBytes } from 'node:crypto';
import { UserError, notFound } from './errors.js';
import { productInput, stockInput } from './validate.js';

const FIELDS = ['name', 'family', 'notes', 'description', 'price', 'stock', 'size', 'color', 'shape', 'reach', 'wear', 'live'];

const present = row => ({ ...row, photo: row.photo && `/uploads/${row.photo}` });

function imageType(bytes) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

const slugOf = name => name.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'scent';

// Orders can arrive while the admin has a form open. Applying the admin's change
// as a difference keeps those sales instead of overwriting them.
const stockSql = (next, was) => `GREATEST(0, CASE WHEN ${was}::int IS NULL THEN ${next}::int ELSE stock + ${next}::int - ${was}::int END)`;
const previous = input => (Number.isSafeInteger(input.stockWas) ? input.stockWas : null);

export function createProducts(db) {
  const one = rows => {
    if (!rows.length) throw notFound('This product');
    return present(rows[0]);
  };
  const get = async id => one(await db.query('SELECT * FROM products WHERE id = $1', [id]));

  return {
    listLive: async () => (await db.query('SELECT * FROM products WHERE live ORDER BY id')).map(present),
    listAll: async () => (await db.query('SELECT * FROM products ORDER BY id DESC')).map(present),
    get,

    async create(input) {
      const values = productInput(input);
      const base = slugOf(values.name);
      for (let n = 1; ; n += 1) {
        const rows = await db.query(
          `INSERT INTO products (slug, ${FIELDS.join(', ')}) VALUES ($1, ${FIELDS.map((_, i) => `$${i + 2}`).join(', ')})
           ON CONFLICT (slug) DO NOTHING RETURNING *`,
          [n === 1 ? base : `${base}-${n}`, ...FIELDS.map(f => values[f])]);
        if (rows.length) return present(rows[0]);
      }
    },

    async update(id, input) {
      const values = productInput(input);
      const sets = FIELDS.map((f, i) => `${f} = ${f === 'stock' ? stockSql(`$${i + 2}`, `$${FIELDS.length + 2}`) : `$${i + 2}`}`);
      return one(await db.query(`UPDATE products SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
        [id, ...FIELDS.map(f => values[f]), previous(input)]));
    },

    /** Quick edits from the product table: stock or visibility. */
    async patch(id, input) {
      if ('stock' in input) {
        return one(await db.query(`UPDATE products SET stock = ${stockSql('$2', '$3')} WHERE id = $1 RETURNING *`, [id, stockInput(input), previous(input)]));
      }
      if ('live' in input) return one(await db.query('UPDATE products SET live = $2 WHERE id = $1 RETURNING *', [id, Boolean(input.live)]));
      return get(id);
    },

    async remove(id) {
      one(await db.query('DELETE FROM products WHERE id = $1 RETURNING *', [id]));
    },

    async setPhoto(id, bytes) {
      const type = imageType(bytes);
      if (!type) throw new UserError(422, 'Use a JPG, PNG or WebP image.');
      const name = `${randomBytes(12).toString('hex')}.${type}`;
      return db.tx(async q => {
        const product = one(await q('UPDATE products SET photo = $2 WHERE id = $1 RETURNING *', [id, name]));
        await q('DELETE FROM photos WHERE product_id = $1', [id]);
        await q('INSERT INTO photos VALUES ($1, $2, $3)', [name, id, bytes]);
        return product;
      });
    },

    clearPhoto: id => db.tx(async q => {
      const product = one(await q('UPDATE products SET photo = NULL WHERE id = $1 RETURNING *', [id]));
      await q('DELETE FROM photos WHERE product_id = $1', [id]);
      return product;
    }),

    photo: async name => (await db.query('SELECT bytes FROM photos WHERE name = $1', [name]))[0]?.bytes,
  };
}
