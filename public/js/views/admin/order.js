import { api } from '../../api.js';
import { date, html, money } from '../../html.js';
import { icon } from '../../icons.js';
import { confirmAction, toast } from '../../ui.js';
import { STATUSES, report } from './common.js';

export default async function orderView(id) {
  let order = await api.get(`/admin/orders/${id}`);
  return {
    title: `Order ${order.number}`,
    html: html`<div class="admin-page order-page"><a class="back" href="/admin/orders">${icon('back')} Orders</a>
      <div class="admin-head"><h1>Order ${order.number}</h1><span class="soft">Placed ${date(order.createdAt)}</span></div>
      <fieldset class="segments"><legend class="sr">Order status</legend>${STATUSES.map(s => html`<label><input type="radio" name="status" value="${s}" ${s === order.status && html`checked`}><span>${s}</span></label>`)}</fieldset>
      <div class="halves"><section><h2>Deliver to</h2><address>${order.name}<br><a href="tel:${order.phone.replace(/ /g, '')}">${order.phone}</a><br>${order.address}</address></section>
      <section><h2>Items</h2><ul class="order-items">${order.items.map(i => html`<li><span>${i.productId ? html`<a href="/admin/products/${i.productId}">${i.name}</a>` : i.name} <span class="soft">${i.size} ml × ${i.qty}</span></span><span class="num">${money(i.price * i.qty)}</span></li>`)}
        ${order.discount > 0 && html`<li><span>${order.code}</span><span class="num">−${money(order.discount)}</span></li>`}
        <li class="grand"><span>Cash to collect</span><span class="num">${money(order.total)}</span></li></ul></section></div></div>`,
    mount(root) {
      const group = root.querySelector('.segments');
      const show = () => { group.querySelector(`[value="${order.status}"]`).checked = true; };
      group.addEventListener('change', async event => {
        const status = event.target.value;
        if (status === 'Cancelled' && !await confirmAction({ title: `Cancel order ${order.number}?`, message: 'The bottles go back into stock. You can reopen the order later if they are still there.', action: 'Cancel order', cancel: 'Keep order' })) return show();
        group.disabled = true;
        try {
          order = await api.patch(`/admin/orders/${id}`, { status });
          toast(`Order ${order.number} is now ${order.status.toLowerCase()}`);
        } catch (error) { report(error); }
        group.disabled = false;
        show();
        group.querySelector(':checked')?.focus();
      });
    },
  };
}
