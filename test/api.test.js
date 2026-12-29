import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';

// Runs in memory. Set TEST_DATABASE_URL to run on a real server, in a schema of its own that is dropped afterwards.
const url = process.env.TEST_DATABASE_URL;
const schema = `test_${process.pid}_${Date.now()}`;
const publicDir = fileURLToPath(new URL('../public', import.meta.url));
const PASSWORD = 'correct horse battery';
let db;
let server;
let base;

function client() {
  const jar = {};
  return async (method, path, body, headers = {}) => {
    const raw = body instanceof Uint8Array;
    const res = await fetch(base + path, {
      method,
      headers: {
        cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '),
        ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers,
      },
      body: raw ? body : body && JSON.stringify(body),
    });
    for (const cookie of res.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie);
      jar[name] = value;
    }
    const text = await res.text();
    return { status: res.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
  };
}

const shopper = client();
const admin = client();
const customer = { name: 'Test Buyer', phone: '0100 000 0000', address: '1 Test St' };
const product = {
  name: 'Fig & Ink', family: 'Fresh', notes: 'Fig leaf, ink', description: '', price: 900, stock: 10,
  size: 50, color: '#446655', shape: 'tall', reach: 1.5, wear: 5, live: true,
};
let keys = 0;
const order = (lines, expectedTotal, extra = {}) =>
  shopper('POST', '/api/orders', { key: `test-key-${keys += 1}`, ...customer, lines, expectedTotal, ...extra });
const stockOf = async id => (await admin('GET', `/api/admin/products/${id}`)).body.stock;

before(async () => {
  if (url) {
    const { default: pg } = await import('pg');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.end();
  }
  db = await openDb({ url, schema: url && schema });
  server = createApp({ db, publicDir }).createServer();
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.closeAllConnections();
  server.close();
  if (url) await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.close();
});

test('admin API is closed until someone signs in', async () => {
  for (const [method, path] of [['GET', '/api/admin/products'], ['POST', '/api/admin/products'], ['DELETE', '/api/admin/products/1'],
    ['GET', '/api/admin/orders'], ['PATCH', '/api/admin/orders/1'], ['PUT', '/api/admin/password'], ['GET', '/api/admin/overview']]) {
    assert.equal((await shopper(method, path)).status, 401, `${method} ${path}`);
  }
});

test('setup runs once, then sign-in needs the password', async () => {
  assert.equal((await admin('POST', '/api/admin/setup', { password: 'seven77' })).status, 422);
  assert.equal((await admin('POST', '/api/admin/setup', { password: PASSWORD })).status, 200);
  assert.equal((await shopper('POST', '/api/admin/setup', { password: 'another password' })).status, 409);
  assert.equal((await shopper('POST', '/api/admin/sign-in', { password: 'wrong password' })).status, 401);
  assert.equal((await admin('GET', '/api/admin/session')).body.signedIn, true);
});

test('requests from another site are refused', async () => {
  assert.equal((await admin('DELETE', '/api/admin/products/1', undefined, { origin: 'https://evil.example' })).status, 403);
});

test('products can be created, read, updated, hidden and deleted', async () => {
  const bad = await admin('POST', '/api/admin/products', { ...product, name: ' ', price: -1, color: 'red;' });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys(bad.body.fields), ['name', 'price', 'color']);

  const { body: made } = await admin('POST', '/api/admin/products', product);
  assert.equal(made.slug, 'fig-ink');
  assert.equal((await admin('POST', '/api/admin/products', product)).body.slug, 'fig-ink-2');

  const { body: saved } = await admin('PUT', `/api/admin/products/${made.id}`, { ...product, price: 950, stockWas: 10 });
  assert.equal(saved.price, 950);
  assert.equal(saved.slug, 'fig-ink');

  await admin('PATCH', `/api/admin/products/${made.id}`, { live: false });
  assert.ok(!(await shopper('GET', '/api/products')).body.some(p => p.id === made.id));

  assert.equal((await admin('DELETE', `/api/admin/products/${made.id}`)).status, 200);
  assert.equal((await admin('GET', `/api/admin/products/${made.id}`)).status, 404);
});

test('a stock edit keeps sales made while the form was open', async () => {
  const { body: made } = await admin('POST', '/api/admin/products', { ...product, name: 'Race' });
  assert.equal((await order([{ id: made.id, qty: 2 }], 1800)).status, 200);
  const { body } = await admin('PATCH', `/api/admin/products/${made.id}`, { stock: 15, stockWas: 10 });
  assert.equal(body.stock, 13);
});

test('photos are checked by content and removed with the product', async () => {
  const { body: made } = await admin('POST', '/api/admin/products', { ...product, name: 'Photo' });
  const path = `/api/admin/products/${made.id}/photo`;
  assert.equal((await admin('PUT', path, new TextEncoder().encode('<svg onload=alert(1)>'))).status, 422);
  assert.equal((await admin('PUT', path, new Uint8Array(4 * 1024 * 1024 + 1))).status, 413);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const { body } = await admin('PUT', path, png);
  assert.equal((await shopper('GET', body.photo)).status, 200);
  await admin('DELETE', `/api/admin/products/${made.id}`);
  assert.equal((await shopper('GET', body.photo)).status, 404);
  assert.equal((await db.query('SELECT 1 FROM photos')).length, 0);
});

test('an order takes stock, applies the code and is only visible to its buyer', async () => {
  const before = await stockOf(1);
  const quote = (await shopper('POST', '/api/quote', { lines: [{ id: 1, qty: 2 }], code: 'welcome10' })).body;
  assert.equal(quote.total, 3330);
  const { status, body } = await order([{ id: 1, qty: 2 }], 3330, { code: 'welcome10' });
  assert.equal(status, 200);
  assert.equal(body.discount, 370);
  assert.equal(await stockOf(1), before - 2);
  assert.ok((await shopper('GET', '/api/orders')).body.some(o => o.id === body.id));
  assert.deepEqual((await client()('GET', '/api/orders')).body, []);
});

test('sending the same order twice places it once', async () => {
  const before = await stockOf(4);
  const same = { key: 'repeat-key-1' };
  const first = await order([{ id: 4, qty: 1 }], 1500, same);
  const second = await order([{ id: 4, qty: 1 }], 1500, same);
  assert.equal(first.body.id, second.body.id);
  assert.equal(await stockOf(4), before - 1);
});

test('orders are refused when stock, price, code or details are wrong', async () => {
  assert.equal((await order([{ id: 3, qty: 99 }], 257400)).status, 409);
  assert.equal((await order([{ id: 5, qty: 1 }], 1950)).status, 409);
  assert.equal((await order([{ id: 1, qty: 1 }], 1)).status, 409);
  assert.equal((await order([{ id: 1, qty: -1 }], 1850)).status, 422);
  assert.equal((await order([{ id: 1, qty: 1 }], 1850, { code: 'NOPE' })).body.fields.code.length > 0, true);
  assert.equal((await order([{ id: 1, qty: 1 }], 1850, { phone: 'abc' })).body.fields.phone.length > 0, true);
  assert.equal((await order([], 0)).status, 422);
});

test('cancelling returns stock and reopening needs it', async () => {
  const { body: placed } = await order([{ id: 3, qty: 3 }], 7800);
  assert.equal(await stockOf(3), 0);
  const path = `/api/admin/orders/${placed.id}`;
  await admin('PATCH', path, { status: 'Cancelled' });
  await admin('PATCH', path, { status: 'Cancelled' });
  assert.equal(await stockOf(3), 3);
  await admin('PATCH', '/api/admin/products/3', { stock: 1 });
  assert.equal((await admin('PATCH', path, { status: 'New' })).status, 409);
  await admin('PATCH', '/api/admin/products/3', { stock: 4 });
  assert.equal((await admin('PATCH', path, { status: 'Shipped' })).status, 200);
  assert.equal(await stockOf(3), 1);
});

test('deleting a product keeps past orders readable', async () => {
  const { body: placed } = await order([{ id: 6, qty: 1 }], 3400);
  await admin('DELETE', '/api/admin/products/6');
  assert.equal((await admin('GET', `/api/admin/orders/${placed.id}`)).body.items[0].name, 'Oud Ledger');
  assert.equal((await admin('PATCH', `/api/admin/orders/${placed.id}`, { status: 'Cancelled' })).status, 200);
});

test('discount codes can be managed and switched off', async () => {
  assert.equal((await admin('POST', '/api/admin/discounts', { code: 'eid25', percent: 25, active: true })).status, 200);
  assert.equal((await admin('POST', '/api/admin/discounts', { code: 'EID25', percent: 5, active: true })).status, 422);
  const eid = (await admin('GET', '/api/admin/discounts')).body.find(d => d.code === 'EID25');
  await admin('PUT', `/api/admin/discounts/${eid.id}`, { ...eid, active: false });
  assert.ok((await shopper('POST', '/api/quote', { lines: [{ id: 1, qty: 1 }], code: 'EID25' })).body.codeError);
  assert.equal((await admin('DELETE', `/api/admin/discounts/${eid.id}`)).status, 200);
});

test('files outside the public folder are not served', async () => {
  const res = await shopper('GET', '/..%2fpackage.json');
  assert.ok(!String(JSON.stringify(res.body)).includes('"name": "sillage"'));
  assert.equal((await shopper('GET', '/uploads/..%2fpackage.json')).status, 404);
});

test('changing the password ends other sessions', async () => {
  const other = client();
  await other('POST', '/api/admin/sign-in', { password: PASSWORD });
  assert.equal((await admin('PUT', '/api/admin/password', { current: 'nope nope nope', password: 'a brand new one' })).status, 422);
  assert.equal((await admin('PUT', '/api/admin/password', { current: PASSWORD, password: 'a brand new one' })).status, 200);
  assert.equal((await other('GET', '/api/admin/orders')).status, 401);
  assert.equal((await admin('GET', '/api/admin/orders')).status, 200);
  await admin('POST', '/api/admin/sign-out', {});
  assert.equal((await admin('GET', '/api/admin/orders')).status, 401);
});

test('repeated wrong passwords are locked out', async () => {
  const guesser = client();
  let last;
  for (let i = 0; i < 10; i += 1) last = await guesser('POST', '/api/admin/sign-in', { password: 'wrong password' });
  assert.equal(last.status, 429);
});

test('two shoppers racing for the last bottle: one gets it', async () => {
  const [{ id }] = await db.query("UPDATE products SET stock = 1 WHERE slug = 'rose-of-faiyum' RETURNING id");
  const results = await Promise.all(Array.from({ length: 5 }, () => order([{ id, qty: 1 }], 2200)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409, 409, 409, 409]);
  const [{ stock }] = await db.query('SELECT stock FROM products WHERE id = $1', [id]);
  assert.equal(stock, 0);
});

test('the shop\'s pages arrive already written', async () => {
  const [{ id }] = await db.query('SELECT id FROM products ORDER BY id LIMIT 1');
  await db.query('UPDATE products SET description = $2 WHERE id = $1', [id, '</script><b>hi']);
  const template = '<title>Sillage</title>\n<script src="/boot.js"></script>\n<body>\n<header id="chrome"></header>\n<main id="main" tabindex="-1"></main>\n</body>';
  const hosted = createApp({ db, template }).createServer();
  await new Promise(done => hosted.listen(0, '127.0.0.1', done));
  const get = async path => { const r = await fetch(`http://127.0.0.1:${hosted.address().port}${path}`); return { text: await r.text(), cache: r.headers.get('cache-control') }; };
  const [product] = await db.query('SELECT * FROM products WHERE id = $1', [id]);

  const home = await get('/');
  assert.match(home.text, /data-stage/);
  assert.match(home.cache, /s-maxage/);
  const page = await get(`/perfume/${product.slug}`);
  assert.ok(page.text.includes(`<title>${product.name} | Sillage</title>`));
  assert.ok(!page.text.includes('</script><b>hi') && !page.text.includes('<b>hi'));
  assert.ok(JSON.parse(/id="products">(.*?)<\/script>/s.exec(page.text)[1]).some(p => p.id === id && p.description === '</script><b>hi'));
  const missing = await get('/perfume/nothing-here');
  assert.equal(missing.text, template);
  assert.equal(missing.cache, 'no-store');
  assert.match((await get('/api/products?latest')).cache, /no-store/);
  hosted.closeAllConnections();
  hosted.close();
});
