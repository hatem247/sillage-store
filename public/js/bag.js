// The cart and favourites live in this browser. Prices and stock always come from the server.
const KEY = 'sillage.bag';
const listeners = new Set();
let state = { cart: {}, favourites: [] };

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.cart && Array.isArray(saved.favourites)) state = saved;
  } catch { /* Storage is blocked or damaged: keep going in memory. */ }
}
function commit() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Lasts until the page closes. */ }
  listeners.forEach(fn => fn());
}
read();
globalThis.window?.addEventListener('storage', e => { if (e.key === KEY) { read(); listeners.forEach(fn => fn()); } });

export const bag = {
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  count: () => Object.values(state.cart).reduce((sum, n) => sum + n, 0),
  qty: id => state.cart[id] ?? 0,
  set(id, qty) {
    if (qty > 0) state.cart[id] = qty; else delete state.cart[id];
    commit();
  },
  clear() { state.cart = {}; commit(); },
  lines: () => Object.entries(state.cart).map(([id, qty]) => ({ id: Number(id), qty })),
  isFavourite: id => state.favourites.includes(id),
  toggleFavourite(id) {
    state.favourites = bag.isFavourite(id) ? state.favourites.filter(x => x !== id) : [...state.favourites, id];
    commit();
  },
  /** Matches the cart to what is really for sale. Returns the names or counts that changed. */
  reconcile(products) {
    const changes = [];
    for (const { id, qty } of bag.lines()) {
      const product = products.find(p => p.id === id);
      const available = product?.stock ?? 0;
      if (qty <= available) continue;
      changes.push(!product ? 'A perfume in your cart is no longer sold, so we removed it.'
        : available ? `Only ${available} of ${product.name} left, so we updated your cart.`
          : `${product.name} sold out, so we removed it from your cart.`);
      if (available) state.cart[id] = available; else delete state.cart[id];
    }
    if (changes.length) commit();
    return changes;
  },
};
