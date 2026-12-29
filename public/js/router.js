import { reducedMotion } from './motion.js';

const main = document.getElementById('main');
const progress = document.getElementById('progress');
const SCROLL_KEY = 'sillage.scroll';
const scrolls = (() => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY)) ?? {}; } catch { return {}; } })();

let options;
let key = history.state?.key ?? crypto.randomUUID();
let shownUrl = location.href;
let turn = 0;
let cleanup;
let guard;
let transition;
let leaving = false; // The address has moved on, but the old page is still on screen.

history.scrollRestoration = 'manual';
history.replaceState({ key }, '');

const saveScroll = () => { scrolls[key] = scrollY; };
addEventListener('pagehide', () => {
  saveScroll();
  try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(scrolls)); } catch { /* Only scroll memory is lost. */ }
});

/**
 * Loads the view for the current address, then swaps it in. The old page stays
 * usable until the new one is ready, and a newer navigation always wins.
 */
async function show({ scroll = 0, focus = true, from } = {}) {
  const mine = turn += 1;
  leaving = true;
  const url = new URL(location.href);
  const slow = setTimeout(() => progress.classList.add('on'), 150);
  let view;
  try {
    view = await options.resolve(url);
  } catch (error) {
    view = options.failed(error);
  }
  clearTimeout(slow);
  if (mine !== turn) return;
  progress.classList.remove('on');

  const swap = () => {
    cleanup?.();
    guard = undefined;
    leaving = false;
    shownUrl = location.href;
    document.title = view.title === 'Sillage' ? 'Sillage' : `${view.title} | Sillage`;
    options.before(url, view);
    main.innerHTML = `<div class="view">${view.html}</div>`;
    cleanup = view.mount?.(main.firstElementChild);
    scrollTo(0, scroll);
    if (focus) {
      const heading = main.querySelector('h1');
      heading?.setAttribute('tabindex', '-1');
      (heading ?? main).focus({ preventScroll: true });
    }
  };

  transition?.skipTransition();
  if (!focus || !document.startViewTransition || reducedMotion() || document.hidden) return swap();

  // A perfume's tile grows into its own page.
  from?.style.setProperty('view-transition-name', 'world');
  let landing;
  const current = transition = document.startViewTransition(() => {
    from?.style.removeProperty('view-transition-name');
    swap();
    landing = from ? main.querySelector('[data-morph-target]') : null;
    landing?.style.setProperty('view-transition-name', 'world');
  });
  const done = () => {
    landing?.style.removeProperty('view-transition-name');
    if (transition === current) transition = undefined;
  };
  current.ready.catch(() => {}); // Rejects when a newer navigation skips it.
  current.finished.then(done, done);
  await current.updateCallbackDone;
}

const mayLeave = async () => !guard || await guard();

export const router = {
  start(config) {
    options = config;
    return show({ focus: false, scroll: scrolls[key] ?? 0 });
  },
  async go(path, { replace = false, from } = {}) {
    if (!await mayLeave()) return;
    guard = undefined;
    saveScroll();
    if (!replace) key = crypto.randomUUID();
    history[replace ? 'replaceState' : 'pushState']({ key }, '', path);
    await show({ from });
  },
  reload: () => show({ scroll: scrollY }),
  /** Records filters in the address without re-rendering the page. */
  setQuery(values, { push = false } = {}) {
    if (leaving) return;
    const url = new URL(location.href);
    for (const [name, value] of Object.entries(values)) {
      if (value) url.searchParams.set(name, value); else url.searchParams.delete(name);
    }
    if (url.href === location.href) return;
    if (push) { saveScroll(); key = crypto.randomUUID(); }
    history[push ? 'pushState' : 'replaceState']({ key }, '', url);
    shownUrl = url.href;
  },
  /** Registers a check that can stop someone leaving with unsaved work. */
  setGuard(fn) { guard = fn; },
};

addEventListener('popstate', async event => {
  const target = location.href;
  if (guard) {
    history.pushState({ key }, '', shownUrl);
    if (!await mayLeave()) return;
    return router.go(target, { replace: true });
  }
  saveScroll();
  key = event.state?.key ?? crypto.randomUUID();
  if (!event.state?.key) history.replaceState({ key }, '');
  await show({ scroll: scrolls[key] ?? 0 });
});

document.addEventListener('click', event => {
  const link = event.target.closest('a[href]');
  if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.target || link.origin !== location.origin || link.getAttribute('href').startsWith('#')) return;
  event.preventDefault();
  options.onLink?.(link);
  if (link.href === location.href) return scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  router.go(link.href, { from: link.closest('[data-morph]') });
});
