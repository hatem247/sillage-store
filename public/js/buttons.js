import { bag } from './bag.js';
import { html } from './html.js';
import { icon } from './icons.js';

export const isFull = product => product.stock > 0 && bag.qty(product.id) >= product.stock;
export const labelOf = product => (!product.stock ? 'Sold out' : isFull(product) ? 'All in your cart' : 'Add to cart');

export const buyButton = (product, className = '') => html`<button type="button" class="btn ${className}" data-add="${product.id}" ${(!product.stock || isFull(product)) && html`disabled`}>${labelOf(product)}</button>`;

export const favouriteButton = product => html`<button type="button" class="icon-btn fav" data-favourite="${product.id}"
  aria-pressed="${String(bag.isFavourite(product.id))}" aria-label="Favourite ${product.name}">${icon('heart')}</button>`;
