import { api } from '../../api.js';
import { bottle } from '../../bottle.js';
import { date, html, money, plural } from '../../html.js';
import { router } from '../../router.js';
import { busy, toast } from '../../ui.js';
import { itemsOf, pageHead, report, stockNote } from './common.js';

export default async function overviewView() {
  const { sales, count, products, waiting, lowStock, best } = await api.get('/admin/overview');
  const most = best[0]?.sold ?? 1;
  return {
    title: 'Overview',
    html: html`<div class="admin-page">${pageHead(waiting.length ? `${plural(waiting.length, 'order')} to ship` : 'Nothing waiting to ship')}
      <dl class="totals"><div><dt>Sales</dt><dd class="num">${money(sales)}</dd></div><div><dt>Orders</dt><dd class="num">${count}</dd></div><div><dt>Products</dt><dd class="num">${products}</dd></div></dl>
      ${waiting.length > 0 && html`<section aria-label="Orders to ship"><ul class="rows">${waiting.slice(0, 8).map(o => html`<li>
          <a href="/admin/orders/${o.id}"><strong>${o.number}</strong> ${o.name}</a><span class="soft grow">${itemsOf(o)}</span><span class="soft">${date(o.createdAt)}</span>
          <button type="button" class="btn" data-ship="${o.id}">Mark shipped</button></li>`)}</ul>
          ${waiting.length > 8 && html`<p><a href="/admin/orders?status=New">See all ${waiting.length}</a></p>`}</section>`}
      <div class="halves"><section aria-labelledby="low"><h2 id="low">Running low</h2>
          ${lowStock.length ? html`<ul class="rows">${lowStock.map(p => html`<li><span class="mini">${bottle(p, { label: false })}</span><a class="grow" href="/admin/products/${p.id}">${p.name}</a>
            <span class="${p.stock ? 'warn' : 'bad'}">${p.stock ? `${p.stock} left` : stockNote(p.stock)}</span></li>`)}</ul>` : html`<p class="soft">Every perfume on sale has at least 5 bottles.</p>`}</section>
        <section aria-labelledby="best"><h2 id="best">Best sellers</h2>
          ${best.length ? html`<ul class="bars">${best.map(p => html`<li><a href="/admin/products/${p.id}">${p.name}</a><span class="num">${p.sold} sold</span><span class="bar-line" style="--part:${p.sold / most}"></span></li>`)}</ul>`
            : html`<p class="soft">Your best sellers appear after the first order.</p>`}</section></div></div>`,
    mount(root) {
      root.addEventListener('click', event => {
        const button = event.target.closest('[data-ship]');
        if (!button) return;
        busy(button, async () => {
          try {
            const order = await api.patch(`/admin/orders/${button.dataset.ship}`, { status: 'Shipped' });
            toast(`Order ${order.number} marked shipped`);
            await router.reload();
          } catch (error) { report(error); }
        });
      });
    },
  };
}
