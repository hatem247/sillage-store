import { worldStyle } from '../public/js/color.js';
import { html } from '../public/js/html.js';
import { productPage, shopBar, shopPage } from '../public/js/views/pages.js';

/** Writes the first page on the server, so it appears before any script has loaded. */
export function createPages(template) {
  /** Returns the page, or null for an address only the browser can answer. */
  return function render(url, products) {
    const slug = /^\/perfume\/([^/]+)$/.exec(url.pathname)?.[1];
    const product = slug ? products.find(p => p.slug === decodeURIComponent(slug)) : products[0];
    if (!product || (!slug && url.pathname !== '/')) return null;
    const view = slug ? productPage(product, products) : shopPage(products, url.searchParams);
    const parts = {
      '<title>Sillage</title>': html`<title>${slug ? `${product.name} | Sillage` : 'Sillage'}</title>`,
      '<body>': html`<body data-area="shop" data-world style="${worldStyle(product.color)}">`,
      '<header id="chrome">': `<header id="chrome">${shopBar}`,
      '</body>': `<script type="application/json" id="products">${JSON.stringify(products).replaceAll('<', '\\u003c')}</script>\n</body>`,
    };
    let page = template.replace(/<main id="main" tabindex="-1">.*?<\/main>/s, () => `<main id="main" tabindex="-1"><div class="view">${view}</div></main>`);
    for (const [from, to] of Object.entries(parts)) page = page.replace(from, () => String(to));
    return page;
  };
}
