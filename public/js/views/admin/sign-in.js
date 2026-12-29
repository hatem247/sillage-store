import { api } from '../../api.js';
import { html } from '../../html.js';
import { router } from '../../router.js';
import { busy, clearErrors, clearOnInput, input, showErrors } from '../../ui.js';

export default function signInView({ needsSetup }) {
  return {
    area: 'gate',
    title: needsSetup ? 'Set up admin' : 'Sign in',
    html: html`<div class="wrap page gate"><h1>${needsSetup ? 'Choose an admin password' : 'Sign in to the store'}</h1>
      ${needsSetup && html`<p>This is the first time the admin has been opened. The password protects products, orders and customer details, so keep it somewhere safe. It can’t be recovered from here.</p>`}
      <form novalidate>${input({
        name: 'password', label: 'Password', hint: needsSetup && 'At least 8 characters.',
        attrs: html`type="password" required autocomplete="${needsSetup ? 'new-password' : 'current-password'}"`,
      })}<button class="btn main">${needsSetup ? 'Set password' : 'Sign in'}</button></form></div>`,
    mount(root) {
      const form = root.querySelector('form');
      clearOnInput(form);
      form.addEventListener('submit', event => {
        event.preventDefault();
        clearErrors(form);
        busy(form.querySelector('button'), async () => {
          try {
            await api.post(needsSetup ? '/admin/setup' : '/admin/sign-in', {
              password: form.elements.password.value,
            });
            await router.reload();
          } catch (error) {
            showErrors(form, error);
          }
        });
      });
    },
  };
}
