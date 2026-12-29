import { html } from '../../html.js';
import { router } from '../../router.js';
import { toast } from '../../ui.js';

export const STATUSES = ['New', 'Shipped', 'Delivered', 'Cancelled'];
export const LOW_STOCK = 5;

/** Reports a failed action. An ended session goes back to the sign-in page. */
export function report(error) {
  toast(error.message, { bad: true });
  if (error.status === 401) router.reload();
}

export const pageHead = (title, action) => html`<div class="admin-head"><h1>${title}</h1>${action}</div>`;

export const stockNote = stock => (stock === 0 ? 'Sold out' : stock < LOW_STOCK ? 'Low' : '');

export const customerOf = order => `${order.name} ${order.phone} ${order.number}`.toLowerCase();
export const itemsOf = order => order.items.map(i => `${i.qty} × ${i.name}`).join(', ');
