// Packs public/ into dist/ for the live site: a few small files whose names change with their content,
// so browsers keep them for good. Local runs use public/ directly and need no build.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');

let page = readFileSync('public/index.html', 'utf8');
const sheets = [...page.matchAll(/<link rel="stylesheet" href="(.+?)">\n/g)];
const shared = { bundle: true, minify: true, metafile: true, outdir: 'dist/assets', entryNames: '[name]-[hash]', target: 'es2022', external: ['/fonts/*'] };

const css = await build({ ...shared, stdin: { contents: sheets.map(([, href]) => `@import "./public${href}";`).join('\n'), loader: 'css', resolveDir: '.', sourcefile: 'site.css' } });
const boot = await build({ ...shared, entryPoints: ['public/js/boot.js'] });
const app = await build({ ...shared, entryPoints: ['public/js/app.js'], format: 'esm', splitting: true, chunkNames: '[name]-[hash]' });

const outputs = Object.entries(app.metafile.outputs);
const first = result => `/assets/${basename(Object.keys(result.metafile.outputs)[0])}`;
const [entry, main] = outputs.find(([, o]) => o.entryPoint === 'public/js/app.js');
const now = main.imports.filter(i => i.kind === 'import-statement').map(i => i.path);
// The 3D code is fetched early too, but behind everything the page needs to appear.
const three = new Set();
const follow = path => {
  if (three.has(path) || now.includes(path) || path === entry) return;
  three.add(path);
  app.metafile.outputs[path].imports.filter(i => i.kind === 'import-statement').forEach(i => follow(i.path));
};
outputs.filter(([, o]) => o.entryPoint?.startsWith('public/js/three/')).forEach(([path]) => follow(path));

const preload = (path, extra = '') => `<link rel="modulepreload" href="/assets/${basename(path)}"${extra}>\n`;
// Styles travel inside the page, so it can be drawn from the very first response.
const styles = readFileSync(Object.keys(css.metafile.outputs)[0], 'utf8').trim();
sheets.forEach(([tag], i) => { page = page.replace(tag, () => (i ? '' : `<style>${styles}</style>\n`)); });
page = page
  .replace('/js/boot.js', first(boot))
  .replace('<script type="module" src="/js/app.js"></script>\n', `<script type="module" src="/assets/${basename(entry)}"></script>\n`
    + now.map(path => preload(path)).join('') + [...three].map(path => preload(path, ' fetchpriority="low"')).join(''));

// Not called index.html, or the host would serve it for / instead of the written page.
writeFileSync('dist/shell.html', page);
cpSync('public/icon.svg', 'dist/icon.svg');
cpSync('public/fonts', 'dist/fonts', { recursive: true });
