import { api } from '../../api.js';
import { date, html, money, plural } from '../../html.js';
import { icon } from '../../icons.js';
import { router } from '../../router.js';
import { announce, trackMarker } from '../../ui.js';
import { STATUSES, customerOf, itemsOf, pageHead } from './common.js';

const PAGE = 50;

const row = o => html`<tr><td class="cell-main"><a href="/admin/orders/${o.id}"><span><strong>${o.number}</strong><span class="soft small">${date(o.createdAt)}</span></span></a></td>
  <td data-label="Customer">${o.name}</td><td data-label="Items" class="cell-long">${itemsOf(o)}</td>
  <td data-label="Total" class="num">${money(o.total)}</td><td data-label="Status"><span class="status" data-status="${o.status}">${o.status}</span></td></tr>`;

export default async function ordersView(_, url) {
  const orders = await api.get('/admin/orders');
  const filters = { status: STATUSES.includes(url.searchParams.get('status')) ? url.searchParams.get('status') : '', q: url.searchParams.get('q') ?? '' };
  const count = status => orders.filter(o => o.status === status).length;

  return {
    title: 'Orders',
    html: html`<div class="admin-page">${pageHead('Orders')}
      ${orders.length ? html`<div class="admin-tools"><div class="search">${icon('search')}<input class="input" type="search" name="q" value="${filters.q}" placeholder="Search number, name or phone" aria-label="Search orders"></div></div>
        <div class="tabs" role="group" aria-label="Order status">${['', ...STATUSES].map(s => html`<button type="button" data-status-filter="${s}" aria-pressed="${String(s === filters.status)}">${s || 'All'} <span class="num soft">${s ? count(s) : orders.length}</span></button>`)}<i class="marker"></i></div>
        <table class="table"><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th></tr></thead><tbody></tbody></table>
        <button type="button" class="btn more" hidden>Show more</button><p class="empty" data-none hidden>No orders match. Change the search or the status.</p>`
      : html`<div class="empty"><p>No orders yet. When someone checks out, the order lands here.</p><a class="btn" href="/">View the shop</a></div>`}</div>`,

    mount(root) {
      if (!orders.length) return undefined;
      const tabs = root.querySelector('.tabs');
      const more = root.querySelector('.more');
      const marker = trackMarker(tabs, () => tabs.querySelector('[aria-pressed="true"]'));
      let limit = PAGE;
      const draw = () => {
        const found = orders.filter(o => !filters.status || o.status === filters.status).filter(o => customerOf(o).includes(filters.q.toLowerCase()));
        root.querySelector('tbody').innerHTML = html`${found.slice(0, limit).map(row)}`;
        root.querySelector('table').hidden = !found.length;
        root.querySelector('[data-none]').hidden = found.length > 0;
        more.hidden = found.length <= limit;
        return found.length;
      };
      const change = (values, push) => { Object.assign(filters, values); limit = PAGE; router.setQuery(filters, { push }); announce(plural(draw(), 'order')); };
      root.querySelector('[name="q"]').addEventListener('input', e => change({ q: e.target.value.trim() }));
      more.addEventListener('click', () => { limit += PAGE; draw(); });
      tabs.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === button));
        marker.place();
        change({ status: button.dataset.statusFilter }, true);
      });
      draw();
      return marker.stop;
    },
  };
}
