import * as THREE from '../vendor/three.js';
import { worldNow } from '../color.js';
import { balance, buildBottle } from './bottle-model.js';
import { createSet, studio, warm } from './studio.js';

const DISTANCE = 8;
const WORD_DEPTH = -1.7;
const SPRAY_SECONDS = 2.6;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const ease = (dt, speed) => 1 - Math.exp(-dt * speed);

// Kept between pages, so opening one never has to set the scene again.
let set;

function wordTexture(text, stacked) {
  const lines = stacked ? balance(text) : [text];
  const surface = document.createElement('canvas');
  const c = surface.getContext('2d');
  const font = size => `600 ${size}px "Bodoni Moda", serif`;
  c.font = font(200);
  const widest = Math.max(...lines.map(l => c.measureText(l).width));
  const size = Math.min(560, (200 * 2400) / widest);
  surface.width = Math.ceil((widest * size) / 200) + 60;
  surface.height = Math.ceil(size * (0.9 * lines.length + 0.42));
  c.font = font(size);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#fff';
  lines.forEach((line, i) => c.fillText(line, surface.width / 2, size * (0.9 * (i + 1) + 0.04)));
  const texture = new THREE.CanvasTexture(surface);
  texture.anisotropy = 8;
  return { texture, ratio: surface.width / surface.height };
}

/** The name is painted opaque, background included, because glass only refracts what is solid. */
function buildWord(text, ink, backdrop, stacked, strength) {
  const { texture, ratio } = wordTexture(text, stacked);
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: texture }, ink: { value: new THREE.Color(ink) }, backdrop: { value: backdrop }, strength: { value: strength } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D map; uniform vec3 ink, backdrop; uniform float strength; varying vec2 vUv;
      void main(){ float a = texture2D(map, vUv).a * strength; if (a < .004) discard; gl_FragColor = vec4(mix(backdrop, ink, a), 1.);
      #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.userData = { ratio, dispose: () => { mesh.geometry.dispose(); texture.dispose(); material.dispose(); } };
  return mesh;
}

function buildShadow() {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 256;
  const c = surface.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(18,14,20,.62)'); g.addColorStop(0.35, 'rgba(18,14,20,.26)'); g.addColorStop(1, 'rgba(18,14,20,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
  const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(surface), transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.userData.dispose = () => { mesh.geometry.dispose(); material.map.dispose(); material.dispose(); };
  return mesh;
}

/** Fine droplets thrown sideways from the nozzle. How far they get depends on the perfume's own reach. */
function buildMist() {
  const count = 1800;
  const seeds = new Float32Array(count * 4).map(() => Math.random());
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: -1 }, reach: { value: 2 }, scale: { value: 1 }, tint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `attribute vec4 seed; uniform float time, reach, scale; varying float alpha;
      void main(){ float age = (time - seed.x * .55) / (1.1 + seed.y * .8); float a = clamp(age, 0., 1.); float go = 1. - pow(1. - a, 3.);
      float angle = seed.z * 6.2832; float spread = sqrt(seed.w) * go * reach * .3;
      vec3 p = vec3(go * reach * (.12 + seed.y * .88), cos(angle) * spread * (.25 + seed.y) - a * a * .18, sin(angle) * spread + go * .5);
      p.xy += .05 * go * vec2(sin(time * 3. + angle), cos(time * 2.3 + angle * 2.));
      alpha = age <= 0. || age >= 1. ? 0. : smoothstep(0., .06, a) * pow(1. - a, 1.4);
      vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = scale * mix(.014, .13, go * seed.w) / -v.z; }`,
    fragmentShader: `uniform vec3 tint; varying float alpha; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(tint, alpha * .38 * smoothstep(1., 0., d));
      #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  points.visible = false;
  points.userData.dispose = () => { geometry.dispose(); material.dispose(); };
  return points;
}

/**
 * Puts bottles on a full-bleed stage. Several products make a carousel you can drag through;
 * a single one becomes an object you can turn in any direction.
 */
export function mountStage(host, products, { start = 0, word = true, wordStrength = 1, shift = () => 0, calm = false, onChange, onSpray } = {}) {
  set ??= createSet();
  const { canvas, renderer } = studio;
  const { scene, camera } = set;
  host.append(canvas);

  const n = products.length;
  const solo = n === 1;
  const root = new THREE.Group();
  scene.add(root);
  const shadow = buildShadow();
  const mist = buildMist();
  root.add(shadow, mist);

  let items = products.map(build);
  let [width, height] = [1, 1];
  let view = { w: 1, h: 1 };
  let position = start;
  let target = start;
  let shown = start;
  let intro = calm ? 0 : 1;
  let clock = 0;
  let sprayAt = -10;
  let drag = null;
  let turn = { yaw: -0.35, pitch: 0, vyaw: 0 };
  let pointer = { x: 0, y: 0 };
  let look = { x: 0, y: 0 };
  let frame = 0;
  let last = 0;
  let visible = true;
  let stacked;
  let quality = 1;
  let slowFrames = 0;
  let ready = false;

  function build(product) {
    const colours = worldNow(product.color);
    const model = buildBottle(product);
    model.userData.onReady = () => wake();
    root.add(model);
    return { product, model, word: null, bg: new THREE.Color(colours.bg), ink: colours.ink };
  }
  const wrap = d => (solo ? d : ((((d + n / 2) % n) + n) % n) - n / 2);
  const active = () => ((Math.round(target) % n) + n) % n;

  function resize() {
    [width, height] = [host.clientWidth, host.clientHeight];
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, width < 700 ? 1.75 : 1.6) * quality);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    view.h = 2 * DISTANCE * Math.tan((camera.fov * Math.PI) / 360);
    view.w = view.h * camera.aspect;
    const narrow = camera.aspect < 0.95;
    if (word && stacked !== narrow) {
      stacked = narrow;
      for (const item of items) {
        if (item.word) { root.remove(item.word); item.word.userData.dispose(); }
        item.word = buildWord(item.product.name, item.ink, scene.background, narrow, wordStrength);
        root.add(item.word);
      }
    }
    if (ready) draw(0);
  }

  function draw(dt) {
    clock += dt;
    if (calm) position = target; else position += (target - position) * ease(dt, 5.5);
    intro = Math.max(0, intro - dt / 1.1);
    const settle = intro ** 3;
    look.x += (pointer.x - look.x) * ease(dt, 4);
    look.y += (pointer.y - look.y) * ease(dt, 4);
    if (solo && !drag) { turn.yaw += turn.vyaw * dt; turn.vyaw *= Math.exp(-dt * 2.4); turn.pitch += (0 - turn.pitch) * ease(dt, 2); }

    // The room's colour is always a blend of the two nearest perfumes.
    const near = Math.floor(position);
    const at = i => items[((i % n) + n) % n];
    scene.background.copy(at(near).bg).lerp(at(near + 1).bg, smooth(0.15, 0.85, position - near));

    let fit = Math.min(1, view.w / 2.1);
    let lift = 0;
    if (stacked) {
      // On phones the bottle stays clear of the header above it and the text below it.
      const unit = view.h / height;
      fit = Math.min(fit, ((height - 290) * unit) / 2.25);
      lift = Math.max(0, 1.18 * fit - (height / 2 - 215) * unit);
    }
    const spacing = Math.max(view.w * 0.6 + 0.2, 1.7);
    const spray = clock - sprayAt;
    const lifted = calm ? 0 : smooth(0, 0.35, spray) * (1 - smooth(1.9, SPRAY_SECONDS, spray));

    items.forEach((item, i) => {
      const d = wrap(i - position);
      const { model } = item;
      const { cap, head, headRest, flat } = model.userData;
      const base = item.product.size >= 100 ? 1 : 0.9;
      model.visible = Math.abs(d) < 1.45;
      const front = i === active();
      const float = calm ? 0 : Math.sin(clock * 1.1 + i) * 0.035;
      model.position.set(d * spacing + shift(view), float + lift + settle * 3.2, -Math.abs(d) * 1.3);
      model.scale.setScalar(base * fit * (1 - Math.min(Math.abs(d), 1) * 0.12));
      const yaw = (solo ? turn.yaw : -0.32 + d * 1.5) + look.x * 0.35 + settle * 5;
      model.rotation.set((solo ? turn.pitch : 0) + look.y * 0.12, flat ? yaw * 0.5 : yaw, calm ? 0 : Math.sin(clock * 0.8 + i) * 0.012 - d * 0.1);
      if (cap) {
        const up = front ? lifted : 0;
        cap.position.set(-up * 0.75, cap.userData.rest + up * 0.75, up * 0.1);
        cap.rotation.z = up * 0.7;
        head.position.y = headRest - (front && !calm ? smooth(0.5, 0.6, spray) * (1 - smooth(1, 1.15, spray)) * 0.07 : 0);
      }
      if (item.word) {
        const depth = (DISTANCE - WORD_DEPTH) / DISTANCE;
        const full = view.w * depth;
        const w = Math.min(full * (stacked ? 0.92 : 0.88), view.h * depth * (stacked ? 0.62 : 0.66) * item.word.userData.ratio);
        item.word.scale.set(w, w / item.word.userData.ratio, 1);
        item.word.position.set(d * full * 1.08 + look.x * -0.12, (stacked ? 0.19 : 0.1) * view.h + lift, WORD_DEPTH);
        item.word.visible = Math.abs(d) < 1;
        item.word.material.uniforms.strength.value = wordStrength;
      }
    });

    const lead = items[active()].model;
    shadow.position.set(lead.position.x, (lead.userData.foot ?? -1.2) * lead.scale.x - 0.06 + lift, lead.position.z);
    shadow.scale.setScalar(fit * (1 - settle * 0.7));
    shadow.material.opacity = (1 - settle) * (1 - Math.min(1, Math.abs(position - target)) * 0.6);

    mist.visible = !calm && spray > 0.55 && spray < 3.2;
    if (mist.visible) {
      const { product } = items[active()];
      mist.material.uniforms.time.value = spray - 0.55;
      mist.material.uniforms.reach.value = 0.7 + product.reach * 0.62;
      mist.material.uniforms.scale.value = renderer.domElement.height * 2.1;
      mist.position.set(lead.position.x + 0.1, lead.position.y + lead.userData.nozzle * lead.scale.x, 0);
    }

    camera.position.set(look.x * 0.16, 0.12 + look.y * -0.1, DISTANCE);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);

    const now = ((Math.round(position) % n) + n) % n;
    if (now !== shown) { shown = now; onChange?.(now); }
  }

  const moving = () => !calm || drag || Math.abs(target - position) > 0.001;
  function tick(time) {
    frame = 0;
    if (!visible || document.hidden || !host.isConnected) return;
    const gap = (time - last) / 1000 || 0.016;
    const dt = Math.min(0.05, gap);
    last = time;
    draw(dt);
    // A phone that can't keep up gets a softer picture instead of a stuttering one.
    slowFrames = gap > 0.03 && gap < 0.2 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames > 45 && quality > 0.6) { quality -= 0.2; slowFrames = 0; resize(); }
    if (moving()) frame = requestAnimationFrame(tick);
  }
  function wake() { if (!frame && ready) { last = performance.now(); frame = requestAnimationFrame(tick); } }

  const ac = new AbortController();
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal: ac.signal });
  on(host, 'pointerdown', e => {
    if (e.button || e.target.closest('a, button')) return;
    drag = { x: e.clientX, y: e.clientY, from: target, yaw: turn.yaw, pitch: turn.pitch, moved: 0, time: performance.now(), lastX: e.clientX };
    host.setPointerCapture(e.pointerId);
    host.classList.add('dragging');
  });
  on(host, 'pointermove', e => {
    const box = host.getBoundingClientRect();
    if (e.pointerType === 'mouse') pointer = { x: ((e.clientX - box.left) / box.width) * 2 - 1, y: ((e.clientY - box.top) / box.height) * 2 - 1 };
    if (!drag) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (solo) {
      turn.yaw = drag.yaw + dx * 0.011;
      turn.pitch = Math.max(-0.5, Math.min(0.6, drag.pitch + dy * 0.006));
      const now = performance.now();
      turn.vyaw = Math.max(-9, Math.min(9, ((e.clientX - drag.lastX) * 11) / Math.max(8, now - drag.time)));
      drag.lastX = e.clientX;
      drag.time = now;
    } else target = drag.from - (dx / width) * 1.5;
    wake();
  });
  const release = e => {
    if (!drag) return;
    const { moved, from } = drag;
    drag = null;
    host.classList.remove('dragging');
    if (!solo) {
      const pull = target - from;
      target = Math.abs(pull) > 0.12 ? (pull > 0 ? Math.ceil(from + 0.01) : Math.floor(from - 0.01)) : Math.round(from);
    }
    if (moved < 6 && e.type === 'pointerup') api.spray();
    wake();
  };
  on(host, 'pointerup', release);
  on(host, 'pointercancel', release);
  on(host, 'pointerleave', () => { pointer = { x: 0, y: 0 }; });
  on(document, 'visibilitychange', wake);
  on(window, 'themechange', () => {
    for (const item of items) {
      const { bg, ink } = worldNow(item.product.color);
      item.bg.set(bg);
      item.word?.material.uniforms.ink.value.set(ink);
    }
    if (ready) draw(0);
  });
  const sizes = new ResizeObserver(() => { resize(); wake(); });
  sizes.observe(host);
  const sight = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); }, { rootMargin: '200px' });
  sight.observe(host);

  const api = {
    go(index) { target = Math.round(target) + wrap(index - active()); wake(); },
    step(by) { target = Math.round(target) + by; wake(); },
    spray() {
      if (clock - sprayAt < SPRAY_SECONDS && !calm) return;
      sprayAt = clock;
      if (solo && !calm) turn.vyaw = 0;
      onSpray?.(items[active()].product);
      wake();
    },
    /** Swaps the only bottle for an edited one, keeping the angle. */
    replace(product) {
      const [old] = items;
      root.remove(old.model);
      old.model.userData.dispose();
      items = [build(product)];
      wake();
    },
    destroy() {
      ac.abort();
      ready = false;
      if (studio.redraw === redraw) studio.redraw = null;
      host.classList.remove('is-3d');
      sizes.disconnect();
      sight.disconnect();
      cancelAnimationFrame(frame);
      scene.remove(root);
      for (const item of items) { item.model.userData.dispose(); item.word?.userData.dispose(); }
      shadow.userData.dispose();
      mist.userData.dispose();
      if (canvas.parentNode === host) canvas.remove();
    },
  };
  resize();
  const redraw = () => {
    const box = host.getBoundingClientRect();
    if (box.bottom > -300 && box.top < innerHeight + 300) draw(0);
  };
  const begin = () => {
    if (ac.signal.aborted) return;
    ready = true;
    studio.redraw = redraw;
    draw(0);
    host.classList.add('is-3d');
    wake();
  };
  api.ready = warm(set).then(begin, begin);
  return api;
}
