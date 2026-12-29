import { UserError, notFound } from './errors.js';
import { discountInput } from './validate.js';

export function createDiscounts(db) {
  const write = async (sql, params) => {
    try {
      const rows = await db.query(`${sql} RETURNING id`, params);
      if (!rows.length) throw notFound('This code');
    } catch (error) {
      if (error.code === '23505') throw new UserError(422, 'Check the highlighted fields.', { code: 'This code already exists.' });
      throw error;
    }
  };

  return {
    list: () => db.query(`
      SELECT d.*, (SELECT COUNT(*)::int FROM orders o WHERE o.code = d.code AND o.status <> 'Cancelled') AS uses
      FROM discounts d ORDER BY d.id DESC`),

    async create(input) {
      const { code, percent, active } = discountInput(input);
      await write('INSERT INTO discounts (code, percent, active) VALUES ($1, $2, $3)', [code, percent, active]);
    },

    async update(id, input) {
      const { code, percent, active } = discountInput(input);
      await write('UPDATE discounts SET code = $2, percent = $3, active = $4 WHERE id = $1', [id, code, percent, active]);
    },

    remove: id => write('DELETE FROM discounts WHERE id = $1', [id]),
  };
}
