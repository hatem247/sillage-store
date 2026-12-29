import { reducedMotion } from './motion.js';

const root = document.documentElement;
let last;
let pending; // The page changes a moment after the click, so a quick second click has to count from here.

/** Flips light and dark. The new theme opens out from the button as a growing circle. */
export function switchTheme(button) {
  const next = (pending ?? root.dataset.theme) === 'dark' ? 'light' : 'dark';
  pending = next;
  const apply = () => {
    root.dataset.theme = next;
    if (pending === next) pending = undefined;
    dispatchEvent(new Event('themechange')); // The 3D scenes repaint before the new picture is taken.
  };
  try { localStorage.setItem('sillage.theme', next); } catch { /* Applies to this page only. */ }
  if (!document.startViewTransition || reducedMotion()) return apply();

  const box = button.getBoundingClientRect();
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theming');
  const change = document.startViewTransition(apply);
  change.ready.then(() => root.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
    { duration: 600, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
  ), () => {});
  const done = () => { if (last === change) root.classList.remove('theming'); };
  last = change;
  change.finished.then(done, done);
}
