import { api } from '../../api.js';
import { bottle, distance, metres, ruler, shapeOptions } from '../../bottle.js';
import { load3d } from '../../bottles.js';
import { wearWorld } from '../../color.js';
import { html, money } from '../../html.js';
import { icon } from '../../icons.js';
import { reducedMotion } from '../../motion.js';
import { router } from '../../router.js';
import { busy, clearErrors, clearOnInput, confirmAction, field, input, showErrors, toast } from '../../ui.js';
import { report } from './common.js';

const BLANK = { name: '', family: '', notes: '', description: '', price: '', stock: '', size: 50, color: '#8a9a4b', shape: 'square', reach: 2, wear: 6, live: true, photo: null };
const PHOTO_LIMIT = 4 * 1024 * 1024;

const preview = p => html`<h2>${p.name || 'Name'}</h2><p class="soft">${p.notes || 'Notes'}</p><p class="num">${Number(p.price) > 0 ? money(Number(p.price)) : 'Price'} <span class="soft">${p.size || 0} ml</span></p>
  <div class="track"><span class="plume"></span></div>${ruler}`;

export default async function productFormView(id, url) {
  const all = await api.get('/admin/products');
  const creating = id === 'new';
  const source = all.find(p => String(p.id) === (creating ? url.searchParams.get('from') : id));
  if (!creating && !source) {
    return { title: 'Product not found', html: html`<div class="admin-page"><div class="empty"><h1>Product not found</h1><p>It may have been deleted.</p><a class="btn main" href="/admin/products">Go to products</a></div></div>` };
  }
  const p = creating ? { ...BLANK, ...source, name: source ? `${source.name} copy` : '', photo: null } : source;
  const families = [...new Set(all.map(x => x.family))].sort();
  const number = (min, max, step = 1) => html`type="number" min="${min}" max="${max}" step="${step}" inputmode="numeric" required`;

  return {
    title: creating ? 'Add product' : p.name,
    html: html`<div class="admin-page"><a class="back" href="/admin/products">${icon('back')} Products</a><h1>${creating ? 'Add product' : p.name}</h1>
      <form class="editor" novalidate><div class="editor-fields">
        <fieldset class="group"><legend>What it is</legend>
          ${input({ name: 'name', label: 'Name', value: p.name, attrs: html`maxlength="60" required autocomplete="off"` })}
          ${input({ name: 'family', label: 'Scent family', value: p.family, hint: 'Shoppers filter by this. Pick one you use or type a new one.', attrs: html`list="families" maxlength="30" required autocomplete="off"` })}
          <datalist id="families">${families.map(f => html`<option value="${f}">`)}</datalist>
          ${input({ name: 'notes', label: 'Notes', value: p.notes, hint: 'Separate them with commas.', attrs: html`maxlength="120" required autocomplete="off"` })}
          ${field({ name: 'description', label: 'Description (optional)', control: html`<textarea class="input" id="f-description" name="description" maxlength="400" rows="3" aria-describedby="e-description">${p.description}</textarea>` })}</fieldset>
        <fieldset class="group three"><legend>Selling</legend>
          ${input({ name: 'price', label: 'Price (EGP)', value: p.price, attrs: number(1, 1000000) })}
          ${input({ name: 'stock', label: 'Bottles in stock', value: p.stock, attrs: number(0, 100000) })}
          ${input({ name: 'size', label: 'Size (ml)', value: p.size, attrs: number(1, 1000) })}
          <label class="switch"><input type="checkbox" role="switch" name="live" ${p.live && html`checked`}> Show in the shop</label></fieldset>
        <fieldset class="group two"><legend>How it wears</legend>
          ${field({ name: 'reach', label: html`Carries <output data-reach>${metres(p.reach)}, ${distance(p.reach)}</output>`, control: html`<input type="range" id="f-reach" name="reach" min="0.5" max="5" step="0.5" value="${p.reach}">` })}
          ${field({ name: 'wear', label: html`Lasts <output data-wear>${p.wear} hours</output>`, control: html`<input type="range" id="f-wear" name="wear" min="1" max="24" step="1" value="${p.wear}">` })}</fieldset>
        <fieldset class="group two"><legend>The bottle</legend>
          <div class="field" data-field="shape"><span class="label" id="shape-label">Shape</span><div class="shapes" role="radiogroup" aria-labelledby="shape-label">${shapeOptions.map(({ value, label }) => html`<label><input type="radio" name="shape" value="${value}" ${value === p.shape && html`checked`}>${bottle({ ...BLANK, shape: value, size: 100 }, { label: false })}<span>${label}</span></label>`)}</div><span class="error" id="e-shape"></span></div>
          ${input({ name: 'color', label: 'Liquid colour', value: p.color, attrs: html`type="color"` })}
          <div class="field photo-field"><span class="label">Photo (optional)</span><span class="hint">Replaces the drawn bottle. JPG, PNG or WebP, up to 4 MB. A cut-out on a transparent background looks best.</span>
            <div class="photo-actions"><label class="btn">${icon('image')} <span data-photo-label>${p.photo ? 'Replace photo' : 'Choose photo'}</span><input class="sr" type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
              <button type="button" class="btn" data-photo-remove ${!p.photo && html`hidden`}>Remove photo</button></div></div></fieldset>
      </div>
      <aside class="preview" aria-label="Preview"><div class="preview-stand" data-stand></div><div data-preview></div></aside>
      <div class="editor-foot"><button class="btn main" data-save>${creating ? 'Add product' : 'Save changes'}</button><a class="btn" href="/admin/products">Cancel</a>
        ${!creating && html`<button type="button" class="btn bad" data-delete>Delete product</button>`}<span class="soft" data-state role="status"></span></div></form></div>`,

    mount(root) {
      const form = root.querySelector('form');
      const box = root.querySelector('[data-preview]');
      const stand = root.querySelector('[data-stand]');
      const state = root.querySelector('[data-state]');
      const removeButton = root.querySelector('[data-photo-remove]');
      const photoLabel = root.querySelector('[data-photo-label]');
      let photo = p.photo; // What the preview shows: a saved address, a local file, or nothing.
      let file = null;
      let objectUrl;
      let productId = creating ? null : p.id;
      let stockWas = p.stock;
      let details; // Set once saved, so a failed photo upload can be retried without re-adding the product.

      const values = () => ({ ...Object.fromEntries(new FormData(form)), photo: undefined, live: form.elements.live.checked });
      const snapshot = () => JSON.stringify(values()) + (file ? file.name : photo);
      let saved = snapshot();
      const dirty = () => snapshot() !== saved;

      let stage;
      let gone = false;
      let shown;
      let swap;
      const drawBottle = next => {
        const look = JSON.stringify([next.name, next.size, next.color, next.shape, next.photo]);
        if (look === shown?.look) return;
        shown = { look, product: next };
        wearWorld(stand, next.color);
        if (!stage) { stand.innerHTML = bottle(next); return; }
        clearTimeout(swap);
        swap = setTimeout(() => stage?.replace(shown.product), 120);
      };
      const draw = () => {
        const v = values();
        box.style.setProperty('--c', v.color);
        box.style.setProperty('--reach', v.reach);
        box.innerHTML = preview({ ...v, size: Number(v.size), photo });
        drawBottle({ id: 0, name: v.name.trim() || 'Name', size: Number(v.size) || 0, color: v.color, shape: v.shape, photo, reach: Number(v.reach) });
        form.querySelector('[data-reach]').textContent = `${metres(Number(v.reach))}, ${distance(Number(v.reach))}`;
        form.querySelector('[data-wear]').textContent = `${v.wear} ${v.wear === '1' ? 'hour' : 'hours'}`;
        form.querySelector('.shapes').style.setProperty('--picked', v.color);
        removeButton.hidden = !photo;
        photoLabel.textContent = photo ? 'Replace photo' : 'Choose photo';
        state.textContent = dirty() ? 'Not saved yet' : '';
      };
      const setPhoto = next => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        file = next;
        photo = objectUrl = next ? URL.createObjectURL(next) : undefined;
        photo ??= null;
        draw();
      };

      clearOnInput(form);
      form.addEventListener('input', draw);
      form.elements.photo.addEventListener('change', event => {
        const [next] = event.target.files;
        event.target.value = '';
        if (!next) return;
        if (!/^image\/(jpeg|png|webp)$/.test(next.type)) return toast('Use a JPG, PNG or WebP image.', { bad: true });
        if (next.size > PHOTO_LIMIT) return toast('That photo is over 4 MB. Choose a smaller one.', { bad: true });
        setPhoto(next);
      });
      removeButton.addEventListener('click', () => { setPhoto(null); form.elements.photo.focus(); });

      form.addEventListener('submit', event => {
        event.preventDefault();
        clearErrors(form);
        busy(form.querySelector('[data-save]'), async () => {
          try {
            const body = { ...values(), stockWas };
            details = productId ? await api.put(`/admin/products/${productId}`, body) : await api.post('/admin/products', body);
            productId = details.id;
            stockWas = details.stock;
            form.elements.stock.value = details.stock;
            if (file) await api.put(`/admin/products/${productId}/photo`, file);
            else if (!photo && details.photo) await api.delete(`/admin/products/${productId}/photo`);
            saved = snapshot();
            await router.go('/admin/products');
            toast(creating ? `${details.name} added` : `${details.name} saved`);
          } catch (error) {
            if (error.status === 401) return report(error);
            showErrors(form, error);
          }
        });
      });
      root.querySelector('[data-delete]')?.addEventListener('click', async event => {
        const agreed = await confirmAction({ title: `Delete ${p.name}?`, message: 'It leaves the shop and every open cart. Past orders keep its name and price. This can’t be undone.', action: 'Delete product' });
        if (!agreed) return;
        await busy(event.target, async () => {
          try {
            await api.delete(`/admin/products/${p.id}`);
            saved = snapshot();
            await router.go('/admin/products', { replace: true });
            toast(`${p.name} deleted`);
          } catch (error) { report(error); }
        });
      });

      router.setGuard(() => !dirty() || confirmAction({ title: 'Leave without saving?', message: 'Your changes to this product will be lost.', action: 'Leave', cancel: 'Keep editing' }));
      const warn = event => { if (dirty()) event.preventDefault(); };
      addEventListener('beforeunload', warn);
      draw();
      load3d().then(engine => {
        if (!engine || gone) return;
        stand.replaceChildren();
        stage = engine.mountStage(stand, [shown.product], { word: false, calm: reducedMotion() });
      });
      return () => {
        gone = true;
        clearTimeout(swap);
        stage?.destroy();
        removeEventListener('beforeunload', warn);
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    },
  };
}
