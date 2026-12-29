const SCHEMA = `
CREATE TABLE products (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  family text NOT NULL,
  notes text NOT NULL,
  description text NOT NULL DEFAULT '',
  price integer NOT NULL CHECK (price > 0),
  stock integer NOT NULL CHECK (stock >= 0),
  size integer NOT NULL CHECK (size > 0),
  color text NOT NULL,
  shape text NOT NULL,
  reach double precision NOT NULL,
  wear integer NOT NULL,
  live boolean NOT NULL DEFAULT true,
  photo text
);
CREATE TABLE photos (
  name text PRIMARY KEY,
  product_id integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  bytes bytea NOT NULL
);
CREATE INDEX photos_product ON photos(product_id);
CREATE TABLE discounts (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE,
  percent integer NOT NULL CHECK (percent BETWEEN 1 AND 90),
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_key text NOT NULL,
  visitor text NOT NULL,
  name text NOT NULL,
  phone text NOT NULL,
  address text NOT NULL,
  code text,
  subtotal integer NOT NULL,
  discount integer NOT NULL,
  total integer NOT NULL,
  status text NOT NULL DEFAULT 'New',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (visitor, request_key)
);
CREATE TABLE order_items (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id integer REFERENCES products(id) ON DELETE SET NULL,
  name text NOT NULL,
  size integer NOT NULL,
  price integer NOT NULL,
  qty integer NOT NULL CHECK (qty > 0)
);
CREATE INDEX order_items_order ON order_items(order_id);
CREATE INDEX order_items_product ON order_items(product_id);
CREATE TABLE admin (
  id integer PRIMARY KEY CHECK (id = 1),
  password text NOT NULL
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE TABLE sign_in_attempts (
  ip text PRIMARY KEY,
  count integer NOT NULL,
  resets_at timestamptz NOT NULL
);
`;

// The six perfumes and the WELCOME10 code from the original demo.
const SEED = [
  ['nile-vetiver', 'Nile Vetiver', 'Woody', 'Vetiver, grapefruit, cedar', 'Green and dry, with a bitter citrus edge that settles into clean wood.', 1850, 12, 50, '#8a9a4b', 'square', 1.5, 6],
  ['rose-of-faiyum', 'Rose of Faiyum', 'Floral', 'Damask rose, pink pepper, musk', 'A peppery rose, more stem than petal, on soft musk.', 2200, 8, 50, '#cf6b83', 'round', 2, 6],
  ['amber-souk', 'Amber Souk', 'Amber', 'Amber, saffron, vanilla', 'Warm resin and saffron with a little vanilla to round it off.', 2600, 3, 100, '#c47a22', 'faceted', 3.5, 10],
  ['salt-harbor', 'Salt Harbor', 'Fresh', 'Sea salt, sage, driftwood', 'Salt air and sage. Stays close to the skin and suits hot days.', 1500, 20, 50, '#5e9cae', 'tall', 1, 4],
  ['jasmine-night', 'Jasmine Night', 'Floral', 'Jasmine, neroli, sandalwood', 'Jasmine picked after dark, brightened with neroli.', 1950, 0, 50, '#d9c35a', 'round', 2.5, 7],
  ['oud-ledger', 'Oud Ledger', 'Woody', 'Oud, leather, tobacco', 'Old paper, leather and smoke. One spray is plenty.', 3400, 6, 100, '#6b3b2a', 'square', 4.5, 12],
];

/** Wraps a hosted Postgres. `schema` keeps test runs apart from real data. */
async function hosted(url, schema) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({
    connectionString: url, max: 5, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000,
    ...(schema ? { options: `-c search_path=${schema}` } : {}),
  });
  pool.on('error', error => console.error('Idle database connection failed', error));
  const on = target => async (text, params) => (await target.query(text, params)).rows;
  return {
    query: on(pool),
    async tx(work) {
      const client = await pool.connect();
      let broken;
      try {
        await client.query('BEGIN');
        const result = await work(on(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(failure => { broken = failure; });
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

/** Runs Postgres inside this process, storing to a folder. Used on your own computer and in tests. */
async function embedded(folder) {
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = await PGlite.create(folder);
  const on = target => async (text, params) => (await target.query(text, params)).rows;
  return { query: on(lite), tx: work => lite.transaction(client => work(on(client))), close: () => lite.close() };
}

export async function openDb({ url, schema, folder }) {
  const db = url ? await hosted(url, schema) : await embedded(folder);
  const ready = async q => (await q("SELECT to_regclass('products') IS NOT NULL AS yes"))[0].yes;
  if (await ready(db.query)) return db;
  await db.tx(async q => {
    // Two servers can start at once on an empty database; only one should build it.
    await q('SELECT pg_advisory_xact_lock(727001)');
    if (await ready(q)) return;
    for (const statement of SCHEMA.split(';')) if (statement.trim()) await q(statement);
    for (const row of SEED) {
      await q(`INSERT INTO products (slug, name, family, notes, description, price, stock, size, color, shape, reach, wear)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`, row);
    }
    await q("INSERT INTO discounts (code, percent) VALUES ('WELCOME10', 10)");
  });
  return db;
}
