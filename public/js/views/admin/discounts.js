import { api } from '../../api.js';
import { html } from '../../html.js';
import { icon } from '../../icons.js';
import { router } from '../../router.js';
import { busy, clearErrors, clearOnInput, closeDialog, confirmAction, input, openDialog, showErrors, toast } from '../../ui.js';
import { pageHead, report } from './common.js';

function edit(discount) {
  const box = openDialog({
    title: discount ? `Edit ${discount.code}` : 'Add discount code',
    body: html`<form class="stack" novalidate>
      ${input({ name: 'code', label: 'Code', value: discount?.code, hint: 'Letters and numbers. Shoppers can type it in any case.', attrs: html`maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" autofocus` })}
      ${input({ name: 'percent', label: 'Percent off', value: discount?.percent ?? 10, attrs: html`type="number" min="1" max="90" step="1" inputmode="numeric"` })}
      <div class="dialog-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn main">${discount ? 'Save code' : 'Add code'}</button></div></form>`,
  });
  const form = box.querySelector('form');
  clearOnInput(form);
  form.addEventListener('submit', event => {
    event.preventDefault();
    clearErrors(form);
    busy(form.querySelector('.main'), async () => {
      try {
        const body = { code: form.elements.code.value, percent: form.elements.percent.value, active: discount?.active ?? true };
        await (discount ? api.put(`/admin/discounts/${discount.id}`, body) : api.post('/admin/discounts', body));
        closeDialog();
        toast(discount ? 'Code saved' : 'Code added');
        await router.reload();
      } catch (error) {
        showErrors(form, error);
      }
    });
  });
}

export default async function discountsView() {
  const discounts = await api.get('/admin/discounts');
  return {
    title: 'Discounts',
    html: html`<div class="admin-page">${pageHead('Discounts', html`<button type="button" class="btn main" data-add-code>${icon('plus')} Add code</button>`)}
      ${discounts.length ? html`<table class="table"><thead><tr><th>Code</th><th>Discount</th><th>Orders</th><th>Works at checkout</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
        ${discounts.map(d => html`<tr data-id="${d.id}"><td class="cell-main"><strong>${d.code}</strong></td><td data-label="Discount" class="num">${d.percent}% off</td><td data-label="Orders" class="num">${d.uses}</td>
          <td data-label="Works at checkout"><label class="switch"><input type="checkbox" role="switch" ${d.active && html`checked`}><span class="sr">${d.code} works at checkout</span></label></td>
          <td class="cell-actions"><button type="button" class="icon-btn" data-edit aria-label="Edit ${d.code}" data-tip="Edit">${icon('edit')}</button><button type="button" class="icon-btn bad" data-delete aria-label="Delete ${d.code}" data-tip="Delete">${icon('trash')}</button></td></tr>`)}</tbody></table>`
      : html`<div class="empty"><p>No codes yet. Add one and shoppers can type it at checkout.</p></div>`}</div>`,
    mount(root) {
      const of = el => discounts.find(d => String(d.id) === el.closest('tr').dataset.id);
      root.addEventListener('change', async event => {
        const discount = of(event.target);
        event.target.disabled = true;
        try {
          await api.put(`/admin/discounts/${discount.id}`, { ...discount, active: event.target.checked });
          discount.active = event.target.checked;
          toast(discount.active ? `${discount.code} is on` : `${discount.code} is off`);
        } catch (error) {
          event.target.checked = discount.active;
          report(error);
        }
        event.target.disabled = false;
      });
      root.addEventListener('click', async event => {
        if (event.target.closest('[data-add-code]')) return edit();
        if (event.target.closest('[data-edit]')) return edit(of(event.target));
        const button = event.target.closest('[data-delete]');
        if (!button) return;
        const discount = of(button);
        if (!await confirmAction({ title: `Delete ${discount.code}?`, message: 'It stops working at checkout. Orders that used it keep their discount.', action: 'Delete code' })) return;
        await busy(button, async () => {
          try {
            await api.delete(`/admin/discounts/${discount.id}`);
            toast(`${discount.code} deleted`);
            await router.reload();
          } catch (error) { report(error); }
        });
      });
    },
  };
}
