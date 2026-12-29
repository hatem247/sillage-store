import { bottle } from '../bottle.js';
import { buyButton, favouriteButton } from '../buttons.js';
import { worldStyle } from '../color.js';
import { html, money } from '../html.js';

export const perfumePath = product => `/perfume/${encodeURIComponent(product.slug)}`;

/** A perfume in its own colour. The whole tile is the link; the buttons sit above it. */
export const tile = p => html`<article class="tile ${!p.stock && 'gone'}" style="${worldStyle(p.color)}" data-turn data-morph>
  <div class="tile-bottle" data-bottle="${p.id}" data-zoom="0.95">${bottle(p)}</div>
  <div class="tile-text"><h3><a href="${perfumePath(p)}">${p.name}</a></h3><p>${p.notes}</p></div>
  <div class="tile-foot"><p><span class="num">${money(p.price)}</span><span class="small">${p.size} ml${p.stock > 0 && p.stock < 5 && html`, ${p.stock} left`}</span></p>
    <div class="tile-actions">${buyButton(p, 'on-world')}${favouriteButton(p)}</div></div></article>`;
