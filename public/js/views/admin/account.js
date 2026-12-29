import { api } from '../../api.js';
import { html } from '../../html.js';
import { busy, clearErrors, clearOnInput, input, showErrors, toast } from '../../ui.js';
import { pageHead } from './common.js';

export default async function accountView() {
  return {
    title: 'Password',
    html: html`<div class="admin-page">${pageHead('Change password')}<form class="stack narrow" novalidate>
      ${input({ name: 'current', label: 'Current password', attrs: html`type="password" autocomplete="current-password" required` })}
      ${input({ name: 'password', label: 'New password', hint: 'At least 8 characters. Every other device is signed out.', attrs: html`type="password" autocomplete="new-password" required` })}
      <button class="btn main">Change password</button></form></div>`,
    mount(root) {
      const form = root.querySelector('form');
      clearOnInput(form);
      form.addEventListener('submit', event => {
        event.preventDefault();
        clearErrors(form);
        busy(form.querySelector('button'), async () => {
          try {
            await api.put('/admin/password', { current: form.elements.current.value, password: form.elements.password.value });
            form.reset();
            toast('Password changed');
          } catch (error) { showErrors(form, error); }
        });
      });
    },
  };
}
