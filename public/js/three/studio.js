import * as THREE from '../vendor/three.js';

/** Lets the browser draw and answer clicks between heavy steps. */
export const breathe = () => new Promise(done => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; requestAnimationFrame(() => c.port2.postMessage(0)); setTimeout(() => c.port2.postMessage(0), 100); });

// One renderer does everything: starting a second would double the setup time and the memory.
// `redraw` is set by the stage, whose canvas the still pictures borrow for a moment.
export const studio = { canvas: null, renderer: null, environment: null, redraw: null };

/** Photographic lighting: two tall softboxes, one overhead, and a dim room between them. */
export async function prepareStudio() {
  const canvas = Object.assign(document.createElement('canvas'), { className: 'stage-gl' });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping; // Keeps each world colour identical to the page around it.

  await breathe();

  const room = new THREE.Scene();
  room.background = new THREE.Color(0.13, 0.13, 0.14);
  const box = (w, h, x, y, z, power) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(power), side: THREE.DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  };
  box(2.2, 7, -5, 1, 2.4, 7);
  box(0.9, 7, 5, 0.5, 1.5, 6);
  box(6, 2.2, 0, 6, 1, 3.5);
  box(8, 3, 0, -5, 0, 0.7);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.015).texture;
  pmrem.dispose();
  room.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });

  Object.assign(studio, { canvas, renderer, environment });
  await breathe();
}

/** A scene and camera standing in that light. */
export function createSet() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  scene.environment = studio.environment;
  const key = new THREE.DirectionalLight(0xffffff, 1.3);
  key.position.set(-3, 4, 5);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  return { scene, camera };
}

/** Prepares materials in the background, both for the screen and for the pass that glass looks through. */
export async function warm({ scene, camera }) {
  const { renderer } = studio;
  const behindGlass = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const ready = [renderer.compileAsync(scene, camera)];
  renderer.setRenderTarget(behindGlass);
  ready.push(renderer.compileAsync(scene, camera));
  renderer.setRenderTarget(null);
  await Promise.all(ready);
  behindGlass.dispose();
}

export const fonts = () => Promise.race([
  Promise.all([document.fonts.load('600 100px "Bodoni Moda"'), document.fonts.load('400 30px "Readex Pro"')]),
  new Promise(done => setTimeout(done, 2500)),
]).catch(() => {});
