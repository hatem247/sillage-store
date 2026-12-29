import { bag } from './bag.js';
import { isFull, labelOf } from './buttons.js';
import { world } from './color.js';
import { html } from './html.js';
import { icon } from './icons.js';
import { dropIntoCart } from './motion.js';
import { announce } from './ui.js';

/** Wires every add and favourite button inside a view. */
export function bindBuying(root, find, { quantity = () => 1, onFavourite } = {}) {
  root.addEventListener('click', event => {
    const add = event.target.closest('[data-add]');
    const favourite = event.target.closest('[data-favourite]');
    if (add) {
      const product = find(Number(add.dataset.add));
      const next = Math.min(product.stock, bag.qty(product.id) + quantity());
      dropIntoCart(add, world(product.color).liquid);
      bag.set(product.id, next);
      announce(`${product.name} added. ${next} in your cart.`);
      add.innerHTML = html`${icon('check')} Added`;
      clearTimeout(add.timer);
      add.timer = setTimeout(() => {
        // The stage reuses one button for every perfume, so this reads whichever it shows now.
        const current = find(Number(add.dataset.add));
        add.textContent = labelOf(current);
        add.disabled = !current.stock || isFull(current);
      }, 1200);
    }
    if (favourite) {
      const id = Number(favourite.dataset.favourite);
      bag.toggleFavourite(id);
      favourite.setAttribute('aria-pressed', bag.isFavourite(id));
      if (bag.isFavourite(id)) favourite.querySelector('.icon').animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' });
      onFavourite?.();
    }
  });
}

/** Points one set of buttons at another product. */
export function retarget(root, product) {
  const add = root.querySelector('[data-add]');
  clearTimeout(add.timer);
  add.dataset.add = product.id;
  add.textContent = labelOf(product);
  add.disabled = !product.stock || isFull(product);
  const favourite = root.querySelector('[data-favourite]');
  favourite.dataset.favourite = product.id;
  favourite.setAttribute('aria-pressed', bag.isFavourite(product.id));
  favourite.setAttribute('aria-label', `Favourite ${product.name}`);
}
