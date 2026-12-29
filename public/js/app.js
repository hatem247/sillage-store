import { api } from './api.js';
import { bag } from './bag.js';
import { cartLabel, openCart } from './cart.js';
import { catalog } from './catalog.js';
import { wearWorld } from './color.js';
import { html } from './html.js';
import { icon } from './icons.js';
import { router } from './router.js';
import { switchTheme } from './theme.js';
import { moveMarker, toast, trackMarker } from './ui.js';
import { checkoutView } from './views/checkout.js';
import { ordersView } from './views/orders.js';
import { shopBar, themeButton } from './views/pages.js';
import { productView } from './views/product.js';
import { shopView } from './views/shop.js';

const chrome = document.getElementById('chrome');
const foot = document.getElementById('foot');

const adminNav = [
  ['/admin', 'Overview', 'overview'], ['/admin/products', 'Products', 'bottle'], ['/admin/orders', 'Orders', 'orders'],
  ['/admin/discounts', 'Discounts', 'tag'], ['/admin/account', 'Password', 'lock'],
];
const admin = name => async (...args) => (await import(`./views/admin/${name}.js`)).default(...args);
const mountShopFooter = () => {
  foot.innerHTML = html`<div class="wrap"><div class="foot-row"><p>Order online, pay in cash when it arrives.</p><nav aria-label="Footer"><a href="/">Perfumes</a><a href="/orders">My orders</a><a href="/admin">Admin dashboard</a></nav></div><p class="foot-word" aria-hidden="true">Sillage</p></div>`;
};
const routes = [
  [/^\/$/, shopView],
  [/^\/perfume\/([^/]+)$/, productView],
  [/^\/checkout$/, checkoutView],
  [/^\/orders$/, ordersView],
  [/^\/admin$/, admin('overview')],
  [/^\/admin\/products$/, admin('products')],
  [/^\/admin\/products\/(new|\d+)$/, admin('product-form')],
  [/^\/admin\/orders$/, admin('orders')],
  [/^\/admin\/orders\/(\d+)$/, admin('order')],
  [/^\/admin\/discounts$/, admin('discounts')],
  [/^\/admin\/account$/, admin('account')],
];

const areas = {
  shop: () => {
    chrome.innerHTML = shopBar;
    mountShopFooter();
  },
  admin: () => {
    chrome.innerHTML = html`<div class="side"><a class="logo" href="/admin">Sillage</a>
      <nav aria-label="Admin">${adminNav.map(([href, label, name]) => html`<a href="${href}">${icon(name)}<span>${label}</span></a>`)}<i class="marker" data-axis="y"></i></nav>
      <div class="side-foot">${themeButton}<a class="icon-btn" href="/" aria-label="View the shop" data-tip="View the shop">${icon('shop')}</a>
      <button type="button" class="icon-btn" data-sign-out aria-label="Sign out" data-tip="Sign out">${icon('exit')}</button></div></div>`;
    foot.innerHTML = '';
  },
  gate: () => {
    chrome.innerHTML = html`<div class="wrap bar"><a class="logo" href="/">Sillage</a><nav></nav>${themeButton}</div>`;
    foot.innerHTML = '';
  },
};

let tracker;
function markCurrent(path) {
  let current;
  for (const link of chrome.querySelectorAll('nav a')) {
    const href = link.getAttribute('href');
    const on = href === path || (href === '/' && path.startsWith('/perfume/')) || (!['/', '/admin'].includes(href) && path.startsWith(`${href}/`));
    if (on) { link.setAttribute('aria-current', 'page'); current = link; } else link.removeAttribute('aria-current');
  }
  const nav = chrome.querySelector('nav');
  if (nav?.querySelector('.marker')) {
    moveMarker(nav, current);
    current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

function setArea(area) {
  if (document.body.dataset.area === area) {
    if (area === 'shop' && !foot.hasChildNodes()) mountShopFooter();
    return;
  }
  document.body.dataset.area = area;
  tracker?.stop();
  areas[area]();
  const nav = chrome.querySelector('nav');
  tracker = nav.querySelector('.marker') ? trackMarker(nav, () => nav.querySelector('[aria-current]')) : undefined;
  updateCount();
}

function updateCount() {
  const button = chrome.querySelector('[data-cart]');
  if (!button) return;
  const count = button.querySelector('.count');
  const next = bag.count() ? String(bag.count()) : '';
  button.setAttribute('aria-label', cartLabel());
  if (count.textContent === next) return;
  const first = !button.dataset.ready;
  button.dataset.ready = 'yes';
  count.textContent = next;
  if (!first && next) count.animate([{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
}
bag.onChange(updateCount);

const message = (title, text, action) => ({ title, html: html`<div class="wrap page"><div class="empty"><h1>${title}</h1><p>${text}</p>${action}</div></div>` });

chrome.addEventListener('click', async event => {
  if (event.target.closest('[data-cart]')) openCart();
  if (event.target.closest('[data-theme-toggle]')) {
    switchTheme(event.target.closest('[data-theme-toggle]'));
  }
  if (event.target.closest('[data-sign-out]')) {
    try {
      await api.post('/admin/sign-out');
      await router.go('/admin');
      toast('Signed out');
    } catch (error) {
      toast(error.message, { bad: true });
    }
  }
});
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  document.getElementById('main').focus();
});

catalog.whenStale(() => router.reload());

router.start({
  async resolve(url) {
    const path = url.pathname.replace(/(.)\/$/, '$1');
    const isAdmin = /^\/admin(\/|$)/.test(path);
    if (isAdmin) {
      const session = await api.get('/admin/session');
      if (!session.signedIn) return (await import('./views/admin/sign-in.js')).default(session);
    }
    for (const [pattern, view] of routes) {
      const found = pattern.exec(path);
      if (found) return { area: isAdmin ? 'admin' : 'shop', ...await view(found[1] && decodeURIComponent(found[1]), url) };
    }
    return message('Page not found', 'This address doesn’t lead anywhere. The perfume may have been removed.', html`<a class="btn main" href="${isAdmin ? '/admin' : '/'}">${isAdmin ? 'Go to overview' : 'Browse perfumes'}</a>`);
  },
  failed(error) {
    const known = error.name === 'ApiError';
    if (!known) console.error(error);
    return message('This page didn’t load', known ? error.message : 'Something failed. Try again.', html`<button type="button" class="btn main" data-retry>Try again</button>`);
  },
  before(url, view) {
    setArea(view.area ?? document.body.dataset.area ?? 'shop');
    markCurrent(url.pathname);
    document.body.toggleAttribute('data-world', Boolean(view.world));
    if (view.world) wearWorld(document.body, view.world);
  },
});
const onScroll = () => {
  document.body.toggleAttribute('data-moved', scrollY > 8);
  document.body.toggleAttribute('data-scrolled', scrollY > (document.querySelector('.stage, .product')?.offsetHeight ?? 0) - 72);
};
addEventListener('scroll', onScroll, { passive: true });
document.addEventListener('click', event => { if (event.target.closest('[data-retry]')) router.reload(); });
