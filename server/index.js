import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDb } from './db.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
const dataDir = process.env.DATA_DIR || join(root, 'data');
mkdirSync(dataDir, { recursive: true });

const db = await openDb({ url: process.env.DATABASE_URL, folder: join(dataDir, 'postgres') });
const app = createApp({
  db,
  publicDir: join(root, 'public'),
  secureCookies: process.env.SECURE_COOKIES === '1',
});

app.createServer().listen(port, host, () => {
  console.log(`Sillage is running at http://localhost:${port}`);
  console.log(`Admin: http://localhost:${port}/admin`);
});
