import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { createAuth } from './auth.js';
import { createDiscounts } from './discounts.js';
import { UserError } from './errors.js';
import { createOrders } from './orders.js';
import { createPages } from './pages.js';
import { createProducts } from './products.js';

const JSON_LIMIT = 64 * 1024;
const PHOTO_LIMIT = 4 * 1024 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; '),
};

/** Behind Vercel the socket belongs to its proxy, which sets this header itself and drops any forged one. */
const addressOf = req => (process.env.VERCEL && req.headers['x-real-ip']) || req.socket.remoteAddress;

function readBody(req, limit) {
  return new Promise((done, fail) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
    });
    req.on('end', () => (size > limit
      ? fail(new UserError(413, `That file is too large. The limit is ${Math.floor(limit / 1024 / 1024)} MB.`))
      : done(Buffer.concat(chunks))));
    req.on('error', fail);
  });
}

async function readJson(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new UserError(415, 'Send JSON.');
  try {
    const value = JSON.parse(await readBody(req, JSON_LIMIT));
    if (value && typeof value === 'object') return value;
  } catch (error) {
    if (error instanceof UserError) throw error;
  }
  throw new UserError(400, 'The request could not be read.');
}

const readCookies = req => Object.fromEntries(
  (req.headers.cookie ?? '').split(/;\s*/).filter(Boolean).map(pair => {
    const at = pair.indexOf('=');
    return [pair.slice(0, at), pair.slice(at + 1)];
  }));

// Vercel's edge answers with its copy at once and fetches a new one afterwards.
const EDGE = 'public, max-age=0, s-maxage=5, stale-while-revalidate=604800';

/**
 * Without a publicDir it leaves files to the host. With a template (the built index page)
 * the shop's pages are sent already written instead of being built in the browser.
 */
export function createApp({ db, publicDir, template, secureCookies = false }) {
  const auth = createAuth(db);
  const render = template && createPages(template);
  const products = createProducts(db);
  const discounts = createDiscounts(db);
  const orders = createOrders(db);

  const setCookie = (res, name, value, maxAge, sameSite) => res.appendHeader('Set-Cookie',
    `${name}=${value}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`);
  const startSession = (res, { token, maxAge }) => {
    setCookie(res, 'admin', token, maxAge, 'Strict');
    return { ok: true };
  };
  const visitorOf = ({ cookies, res }) => {
    if (/^[0-9a-f]{32}$/.test(cookies.visitor ?? '')) return cookies.visitor;
    const visitor = randomBytes(16).toString('hex');
    setCookie(res, 'visitor', visitor, 365 * 24 * 60 * 60, 'Lax');
    return visitor;
  };

  // [method, path pattern, handler]. Everything under /api/admin/ needs a session unless marked open.
  const routes = [
    ['GET', '/api/products', async c => {
      const list = await products.listLive();
      // ?latest always comes from the database.
      if (!c.req.url.includes('?latest')) c.res.setHeader('Cache-Control', EDGE);
      return list;
    }],
    ['POST', '/api/quote', async c => orders.quote(await readJson(c.req))],
    ['GET', '/api/orders', c => orders.listFor(visitorOf(c))],
    ['POST', '/api/orders', async c => orders.place(visitorOf(c), await readJson(c.req))],

    ['GET', '/api/admin/session', async c => ({ signedIn: await auth.isSignedIn(c.cookies.admin), needsSetup: await auth.needsSetup() }), 'open'],
    ['POST', '/api/admin/setup', async c => startSession(c.res, await auth.setup((await readJson(c.req)).password)), 'open'],
    ['POST', '/api/admin/sign-in', async c => startSession(c.res, await auth.signIn(c.ip, (await readJson(c.req)).password)), 'open'],
    ['POST', '/api/admin/sign-out', async c => {
      await auth.signOut(c.cookies.admin);
      setCookie(c.res, 'admin', '', 0, 'Strict');
      return { ok: true };
    }, 'open'],
    ['PUT', '/api/admin/password', async c => {
      const { current, password } = await readJson(c.req);
      return startSession(c.res, await auth.changePassword(c.ip, current, password));
    }],

    ['GET', '/api/admin/overview', () => orders.overview()],
    ['GET', '/api/admin/products', () => products.listAll()],
    ['POST', '/api/admin/products', async c => products.create(await readJson(c.req))],
    ['GET', '/api/admin/products/:id', c => products.get(c.id)],
    ['PUT', '/api/admin/products/:id', async c => products.update(c.id, await readJson(c.req))],
    ['PATCH', '/api/admin/products/:id', async c => products.patch(c.id, await readJson(c.req))],
    ['DELETE', '/api/admin/products/:id', async c => { await products.remove(c.id); return { ok: true }; }],
    ['PUT', '/api/admin/products/:id/photo', async c => products.setPhoto(c.id, await readBody(c.req, PHOTO_LIMIT))],
    ['DELETE', '/api/admin/products/:id/photo', c => products.clearPhoto(c.id)],

    ['GET', '/api/admin/orders', () => orders.listAll()],
    ['GET', '/api/admin/orders/:id', c => orders.get(c.id)],
    ['PATCH', '/api/admin/orders/:id', async c => orders.setStatus(c.id, (await readJson(c.req)).status)],

    ['GET', '/api/admin/discounts', () => discounts.list()],
    ['POST', '/api/admin/discounts', async c => { await discounts.create(await readJson(c.req)); return { ok: true }; }],
    ['PUT', '/api/admin/discounts/:id', async c => { await discounts.update(c.id, await readJson(c.req)); return { ok: true }; }],
    ['DELETE', '/api/admin/discounts/:id', async c => { await discounts.remove(c.id); return { ok: true }; }],
  ].map(([method, pattern, handler, access]) => ({
    method, handler, open: access === 'open',
    match: new RegExp(`^${pattern.replace(':id', '(\\d{1,15})')}$`),
  }));

  async function handleApi(req, res, path) {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': (status === 200 && res.getHeader('Cache-Control')) || 'no-store' });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
        throw new UserError(403, 'This request came from another site.');
      }
      const cookies = readCookies(req);
      if (path.startsWith('/api/admin/')
        && !routes.some(r => r.open && r.method === req.method && r.match.test(path))
        && !await auth.isSignedIn(cookies.admin)) {
        throw new UserError(401, 'Your session has ended. Sign in again.');
      }
      for (const route of routes) {
        const found = route.method === req.method && route.match.exec(path);
        if (!found) continue;
        const body = await route.handler({ req, res, cookies, ip: addressOf(req), id: Number(found[1]) });
        return send(200, body);
      }
      throw new UserError(404, 'There is nothing at this address.');
    } catch (error) {
      if (error instanceof UserError) return send(error.status, { error: error.message, fields: error.fields });
      console.error(error);
      return send(500, { error: 'Something failed on our side. Try again.' });
    }
  }

  async function sendPage(req, res) {
    let page = null;
    try {
      page = render(new URL(req.url, 'http://localhost'), await products.listLive());
    } catch (error) {
      if (error instanceof URIError) throw error;
      console.error(error); // The plain page still loads, and says what is wrong.
    }
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': page ? EDGE : 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : page ?? template);
  }

  async function sendPhoto(res, name) {
    const bytes = /^[0-9a-f]{24}\.(jpg|png|webp)$/.test(name) && await products.photo(name);
    if (!bytes) return res.writeHead(404).end();
    // A photo's name changes whenever the photo does, so it can be cached for good.
    res.writeHead(200, { 'Content-Type': TYPES[extname(name)], 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable' });
    return res.end(bytes);
  }

  async function sendFile(req, res, path) {
    const base = publicDir;
    const file = resolve(base, `.${path}`);
    const info = file.startsWith(resolve(base) + sep) ? await stat(file).catch(() => null) : null;
    if (!info?.isFile()) return false;
    const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const headers = { 'Cache-Control': 'no-cache', ETag: etag };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers).end();
      return true;
    }
    res.writeHead(200, { ...headers, 'Content-Length': info.size, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    if (req.method === 'HEAD') res.end();
    else pipeline(createReadStream(file), res, () => {});
    return true;
  }

  async function handle(req, res) {
    for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (path.startsWith('/api/')) return await handleApi(req, res, path);
      if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
      if (path.startsWith('/uploads/')) return await sendPhoto(res, path.slice(9));
      if (render && /^\/($|perfume\/)/.test(path)) return await sendPage(req, res);
      if (!publicDir) return res.writeHead(404).end();
      if (await sendFile(req, res, path)) return;
      if (/^\/(css|js|fonts|assets)\//.test(path)) return res.writeHead(404).end();
      // Every other address is a page; the browser router renders it.
      if (!await sendFile(req, res, '/index.html')) res.writeHead(404).end();
    } catch (error) {
      if (!(error instanceof URIError)) console.error(error);
      if (!res.headersSent) res.writeHead(error instanceof URIError ? 400 : 500);
      res.end();
    }
  }

  return { handle, createServer: () => http.createServer(handle) };
}
