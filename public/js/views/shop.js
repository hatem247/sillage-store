import { bag } from '../bag.js';
import { bottle, distance, metres } from '../bottle.js';
import { enhanceBottles, load3d } from '../bottles.js';
import { bindBuying, retarget } from '../buy.js';
import { catalog } from '../catalog.js';
import { wearWorld } from '../color.js';
import { html, plural } from '../html.js';
import { reducedMotion, rollText } from '../motion.js';
import { router } from '../router.js';
import { announce, reflow, trackMarker } from '../ui.js';
import { FAVOURITES, SORTS, STAGE_LIMIT, priceOf, readFilters, shopPage, summary } from './pages.js';
import { perfumePath, tile } from './tile.js';

let lastShown = 0; // Coming back from a perfume lands on the one you left.

function mountHero(root, line, start) {
  const section = root.querySelector('[data-stage]');
  const host = root.querySelector('[data-host]');
  const hint = root.querySelector('[data-hint]');
  const steps = [...root.querySelectorAll('[data-go]')];
  let at = start;
  let engine;
  let gone = false;

  const show = index => {
    at = lastShown = index;
    const p = line[index];
    wearWorld(section, p.color);
    wearWorld(document.body, p.color);
    const name = root.querySelector('[data-name]');
    name.href = perfumePath(p);
    rollText(name, p.name);
    rollText(root.querySelector('[data-notes]'), summary(p));
    rollText(root.querySelector('[data-price]'), priceOf(p));
    retarget(section, p);
    steps.forEach((b, i) => b.setAttribute('aria-current', i === index));
    if (!engine) {
      host.querySelector('.stage-word').textContent = p.name;
      host.querySelector('.stage-flat').innerHTML = bottle(p);
    }
  };
  const go = index => { if (engine) engine.go(index); else show(index); announce(line[index].name); };
  const step = by => (engine ? engine.step(by) : show((at + by + line.length) % line.length));

  section.addEventListener('click', event => {
    const button = event.target.closest('[data-go], [data-step]');
    if (!button) return;
    if (button.dataset.go) go(Number(button.dataset.go)); else step(Number(button.dataset.step));
  });
  section.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); step(event.key === 'ArrowLeft' ? -1 : 1); }
  });
  load3d().then(module => {
    if (!module || gone) { hint.hidden = !module; return; }
    engine = module.mountStage(host, line, {
      start: at, calm: reducedMotion(), onChange: show,
      onSpray: p => { rollText(hint, `${p.name} carries ${metres(p.reach)}, ${distance(p.reach)}`); },
    });
  });
  return () => { gone = true; engine?.destroy(); };
}

export async function shopView(_, url) {
  const products = await catalog.load();
  const line = products.slice(0, STAGE_LIMIT);
  const start = Math.min(lastShown, Math.max(0, line.length - 1));
  const { filters } = readFilters(products, url.searchParams);

  return {
    title: 'Sillage',
    world: line[start]?.color,
    html: shopPage(products, url.searchParams, start),

    mount(root) {
      const wall = root.querySelector('.wall');
      const none = root.querySelector('[data-none]');
      const tabs = root.querySelector('.tabs');
      const search = root.querySelector('[name="q"]');
      const nodes = new Map(products.map(p => {
        const holder = document.createElement('template');
        holder.innerHTML = tile(p);
        return [p.id, holder.content.firstElementChild];
      }));

      const matching = () => {
        const words = filters.q.toLowerCase().split(/\s+/).filter(Boolean);
        return products
          .filter(p => !filters.family || (filters.family === FAVOURITES ? bag.isFavourite(p.id) : p.family === filters.family))
          .filter(p => { const text = `${p.name} ${p.notes} ${p.family}`.toLowerCase(); return words.every(w => text.includes(w)); })
          .sort(SORTS[filters.sort][1]);
      };
      const draw = ({ quiet = false } = {}) => {
        const found = matching();
        reflow(wall, () => wall.replaceChildren(...found.map(p => nodes.get(p.id))));
        wall.hidden = !found.length;
        none.hidden = found.length > 0;
        if (!found.length) {
          none.innerHTML = !products.length ? html`<p>The shelf is empty right now. New perfumes will show up here.</p>`
            : filters.family === FAVOURITES && !filters.q ? html`<p>No favourites yet. Tap the heart on a perfume to keep it here.</p><button type="button" class="btn" data-reset>Show all perfumes</button>`
              : html`<p>No perfume matches${filters.q && html` “${filters.q}”`}. Try a single note, like cedar or rose.</p><button type="button" class="btn" data-reset>Show all perfumes</button>`;
        }
        if (!quiet) announce(plural(found.length, 'perfume'));
      };
      const marker = trackMarker(tabs, () => tabs.querySelector('[aria-pressed="true"]'));
      const setFamily = family => {
        filters.family = family;
        tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.family === family));
        marker.place();
      };

      tabs.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        setFamily(button.dataset.family);
        router.setQuery({ family: filters.family }, { push: true });
        draw();
      });
      search.addEventListener('input', () => { filters.q = search.value.trim(); router.setQuery({ q: filters.q }); draw(); });
      root.querySelector('[name="sort"]').addEventListener('change', event => { filters.sort = event.target.value; router.setQuery({ sort: filters.sort }); draw(); });
      none.addEventListener('click', event => {
        if (!event.target.closest('[data-reset]')) return;
        filters.q = search.value = '';
        setFamily('');
        router.setQuery({ q: '', family: '' });
        draw();
        search.focus();
      });
      bindBuying(root, catalog.find, { onFavourite: () => { if (filters.family === FAVOURITES) draw(); } });
      draw({ quiet: true });
      const stopStage = line.length ? mountHero(root, line, start) : () => {};
      // Tiles filtered out right now still need their pictures, so all of them are handed over.
      const shelf = { querySelectorAll: () => [...nodes.values()].map(node => node.querySelector('[data-bottle]')) };
      const stopBottles = enhanceBottles(shelf, catalog.find);
      return () => { marker.stop(); stopStage(); stopBottles(); };
    },
  };
}
