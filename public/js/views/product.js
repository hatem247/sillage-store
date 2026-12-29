import { bag } from '../bag.js';
import { enhanceBottles, load3d } from '../bottles.js';
import { bindBuying } from '../buy.js';
import { catalog } from '../catalog.js';
import { html } from '../html.js';
import { reducedMotion } from '../motion.js';
import { productPage } from './pages.js';

export async function productView(slug) {
  const products = await catalog.load();
  const p = products.find(x => x.slug === slug);
  if (!p) {
    return {
      title: 'Perfume not found',
      html: html`<div class="wrap page"><div class="empty"><h1>Perfume not found</h1><p>It may have been taken off the shelf.</p><a class="btn main" href="/">Browse perfumes</a></div></div>`,
    };
  }
  return {
    title: p.name,
    world: p.color,
    html: productPage(p, products),

    mount(root) {
      let qty = 1;
      let stage;
      let gone = false;
      const row = root.querySelector('.buy-row');
      const steps = [...row.querySelectorAll('[data-qty]')];
      const update = () => {
        const room = Math.max(1, p.stock - bag.qty(p.id));
        qty = Math.min(Math.max(1, qty), room);
        row.querySelector('output').textContent = qty;
        steps[0].disabled = qty <= 1;
        steps[1].disabled = qty >= room;
      };
      row.addEventListener('click', event => {
        const step = event.target.closest('[data-qty]');
        if (step) { qty += Number(step.dataset.qty); update(); }
      });
      bindBuying(root, catalog.find, { quantity: () => { const chosen = qty; qty = 1; return chosen; } });
      update();

      const host = root.querySelector('[data-host]');
      load3d().then(engine => {
        if (!engine || gone) return;
        const calm = reducedMotion();
        stage = engine.mountStage(host, [p], {
          word: false, calm, shift: view => (matchMedia('(min-width: 901px)').matches ? view.w * -0.2 : 0),
          onSpray: () => {
            if (calm) return;
            root.querySelector('[data-plume]').animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 1500, delay: 500, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
          },
        });
        root.querySelector('[data-tools]').hidden = calm;
      });
      root.querySelector('[data-spray]').addEventListener('click', () => stage?.spray());
      const stopBottles = enhanceBottles(root, catalog.find);
      const stopBag = bag.onChange(update);
      return () => { gone = true; stage?.destroy(); stopBottles(); stopBag(); };
    },
  };
}
