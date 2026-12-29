// The shop's pages as plain markup. Browsers use these, and so does the server,
// which sends the first page already written so it shows at once. Nothing here may touch the DOM.
import { bottle, distance, metres, ruler } from '../bottle.js';
import { buyButton, favouriteButton } from '../buttons.js';
import { worldStyle } from '../color.js';
import { html, money } from '../html.js';
import { icon } from '../icons.js';
import { perfumePath, tile } from './tile.js';

export const FAVOURITES = 'favourites';
export const STAGE_LIMIT = 8;
export const SORTS = {
  '': ['Featured', () => 0],
  low: ['Price: low to high', (a, b) => a.price - b.price],
  high: ['Price: high to low', (a, b) => b.price - a.price],
  near: ['Stays closest', (a, b) => a.reach - b.reach],
  far: ['Carries furthest', (a, b) => b.reach - a.reach],
};

export const themeButton = html`<button type="button" class="icon-btn" data-theme-toggle aria-label="Switch light or dark">${icon('theme')}</button>`;

export const shopBar = html`<div class="wrap bar"><a class="logo" href="/">Sillage</a>
      <nav aria-label="Main"><a href="/">Perfumes</a><a href="/orders">My orders</a></nav>
      ${themeButton}<button type="button" class="cart-btn" data-cart>${icon('bag')}<span class="count num"></span></button></div>`;

export const summary = p => `${p.notes}. Carries ${metres(p.reach)}.`;
export const priceOf = p => `${money(p.price)}, ${p.size} ml`;

const stage = (line, at) => {
  const p = line[at];
  return html`<section class="stage" data-stage data-morph style="${worldStyle(p.color)}" aria-roledescription="carousel" aria-label="Featured perfumes">
    <h1 class="sr">Sillage perfumes</h1>
    <div class="stage-host" data-host><p class="stage-word" aria-hidden="true">${p.name}</p><div class="stage-flat">${bottle(p)}</div></div>
    <div class="stage-info"><h2><a href="${perfumePath(p)}" data-name>${p.name}</a></h2><p data-notes>${summary(p)}</p><p class="stage-price num" data-price>${priceOf(p)}</p>
      <div class="stage-actions">${buyButton(p, 'on-world')}${favouriteButton(p)}</div></div>
    <p class="stage-hint" data-hint>Tap the bottle to spray it</p>
    <div class="stage-nav"><button type="button" class="icon-btn" data-step="-1" aria-label="Previous perfume">${icon('back')}</button>
      <ol>${line.map((x, i) => html`<li><button type="button" data-go="${i}" aria-current="${String(i === at)}"><span>${x.name}</span></button></li>`)}</ol>
      <button type="button" class="icon-btn flip" data-step="1" aria-label="Next perfume">${icon('back')}</button></div></section>`;
};

const trails = products => html`<section class="reach" aria-labelledby="reach-title"><div class="wrap">
  <div class="reach-head"><h2 id="reach-title">How far does it follow you?</h2><p>Sillage is the trail a perfume leaves in the air. This is how far each of ours carries, an hour after you put it on.</p></div>
  <ol class="trails">${products.slice(0, STAGE_LIMIT).sort((a, b) => a.reach - b.reach).map(p => html`<li><a href="${perfumePath(p)}" style="${worldStyle(p.color)};--reach:${p.reach}">
    <span class="trail-name">${p.name}</span><span class="track"><span class="plume"></span><span class="trail-end num">${metres(p.reach)}</span></span><span class="sr">, ${distance(p.reach)}</span></a></li>`)}
    <li class="axis" aria-hidden="true">${ruler}</li></ol></div></section>`;

/** Reads the filters someone arrived with, ignoring any that don't exist. */
export function readFilters(products, params) {
  const families = [...new Set(products.map(p => p.family))].sort();
  const filters = {
    family: params.get('family') ?? '',
    q: params.get('q') ?? '',
    sort: params.get('sort') in SORTS ? params.get('sort') : '',
  };
  if (filters.family !== FAVOURITES && !families.includes(filters.family)) filters.family = '';
  return { families, filters };
}

export function shopPage(products, params, start = 0) {
  const line = products.slice(0, STAGE_LIMIT);
  const { families, filters } = readFilters(products, params);
  return html`${line.length ? stage(line, start) : html`<h1 class="sr">Sillage perfumes</h1>`}
  <section class="shop" id="perfumes" aria-labelledby="shop-title"><div class="wrap shop-head"><h2 id="shop-title">Find yours</h2>
    <div class="search">${icon('search')}<input class="input" type="search" name="q" value="${filters.q}" placeholder="Name or note" aria-label="Search perfumes"></div>
    <select class="select" name="sort" aria-label="Sort perfumes">${Object.entries(SORTS).map(([value, [label]]) => html`<option value="${value}" ${value === filters.sort && html`selected`}>${label}</option>`)}</select>
    <div class="tabs" role="group" aria-label="Scent family">${[['', 'All'], ...families.map(f => [f, f]), [FAVOURITES, 'Favourites']].map(([value, label]) =>
      html`<button type="button" data-family="${value}" aria-pressed="${String(value === filters.family)}">${label}</button>`)}<i class="marker"></i></div></div>
    <div class="wall"></div><div class="wrap"><div class="empty" data-none hidden></div></div></section>
  ${products.length > 0 && trails(products)}`;
}

export function productPage(p, products) {
  const others = products.filter(x => x.id !== p.id);
  const next = [...others.filter(x => x.family === p.family), ...others.filter(x => x.family !== p.family)].slice(0, 2);
  const notes = p.notes.split(',').map(n => n.trim()).filter(Boolean);
  return html`<section class="product" data-morph-target style="${worldStyle(p.color)};--reach:${p.reach}">
  <div class="product-host" data-host role="img" aria-label="${p.name} bottle in 3D"><div class="stage-flat">${bottle(p)}</div></div>
  <div class="product-text"><a class="back" href="/">${icon('back')} All perfumes</a>
    <h1>${p.name}</h1>${p.description && html`<p class="lead">${p.description}</p>`}
    <p class="product-price"><span class="num">${money(p.price)}</span><span>${p.size} ml</span></p>
    <div class="buy-row"><div class="stepper" ${!p.stock && html`hidden`}><button type="button" class="icon-btn" data-qty="-1" aria-label="One fewer" disabled>${icon('minus')}</button>
      <output aria-label="Quantity">1</output><button type="button" class="icon-btn" data-qty="1" aria-label="One more">${icon('plus')}</button></div>
      ${buyButton(p, 'on-world grow')}${favouriteButton(p)}</div>
    <p class="small">${p.stock === 0 ? 'Sold out for now.' : p.stock < 5 ? `Only ${p.stock} left.` : 'In stock.'} You pay in cash when it arrives.</p>
    <dl class="facts"><div><dt>Notes</dt><dd>${notes.join(', ')}</dd></div><div><dt>Family</dt><dd><a href="/?family=${encodeURIComponent(p.family)}">${p.family}</a></dd></div>
      <div><dt>Lasts</dt><dd>About ${p.wear} hours</dd></div></dl></div>
  <div class="product-tools" data-tools hidden><span class="small">Drag to turn</span><button type="button" class="btn" data-spray>${icon('spray')} Spray it</button></div></section>
<section class="reach" aria-labelledby="trail-title"><div class="wrap"><h2 id="trail-title">It follows you ${metres(p.reach)}, ${distance(p.reach)}</h2>
  <div class="one-trail" style="${worldStyle(p.color)};--reach:${p.reach}"><div class="track"><span class="plume" data-plume></span></div>${ruler}</div></div></section>
${next.length > 0 && html`<section class="next" aria-labelledby="next-title"><h2 id="next-title" class="wrap">Try these next</h2><div class="wall">${next.map(tile)}</div></section>`}`;
}
