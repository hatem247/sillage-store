import { api } from '../../api.js';
import { bottle } from '../../bottle.js';
import { html, money, plural } from '../../html.js';
import { icon } from '../../icons.js';
import { router } from '../../router.js';
import { announce, busy, confirmAction, reflow, toast, trackMarker } from '../../ui.js';
import { LOW_STOCK, pageHead, report, stockNote } from './common.js';

const FILTERS = {
  '': ['All', () => true],
  live: ['In the shop', p => p.live],
  hidden: ['Hidden', p => !p.live],
  low: ['Low stock', p => p.stock < LOW_STOCK],
};
const SORTS = {
  '': ['Newest first', () => 0],
  name: ['Name', (a, b) => a.name.localeCompare(b.name)],
  stock: ['Least stock', (a, b) => a.stock - b.stock],
  price: ['Highest price', (a, b) => b.price - a.price],
};

const row = p => html`<tr data-id="${p.id}"><td class="cell-main"><a href="/admin/products/${p.id}"><span class="mini">${bottle(p, { label: false })}</span><span><strong>${p.name}</strong><span class="soft small">${p.family}, ${p.size} ml</span></span></a></td>
  <td data-label="Price" class="num">${money(p.price)}</td>
  <td data-label="Stock"><span class="stock-cell"><input class="input num" type="number" min="0" step="1" inputmode="numeric" value="${p.stock}" data-stock aria-label="Stock of ${p.name}"><span class="small ${p.stock ? 'warn' : 'bad'}" data-note>${stockNote(p.stock)}</span></span></td>
  <td data-label="In the shop"><label class="switch"><input type="checkbox" role="switch" data-live ${p.live && html`checked`}><span class="sr">Show ${p.name} in the shop</span></label></td>
  <td class="cell-actions"><a class="icon-btn" href="/admin/products/${p.id}" aria-label="Edit ${p.name}" data-tip="Edit">${icon('edit')}</a>
    <a class="icon-btn" href="/admin/products/new?from=${p.id}" aria-label="Duplicate ${p.name}" data-tip="Duplicate">${icon('copy')}</a>
    <button type="button" class="icon-btn bad" data-delete aria-label="Delete ${p.name}" data-tip="Delete">${icon('trash')}</button></td></tr>`;

export default async function productsView(_, url) {
  const products = await api.get('/admin/products');
  const pick = (name, options) => (url.searchParams.get(name) in options ? url.searchParams.get(name) : '');
  const filters = { show: pick('show', FILTERS), sort: pick('sort', SORTS), q: url.searchParams.get('q') ?? '' };

  return {
    title: 'Products',
    html: html`<div class="admin-page">${pageHead('Products', html`<a class="btn main" href="/admin/products/new">${icon('plus')} Add product</a>`)}
      <div class="admin-tools"><div class="search">${icon('search')}<input class="input" type="search" name="q" value="${filters.q}" placeholder="Search name, family or note" aria-label="Search products"></div>
        <select class="select" name="sort" aria-label="Sort products">${Object.entries(SORTS).map(([v, [label]]) => html`<option value="${v}" ${v === filters.sort && html`selected`}>${label}</option>`)}</select></div>
      <div class="tabs" role="group" aria-label="Filter products">${Object.entries(FILTERS).map(([v, [label]]) => html`<button type="button" data-show="${v}" aria-pressed="${String(v === filters.show)}">${label}</button>`)}<i class="marker"></i></div>
      <table class="table"><thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>In the shop</th><th><span class="sr">Actions</span></th></tr></thead><tbody></tbody></table>
      <div class="empty" data-none hidden></div></div>`,

    mount(root) {
      const body = root.querySelector('tbody');
      const table = root.querySelector('table');
      const none = root.querySelector('[data-none]');
      const tabs = root.querySelector('.tabs');
      const byId = new Map(products.map(p => [p.id, p]));
      const nodes = new Map(products.map(p => {
        const holder = document.createElement('template');
        holder.innerHTML = row(p);
        return [p.id, holder.content.firstElementChild];
      }));
      const marker = trackMarker(tabs, () => tabs.querySelector('[aria-pressed="true"]'));

      const draw = () => {
        const q = filters.q.toLowerCase();
        const found = [...byId.values()].filter(FILTERS[filters.show][1])
          .filter(p => `${p.name} ${p.family} ${p.notes}`.toLowerCase().includes(q)).sort(SORTS[filters.sort][1]);
        reflow(body, () => body.replaceChildren(...found.map(p => nodes.get(p.id))));
        table.hidden = !found.length;
        none.hidden = found.length > 0;
        none.innerHTML = byId.size ? html`<p>No products match. Change the search or the filter.</p>`
          : html`<p>There are no products yet. Add the first one and it goes on sale straight away.</p><a class="btn main" href="/admin/products/new">Add product</a>`;
        return found.length;
      };
      const change = (values, push) => { Object.assign(filters, values); router.setQuery(filters, { push }); announce(plural(draw(), 'product')); };
      const save = async (id, values) => {
        const saved = await api.patch(`/admin/products/${id}`, values);
        byId.set(id, saved);
        return saved;
      };

      root.querySelector('[name="q"]').addEventListener('input', e => change({ q: e.target.value.trim() }));
      root.querySelector('[name="sort"]').addEventListener('change', e => change({ sort: e.target.value }));
      tabs.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === button));
        marker.place();
        change({ show: button.dataset.show }, true);
      });

      body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-stock]')) e.target.blur(); });
      body.addEventListener('change', async event => {
        const el = event.target;
        const line = el.closest('tr');
        const product = byId.get(Number(line.dataset.id));
        el.disabled = true;
        try {
          if (el.matches('[data-stock]')) {
            const saved = await save(product.id, { stock: el.value, stockWas: product.stock });
            el.value = saved.stock;
            const note = line.querySelector('[data-note]');
            note.textContent = stockNote(saved.stock);
            note.className = `small ${saved.stock ? 'warn' : 'bad'}`;
            toast(`${saved.name}: ${saved.stock} in stock`);
          } else {
            const saved = await save(product.id, { live: el.checked });
            toast(saved.live ? `${saved.name} is in the shop` : `${saved.name} is hidden from the shop`);
          }
        } catch (error) {
          if (el.matches('[data-stock]')) el.value = product.stock; else el.checked = product.live;
          report(error.fields?.stock ? Object.assign(error, { message: error.fields.stock }) : error);
        }
        el.disabled = false;
      });
      body.addEventListener('click', async event => {
        const button = event.target.closest('[data-delete]');
        if (!button) return;
        const product = byId.get(Number(button.closest('tr').dataset.id));
        const agreed = await confirmAction({
          title: `Delete ${product.name}?`,
          message: 'It leaves the shop and every open cart. Past orders keep its name and price. This can’t be undone. To take it off sale for a while, hide it instead.',
          action: 'Delete product',
        });
        if (!agreed) return;
        await busy(button, async () => {
          try {
            await api.delete(`/admin/products/${product.id}`);
            byId.delete(product.id);
            draw();
            toast(`${product.name} deleted`);
          } catch (error) { report(error); }
        });
      });
      draw();
      return marker.stop;
    },
  };
}
