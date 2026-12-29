import * as THREE from '../vendor/three.js';
import { worldNow } from '../color.js';
import { buildBottle } from './bottle-model.js';
import { createSet, studio, warm } from './studio.js';

// Every bottle on the page is photographed by the shared renderer, so forty products don't need forty of them.
let set;
let preparing;
const models = new Map();
const MODEL_LIMIT = 24;

function modelOf(product) {
  const key = [product.id, product.shape, product.color, product.name, product.size, product.photo].join('|');
  let model = models.get(key);
  if (!model) {
    model = buildBottle(product);
    if (models.size >= MODEL_LIMIT) {
      const [oldest, stale] = models.entries().next().value;
      stale.userData.dispose();
      models.delete(oldest);
    }
  }
  models.delete(key);
  models.set(key, model);
  return model;
}

/** Prepares the materials, so the first picture doesn't hold up the page. */
export function prepareStills(product) {
  preparing ??= (async () => {
    set = createSet();
    const model = modelOf(product);
    set.scene.add(model);
    await warm(set).catch(() => {});
    set.scene.remove(model);
  })();
  return preparing;
}

/** Draws one bottle into a normal 2D canvas, turned by `yaw` and tipped by `pitch`. */
export function drawStill(canvas, product, { yaw = -0.35, pitch = 0.04, zoom = 1 } = {}) {
  const { renderer, canvas: shared } = studio;
  const { scene, camera } = set;
  let ratio = Math.min(devicePixelRatio, 2);
  const [width, height] = [canvas.clientWidth, canvas.clientHeight];
  if (!width || !height) return false;
  if (!shared.parentNode && (shared.width < width * ratio || shared.height < height * ratio)) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(Math.max(width, shared.width / ratio), Math.max(height, shared.height / ratio), false);
  }
  ratio = Math.min(ratio, shared.width / width, shared.height / height);
  const [w, h] = [Math.floor(width * ratio), Math.floor(height * ratio)];
  const model = modelOf(product);
  model.userData.onReady = () => drawStill(canvas, product, { yaw, pitch, zoom });
  scene.background.set(worldNow(product.color).bg);
  model.rotation.set(pitch, yaw, 0);
  scene.add(model);
  camera.aspect = w / h;
  camera.position.set(0, 0.15, (camera.aspect < 0.62 ? 7.4 * 0.62 / camera.aspect : 7.4) / zoom);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  // Drawn in a corner of the shared canvas, copied out, then the stage is put back before anyone sees it.
  const scale = renderer.getPixelRatio();
  const full = renderer.getSize(new THREE.Vector2());
  renderer.setViewport(0, 0, w / scale, h / scale);
  renderer.setScissor(0, 0, w / scale, h / scale);
  renderer.setScissorTest(true);
  renderer.render(scene, camera);
  scene.remove(model);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  canvas.getContext('2d').drawImage(shared, 0, shared.height - h, w, h, 0, 0, w, h);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, full.x, full.y);
  studio.redraw?.();
  return true;
}
