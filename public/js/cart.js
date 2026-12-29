import { bag } from './bag.js';
import { bottle } from './bottle.js';
import { enhanceBottles } from './bottles.js';
import { catalog } from './catalog.js';
import { worldStyle } from './color.js';
import { html, money, plural } from './html.js';
import { icon } from './icons.js';
import { openDialog, toast } from './ui.js';

const lines = () => bag.lines().map(({ id, qty }) => ({ product: catalog.find(id), qty })).filter(l => l.product);

export const cartTotal = () => lines().reduce((sum, { product, qty }) => sum + product.price * qty, 0);

export const cartLines = lines;

const content = () => {
  const items = lines();
  if (!items.length) {
    return html`<div class="cart-body"><div class="empty"><p>Nothing here yet. Add a perfume and it will wait in this cart, on this browser.</p>
      <a class="btn" href="/" data-close>Browse perfumes</a></div></div>`;
  }
  return html`<ul class="cart-body">${items.map(({ product, qty }) => html`<li class="cart-line">
      <a href="/perfume/${encodeURIComponent(product.slug)}" class="cart-bottle" style="${worldStyle(product.color)}" data-bottle="${product.id}" data-zoom="1.12" data-close tabindex="-1" aria-hidden="true">${bottle(product, { label: false })}</a>
      <div><h3>${product.name}</h3><p class="soft small">${product.size} ml</p>
        <div class="stepper"><button type="button" class="icon-btn" data-step="-1" data-id="${product.id}" aria-label="${qty > 1 ? 'Remove one' : 'Remove'} ${product.name}">${icon(qty > 1 ? 'minus' : 'trash')}</button>
        <output>${qty}</output><button type="button" class="icon-btn" data-step="1" data-id="${product.id}" aria-label="Add one ${product.name}" ${qty >= product.stock && html`disabled`}>${icon('plus')}</button></div>
        ${qty >= product.stock && html`<p class="hint">That’s all we have.</p>`}</div>
      <span class="num">${money(product.price * qty)}</span></li>`)}</ul>
    <div class="cart-foot"><p><span>Total</span><strong class="num">${money(cartTotal())}</strong></p>
      <a class="btn main wide" href="/checkout" data-close>Check out</a></div>`;
};

export async function openCart() {
  const box = openDialog({ title: 'Your cart', drawer: true, body: content(), onClose: () => stop() });
  let stopBottles = () => {};
  const dress = () => { stopBottles(); stopBottles = enhanceBottles(body, catalog.find); };
  const body = box.querySelector('.dialog-body');
  const draw = () => {
    const active = document.activeElement?.dataset ?? {};
    body.innerHTML = content();
    dress();
    if (!active.step) return;
    const same = body.querySelector(`[data-id="${active.id}"][data-step="${active.step}"]:not(:disabled)`);
    (same ?? body.querySelector(`[data-id="${active.id}"]:not(:disabled)`) ?? box.querySelector('.dialog-head [data-close]')).focus();
  };
  const onStep = event => {
    const button = event.target.closest('[data-step]');
    if (!button) return;
    const id = Number(button.dataset.id);
    bag.set(id, bag.qty(id) + Number(button.dataset.step));
  };
  const unsubscribe = bag.onChange(draw);
  body.addEventListener('click', onStep);
  const stop = () => { unsubscribe(); stopBottles(); };
  dress();
  try {
    await catalog.refresh();
    if (body.isConnected) draw();
  } catch (error) {
    toast(error.message, { bad: true });
  }
}

export const cartLabel = () => (bag.count() ? `Cart, ${plural(bag.count(), 'bottle')}` : 'Cart, empty');
