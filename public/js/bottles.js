// Upgrades flat drawings to photographs of the 3D model. If a browser can't do 3D, the drawings simply stay.
import { reducedMotion } from './motion.js';

let loading;

/** Loads the 3D code once, after the page is on screen. Resolves to null when this browser can't run it. */
export function load3d() {
  if (!('WebGL2RenderingContext' in window)) return Promise.resolve(null);
  loading ??= (async () => {
    const files = Promise.all([import('./three/stage.js'), import('./three/stills.js'), import('./three/studio.js')]);
    await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
    const [stage, stills, studio] = await files;
    await Promise.all([studio.prepareStudio(), studio.fonts()]);
    return { ...stage, ...stills };
  })().catch(error => { console.info('Showing flat bottles:', error.message); return null; });
  return loading;
}

/** Resolves once the browser has nothing more urgent to do. */
const calmMoment = () => new Promise(done => (window.requestIdleCallback ? requestIdleCallback(done, { timeout: 1500 }) : setTimeout(done, 200)));

const queue = [];
let busy = false;
function next() {
  const job = queue.shift();
  if (!job) { busy = false; return; }
  busy = true;
  requestAnimationFrame(() => {
    try { job(); } catch (error) { console.error(error); }
    next();
  });
}
const later = job => { queue.push(job); if (!busy) next(); };

/** Finds every [data-bottle] in `root`, draws it in 3D as it comes into view, and turns it to follow the pointer. */
export function enhanceBottles(root, find) {
  const ac = new AbortController();
  let watcher;
  const holders = [...root.querySelectorAll('[data-bottle]')];
  if (!holders.length) return () => {};
  load3d().then(async engine => {
    if (!engine) return;
    await calmMoment();
    await engine.prepareStills(find(Number(holders[0].dataset.bottle)));
    if (ac.signal.aborted) return;
    const paint = (holder, options) => {
      const product = find(Number(holder.dataset.bottle));
      if (!product || !holder.isConnected) return;
      let canvas = holder.querySelector('canvas');
      if (!canvas) { canvas = document.createElement('canvas'); canvas.className = 'still'; holder.append(canvas); }
      if (engine.drawStill(canvas, product, { zoom: Number(holder.dataset.zoom) || 1, ...options })) holder.classList.add('is-3d');
    };
    // Pictures near the screen repaint at once, so they are ready for the theme's change of scene.
    addEventListener('themechange', () => holders.forEach(holder => {
      if (!holder.classList.contains('is-3d')) return;
      const box = holder.getBoundingClientRect();
      if (box.bottom > 0 && box.top < innerHeight) paint(holder); else watcher.observe(holder);
    }), { signal: ac.signal });
    watcher = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      watcher.unobserve(entry.target);
      later(() => paint(entry.target));
    }), { rootMargin: '300px' });
    holders.forEach(holder => {
      watcher.observe(holder);
      const tile = holder.closest('[data-turn]');
      if (!tile || reducedMotion() || !matchMedia('(hover: hover)').matches) return;
      const rest = { yaw: -0.35, pitch: 0.04 };
      const now = { ...rest };
      let goal = rest;
      let frame = 0;
      const step = () => {
        now.yaw += (goal.yaw - now.yaw) * 0.12;
        now.pitch += (goal.pitch - now.pitch) * 0.12;
        paint(holder, now);
        const still = Math.abs(goal.yaw - now.yaw) + Math.abs(goal.pitch - now.pitch) < 0.004;
        frame = still || ac.signal.aborted ? 0 : requestAnimationFrame(step);
      };
      const aim = target => { goal = target; frame ||= requestAnimationFrame(step); };
      tile.addEventListener('pointermove', e => {
        const box = tile.getBoundingClientRect();
        aim({ yaw: ((e.clientX - box.left) / box.width - 0.5) * 2.4, pitch: ((e.clientY - box.top) / box.height - 0.5) * 0.45 });
      }, { signal: ac.signal });
      tile.addEventListener('pointerleave', () => aim(rest), { signal: ac.signal });
    });
  });
  return () => { ac.abort(); watcher?.disconnect(); };
}
