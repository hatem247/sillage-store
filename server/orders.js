import { UserError, notFound } from './errors.js';
import { STATUSES, customerInput, linesInput } from './validate.js';

const LOW_STOCK = 5;
const FIRST_NUMBER = 1000;

const SELECT = `SELECT o.*, (
  SELECT COALESCE(json_agg(json_build_object('productId', i.product_id, 'name', i.name, 'size', i.size, 'price', i.price, 'qty', i.qty) ORDER BY i.id), '[]')
  FROM order_items i WHERE i.order_id = o.id) AS items FROM orders o`;

const present = ({ request_key, visitor, created_at, ...order }) => ({ ...order, number: FIRST_NUMBER + order.id, createdAt: created_at });

export function createOrders(db) {
  const list = async (q, rest = '', params = []) => (await q(`${SELECT} ${rest}`, params)).map(present);
  const get = async (q, id) => {
    const [order] = await list(q, 'WHERE o.id = $1', [id]);
    if (!order) throw notFound('This order');
    return order;
  };

  /** Prices a cart from the database. The browser's own prices are never trusted. */
  async function quote(q, rawLines, rawCode, { lock = false } = {}) {
    const wanted = linesInput(rawLines);
    // Rows are always locked in id order, so two orders can never wait on each other.
    const found = await q(`SELECT id, name, size, price, stock FROM products WHERE live AND id = ANY($1::int[]) ORDER BY id ${lock ? 'FOR UPDATE' : ''}`,
      [wanted.map(l => l.id)]);
    const lines = wanted.map(({ id, qty }) => ({ product: found.find(p => p.id === id), qty }));
    const subtotal = lines.reduce((sum, { product, qty }) => sum + (product ? product.price * qty : 0), 0);
    const code = String(rawCode ?? '').trim().toUpperCase();
    const [match] = code ? await q('SELECT code, percent FROM discounts WHERE code = $1 AND active', [code]) : [];
    const total = match ? Math.round(subtotal * (100 - match.percent) / 100) : subtotal;
    return {
      lines, subtotal, total,
      discount: subtotal - total,
      code: match?.code ?? null,
      percent: match?.percent ?? 0,
      codeError: code && !match ? 'This code isn’t valid. Fix it or leave it empty.' : null,
    };
  }

  return {
    async quote(input) {
      const { lines, ...totals } = await quote(db.query, input.lines, input.code);
      return totals;
    },

    async place(visitor, input) {
      const key = String(input.key ?? '');
      if (!/^[\w-]{8,64}$/.test(key)) throw new UserError(422, 'Reload the page and place the order again.');
      return db.tx(async q => {
        // A repeated submit waits here, then gets the order the first one made.
        await q('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${visitor}:${key}`]);
        const [existing] = await list(q, 'WHERE o.visitor = $1 AND o.request_key = $2', [visitor, key]);
        if (existing) return existing;

        const customer = customerInput(input);
        const { lines, subtotal, discount, total, code, codeError } = await quote(q, input.lines, input.code, { lock: true });
        if (!lines.length) throw new UserError(422, 'Your cart is empty.');
        if (codeError) throw new UserError(422, 'Check the highlighted fields.', { code: codeError });
        for (const { product, qty } of lines) {
          if (!product) throw new UserError(409, 'A perfume in your cart is no longer sold. We removed it, so check the total and try again.');
          if (product.stock < qty) {
            throw new UserError(409, product.stock
              ? `Only ${product.stock} of ${product.name} left. We updated your cart, so check the total and try again.`
              : `${product.name} just sold out. We removed it, so check the total and try again.`);
          }
        }
        if (input.expectedTotal !== total) {
          throw new UserError(409, 'A price changed while you were checking out. Check the new total and place the order again.');
        }

        const [{ id }] = await q(`INSERT INTO orders (request_key, visitor, name, phone, address, code, subtotal, discount, total)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [key, visitor, customer.name, customer.phone, customer.address, code, subtotal, discount, total]);
        for (const { product, qty } of lines) {
          await q('INSERT INTO order_items (order_id, product_id, name, size, price, qty) VALUES ($1, $2, $3, $4, $5, $6)',
            [id, product.id, product.name, product.size, product.price, qty]);
          await q('UPDATE products SET stock = stock - $2 WHERE id = $1', [product.id, qty]);
        }
        return get(q, id);
      });
    },

    listFor: visitor => list(db.query, 'WHERE o.visitor = $1 ORDER BY o.id DESC', [visitor]),
    listAll: () => list(db.query, 'ORDER BY o.id DESC'),
    get: id => get(db.query, id),

    /** Cancelling returns bottles to stock. Reopening takes them out again, if they are still there. */
    async setStatus(id, status) {
      if (!STATUSES.includes(status)) throw new UserError(422, 'Choose a status from the list.');
      return db.tx(async q => {
        await q('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [id]);
        const order = await get(q, id);
        const wasCancelled = order.status === 'Cancelled';
        const cancelled = status === 'Cancelled';
        if (wasCancelled !== cancelled) {
          const products = await q('SELECT id, stock FROM products WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE',
            [order.items.map(i => i.productId).filter(Boolean)]);
          for (const { productId, name, qty } of order.items) {
            const product = products.find(p => p.id === productId);
            if (!product) continue;
            if (wasCancelled && product.stock < qty) {
              throw new UserError(409, `Not enough ${name} in stock to reopen this order. It needs ${qty}, and there are ${product.stock}.`);
            }
            await q('UPDATE products SET stock = stock + $2 WHERE id = $1', [productId, cancelled ? qty : -qty]);
          }
        }
        await q('UPDATE orders SET status = $2 WHERE id = $1', [id, status]);
        return { ...order, status };
      });
    },

    async overview() {
      const [[totals], waiting, lowStock, best] = await Promise.all([
        db.query(`SELECT COALESCE(SUM(total), 0)::float8 AS sales, COUNT(*)::int AS count,
          (SELECT COUNT(*)::int FROM products) AS products FROM orders WHERE status <> 'Cancelled'`),
        list(db.query, "WHERE o.status = 'New' ORDER BY o.id"),
        db.query('SELECT id, name, color, shape, size, photo, stock FROM products WHERE stock < $1 AND live ORDER BY stock, name', [LOW_STOCK]),
        db.query(`SELECT p.id, p.name, SUM(i.qty)::int AS sold
          FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id
          WHERE o.status <> 'Cancelled' GROUP BY p.id ORDER BY sold DESC, p.name LIMIT 5`),
      ]);
      return { ...totals, waiting, lowStock: lowStock.map(p => ({ ...p, photo: p.photo && `/uploads/${p.photo}` })), best };
    },
  };
}
