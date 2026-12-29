// Vercel's entry point: the shop's pages, /api and /uploads. Everything else is a file from the build.
import { readFile } from 'node:fs/promises';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';

let starting;

async function start() {
  const { DATABASE_URL } = process.env;
  if (!DATABASE_URL) throw new Error('DATABASE_URL must be set');
  const template = await readFile(new URL('../dist/shell.html', import.meta.url), 'utf8');
  return createApp({ db: await openDb({ url: DATABASE_URL }), template, secureCookies: true });
}

export default async function handler(req, res) {
  starting ??= start();
  let app;
  try {
    app = await starting;
  } catch (error) {
    starting = undefined; // Try again on the next request.
    console.error(error);
    res.writeHead(503, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'The store is not reachable right now. Try again in a minute.' }));
  }
  return app.handle(req, res);
}
