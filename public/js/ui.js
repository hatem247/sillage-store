import { html } from './html.js';
import { icon } from './icons.js';
import { reducedMotion } from './motion.js';

const dialog = document.getElementById('dialog');
const toastBox = document.getElementById('toast');
const live = document.getElementById('live');
let toastTimer;
let onDialogClose;

export function announce(message) {
  live.textContent = '';
  requestAnimationFrame(() => { live.textContent = message; });
}

export function toast(message, { bad = false } = {}) {
  toastBox.textContent = message;
  toastBox.className = bad ? 'bad' : '';
  if (toastBox.matches(':popover-open')) toastBox.hidePopover();
  toastBox.showPopover(); // Re-showing keeps it above any open dialog.
  announce(message);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.hidePopover(), bad ? 6000 : 3000);
}

export function openDialog({ title, body, drawer = false, onClose }) {
  if (dialog.open) closeDialog();
  dialog.className = drawer ? 'drawer' : '';
  dialog.innerHTML = html`<div class="dialog-head"><h2 id="dialog-title">${title}</h2>
    <button type="button" class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="dialog-body">${body}</div>`;
  onDialogClose = onClose;
  dialog.showModal();
  return dialog;
}

export function closeDialog() {
  if (dialog.open) dialog.close();
  finishClose();
}
function finishClose() {
  const fn = onDialogClose;
  onDialogClose = undefined;
  fn?.();
}
dialog.addEventListener('close', () => { if (!dialog.open) finishClose(); });
dialog.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) return closeDialog();
  if (e.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) closeDialog();
});

/** Asks before something that can't be taken back. Resolves true only on the named action. */
export function confirmAction({ title, message, action, cancel = 'Cancel' }) {
  return new Promise(done => {
    let agreed = false;
    const box = openDialog({
      title,
      body: html`<p>${message}</p><div class="dialog-foot"><button type="button" class="btn" data-close autofocus>${cancel}</button>
        <button type="button" class="btn main bad" data-agree>${action}</button></div>`,
      onClose: () => done(agreed),
    });
    box.querySelector('[data-agree]').addEventListener('click', () => { agreed = true; closeDialog(); });
  });
}

/** Holds a button in its busy state while work runs, which also blocks a second submit. */
export async function busy(button, work) {
  if (button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  button.disabled = true;
  try {
    return await work();
  } finally {
    button.removeAttribute('aria-busy');
    button.disabled = false;
  }
}

export const field = ({ name, label, hint, control }) => html`<div class="field" data-field="${name}">
  <label for="f-${name}">${label}</label>${control}${hint && html`<span class="hint" id="h-${name}">${hint}</span>`}
  <span class="error" id="e-${name}"></span></div>`;

export const input = ({ name, label, hint, value = '', attrs = html`` }) => field({
  name, label, hint,
  control: html`<input class="input" id="f-${name}" name="${name}" value="${value}" aria-describedby="${hint ? `h-${name} ` : ''}e-${name}" ${attrs}>`,
});

/** Shows server messages under their fields and moves focus to the first one. */
export function showErrors(form, error) {
  clearErrors(form);
  let first;
  for (const [name, message] of Object.entries(error.fields ?? {})) {
    const slot = form.querySelector(`#e-${name}`);
    if (!slot) continue;
    slot.textContent = message;
    const control = form.elements[name];
    if (control instanceof Element) { control.setAttribute('aria-invalid', 'true'); first ??= control; }
  }
  if (first) { first.focus(); announce(error.message); } else toast(error.message, { bad: true });
}
export function clearErrors(form, name) {
  const scope = name ? form.querySelector(`[data-field="${name}"]`) : form;
  scope?.querySelectorAll('.error').forEach(el => { el.textContent = ''; });
  scope?.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
}
/** Clears a field's message as soon as someone starts fixing it. */
export const clearOnInput = form => form.addEventListener('input', e => e.target.name && clearErrors(form, e.target.name));

/** Slides the marker under (or beside) the current item. */
export function moveMarker(container, current) {
  const marker = container.querySelector('.marker');
  if (!marker) return;
  marker.hidden = !current;
  if (!current) return;
  marker.style.transform = marker.dataset.axis === 'y'
    ? `translateY(${current.offsetTop}px) scaleY(${current.offsetHeight})`
    : `translateX(${current.offsetLeft}px) scaleX(${current.offsetWidth})`;
  requestAnimationFrame(() => marker.classList.add('ready'));
}

/** Keeps a marker lined up when its container resizes or the web font arrives. */
export function trackMarker(container, find) {
  const place = () => moveMarker(container, find());
  const observer = new ResizeObserver(place);
  observer.observe(container);
  for (const child of container.children) if (!child.matches('.marker')) observer.observe(child);
  return { place, stop: () => observer.disconnect() };
}

/** Changes a container's children and glides the ones that stay to their new places. */
export function reflow(container, change) {
  const before = new Map([...container.children].map(el => [el, el.getBoundingClientRect()]));
  change();
  if (reducedMotion()) return;
  for (const el of container.children) {
    const from = before.get(el);
    const to = el.getBoundingClientRect();
    if (from && (from.left !== to.left || from.top !== to.top)) {
      el.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }],
        { duration: 280, easing: 'cubic-bezier(.5,0,.2,1)' });
    } else if (!from) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    }
  }
}
