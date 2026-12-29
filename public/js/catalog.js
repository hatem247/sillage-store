import { api } from './api.js';
import { bag } from './bag.js';
import { toast } from './ui.js';

// The server sends the products inside the first page.
const sent = document.getElementById('products');
let products = sent ? JSON.parse(sent.textContent) : undefined;
let onStale = () => {};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export const catalog = {
  /** What is for sale, at once if possible. The latest version follows in the background. */
  async load() {
    products ??= await window.firstProducts ?? undefined;
    if (!products) return catalog.refresh();
    const shown = products;
    const path = location.pathname;
    catalog.refresh()
      .then(fresh => { if (!same(shown, fresh) && location.pathname === path) onStale(); })
      .catch(() => { /* What is on screen still works, and ordering checks again. */ });
    return shown;
  },
  /** The latest prices and stock, straight from the database. Corrects the cart if something in it ran out. */
  async refresh() {
    products = await api.get('/products?latest');
    const changes = bag.reconcile(products);
    if (changes.length) toast(changes.length === 1 ? changes[0] : 'Some perfumes in your cart ran out, so we updated it.');
    return products;
  },
  find: id => products?.find(p => p.id === id),
  /** Called when the page on screen turns out to be out of date. */
  whenStale(fn) { onStale = fn; },
};
