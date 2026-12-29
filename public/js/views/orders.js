import { api } from '../api.js';
import { date, html, money } from '../html.js';

const STEPS = ['New', 'Shipped', 'Delivered'];
const LABELS = { New: 'Placed', Shipped: 'On its way', Delivered: 'Delivered' };

const progress = status => (status === 'Cancelled'
  ? html`<p class="status" data-status="Cancelled">Cancelled</p>`
  : html`<ol class="steps">${STEPS.map((step, i) => html`<li class="${i <= STEPS.indexOf(status) && 'done'}" ${step === status && html`aria-current="step"`}>${LABELS[step]}</li>`)}</ol>`);

export async function ordersView(_, url) {
  const orders = await api.get('/orders');
  const placed = orders.find(o => String(o.number) === url.searchParams.get('placed'));
  return {
    title: 'My orders',
    html: html`<div class="wrap page orders">
      ${placed ? html`<h1>Order ${placed.number} is placed</h1><p>We’ll call ${placed.phone} before delivery. Have ${money(placed.total)} in cash ready.</p>` : html`<h1>My orders</h1>`}
      ${orders.length ? html`<ul>${orders.map(o => html`<li class="order"><div class="order-head"><h2>${o.number}</h2><span class="soft">${date(o.createdAt)}</span></div>
          ${progress(o.status)}
          <ul class="order-items">${o.items.map(i => html`<li><span>${i.name} <span class="soft">${i.size} ml${i.qty > 1 && html` × ${i.qty}`}</span></span><span class="num">${money(i.price * i.qty)}</span></li>`)}
            ${o.discount > 0 && html`<li><span>${o.code}</span><span class="num">−${money(o.discount)}</span></li>`}
            <li class="grand"><span>Total</span><span class="num">${money(o.total)}</span></li></ul></li>`)}</ul>
          <p class="soft small">Orders are listed on the browser you placed them from.</p>`
      : html`<div class="empty"><p>No orders from this browser yet. Once you place one, you can follow it here.</p><a class="btn main" href="/">Browse perfumes</a></div>`}</div>`,
  };
}
