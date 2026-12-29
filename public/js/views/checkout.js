import { api } from '../api.js';
import { bag } from '../bag.js';
import { cartLines, cartTotal } from '../cart.js';
import { bottle } from '../bottle.js';
import { enhanceBottles } from '../bottles.js';
import { catalog } from '../catalog.js';
import { worldStyle } from '../color.js';
import { html, money } from '../html.js';
import { router } from '../router.js';
import { busy, clearErrors, clearOnInput, input, showErrors } from '../ui.js';

const summary = quote => html`<ul>${cartLines().map(({ product, qty }) => html`<li><span class="thumb" style="${worldStyle(product.color)}" data-bottle="${product.id}" data-zoom="1.12">${bottle(product, { label: false })}</span><span class="grow">${product.name}${qty > 1 && html` <span class="soft">× ${qty}</span>`}</span><span class="num">${money(product.price * qty)}</span></li>`)}</ul>
  <dl>${quote.discount > 0 && html`<div><dt>${quote.code}, ${quote.percent}% off</dt><dd class="num">−${money(quote.discount)}</dd></div>`}
    <div><dt>Delivery</dt><dd>Free</dd></div><div class="grand"><dt>To pay in cash</dt><dd class="num">${money(quote.total)}</dd></div></dl>`;

const emptyCart = html`<div class="wrap page"><div class="empty"><h1>Your cart is empty</h1><p>Add a perfume first, then come back here to order.</p><a class="btn main" href="/">Browse perfumes</a></div></div>`;

export async function checkoutView() {
  await catalog.refresh();
  if (!cartLines().length) return { title: 'Check out', html: emptyCart };
  const plain = () => ({ subtotal: cartTotal(), total: cartTotal(), discount: 0 });

  return {
    title: 'Check out',
    html: html`<div class="wrap page checkout"><h1>Where should we deliver?</h1>
      <form novalidate>
        ${input({ name: 'name', label: 'Full name', attrs: html`autocomplete="name" required maxlength="80"` })}
        ${input({ name: 'phone', label: 'Phone', hint: 'The courier calls this number.', attrs: html`type="tel" autocomplete="tel" inputmode="tel" required` })}
        ${input({ name: 'address', label: 'Address', hint: 'Street, building, floor and city.', attrs: html`autocomplete="street-address" required maxlength="240"` })}
        ${input({ name: 'code', label: 'Discount code (optional)', attrs: html`autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20"` })}
        <div class="form-error" data-problem role="alert" hidden></div>
        <button class="btn main wide">Place order</button></form>
      <aside class="summary" aria-label="Order summary" aria-live="polite">${summary(plain())}</aside></div>`,

    mount(root) {
      const form = root.querySelector('form');
      const box = root.querySelector('.summary');
      const problem = root.querySelector('[data-problem]');
      const key = crypto.randomUUID();
      let shown = plain();
      let timer;
      let asked = 0;

      let stopBottles = enhanceBottles(box, catalog.find);
      const draw = quote => { shown = quote; box.innerHTML = summary(quote); stopBottles(); stopBottles = enhanceBottles(box, catalog.find); };
      const checkCode = async () => {
        const mine = asked += 1;
        const code = form.elements.code.value.trim();
        const quote = await api.post('/quote', { lines: bag.lines(), code });
        if (mine !== asked) return quote;
        clearErrors(form, 'code');
        if (quote.codeError) showCodeError(quote.codeError);
        draw(quote);
        return quote;
      };
      const showCodeError = message => {
        form.querySelector('#e-code').textContent = message;
        form.elements.code.setAttribute('aria-invalid', 'true');
      };

      clearOnInput(form);
      form.elements.code.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => checkCode().catch(() => { /* Checked again when the order is placed. */ }), 450);
      });
      form.addEventListener('submit', event => {
        event.preventDefault();
        problem.hidden = true;
        busy(form.querySelector('button.main'), async () => {
          try {
            clearTimeout(timer);
            const before = shown.subtotal;
            const quote = await checkCode();
            if (quote.subtotal !== before) {
              await catalog.refresh();
              draw(quote);
              problem.textContent = 'A price changed while you were checking out. Check the new total and place the order again.';
              problem.hidden = false;
              return;
            }
            const values = Object.fromEntries(new FormData(form));
            const order = await api.post('/orders', { ...values, key, lines: bag.lines(), expectedTotal: quote.total });
            bag.clear();
            await router.go(`/orders?placed=${order.number}`, { replace: true });
          } catch (error) {
            if (error.status !== 409) return error.status === 422 ? showErrors(form, error) : showProblem(error.message);
            await catalog.refresh().catch(() => {});
            if (!cartLines().length) return router.reload();
            await checkCode().catch(() => draw(plain()));
            showProblem(error.message);
          }
        });
      });
      const showProblem = message => { problem.textContent = message; problem.hidden = false; };
      return () => { clearTimeout(timer); stopBottles(); };
    },
  };
}
