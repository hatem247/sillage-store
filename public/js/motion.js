export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rolls old text up and out while the new text rises into its place. */
export function rollText(element, text) {
  if (element.textContent === text) return;
  if (reducedMotion()) { element.textContent = text; return; }
  element.getAnimations({ subtree: true }).forEach(a => a.cancel());
  const old = document.createElement('span');
  const fresh = document.createElement('span');
  old.className = 'roll-old';
  old.setAttribute('aria-hidden', 'true');
  old.textContent = element.dataset.now ?? element.textContent;
  fresh.className = 'roll-new';
  fresh.textContent = element.dataset.now = text;
  element.replaceChildren(old, fresh);
  old.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-70%)', opacity: 0 }], { duration: 220, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
  fresh.animate([{ transform: 'translateY(80%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: 90, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' })
    .finished.then(() => { element.textContent = text; }, () => {});
}

/** A drop of the perfume's own colour falls from where it was bought into the cart. */
export function dropIntoCart(from, colour) {
  const cart = document.querySelector('[data-cart]');
  if (!cart || !from || reducedMotion()) return;
  const a = from.getBoundingClientRect();
  const b = cart.getBoundingClientRect();
  const [x, y] = [b.left + b.width / 2 - (a.left + a.width / 2), b.top + b.height / 2 - (a.top + a.height / 2)];
  const path = document.createElement('div');
  path.className = 'drop';
  path.style.cssText = `left:${a.left + a.width / 2}px;top:${a.top + a.height / 2}px`;
  const bead = document.createElement('i');
  bead.style.background = colour;
  path.append(bead);
  document.body.append(path);
  const duration = Math.min(850, 480 + Math.hypot(x, y) * 0.35);
  // Sideways and upward speeds differ, which bends the path into an arc.
  path.animate([{ transform: 'none' }, { transform: `translateX(${x}px)` }], { duration, easing: 'cubic-bezier(.3,0,.7,1)', fill: 'forwards' });
  bead.animate([
    { transform: 'scale(.2)' },
    { transform: `translateY(${Math.min(-60, y * 0.35) * 0.5}px) scale(1.5)`, offset: 0.3 },
    { transform: `translateY(${y}px) scale(.55)` },
  ], { duration, easing: 'cubic-bezier(.35,0,.4,1)', fill: 'forwards' }).finished.then(() => {
    path.remove();
    cart.animate([{ transform: 'none' }, { transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' });
  });
}
