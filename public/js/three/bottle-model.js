import * as THREE from '../vendor/three.js';
import { world } from '../color.js';

const INK = 0x120e14;

/** A box with softly rounded vertical edges and bevelled faces. */
function roundedBox(w, h, d, r, bevel) {
  const [x, y] = [w / 2 - bevel, h / 2 - bevel];
  const s = new THREE.Shape();
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 8 });
  g.translate(0, 0, -(d - bevel * 2) / 2);
  return g;
}

function lathe(points, { segments = 72, depth = 1, flat = false } = {}) {
  let g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
  if (flat) { g.rotateY(Math.PI / segments); g = g.toNonIndexed(); }
  g.scale(1, 1, depth);
  g.computeVertexNormals();
  return g;
}

/** Rounded-corner outline of a cylinder or cone, from the centre of the base to the centre of the top. */
function tube(bottom, top, y0, y1, r = 0.05) {
  const arc = (cx, cy, from) => Array.from({ length: 6 }, (_, i) => {
    const a = from + (i / 5) * (Math.PI / 2);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
  return [[0, y0], ...arc(bottom - r, y0 + r, -Math.PI / 2), ...arc(top - r, y1 - r, 0), [0, y1]];
}

// The flask's outline: radius at a height between -0.8 and 0.72.
const flaskRadius = y => {
  const t = (y + 0.8) / 1.52;
  return 0.24 + 0.62 * Math.sqrt(Math.max(0, 1 - ((t - 0.4) / 0.62) ** 2));
};
const flask = (inset, y0, y1) => {
  const rows = Array.from({ length: 40 }, (_, i) => y0 + ((y1 - y0) * i) / 39);
  return [[0, y0], ...rows.map(y => [flaskRadius(y) - inset, y]), [0, y1]];
};

// Each shape: the glass, the liquid inside it, the cap, and how its front face curves so the label can follow.
const SHAPES = {
  square: () => ({
    glass: roundedBox(1.3, 1.55, 0.66, 0.1, 0.06).translate(0, -0.03, 0), liquid: roundedBox(1.12, 1.12, 0.48, 0.05, 0.04).translate(0, -0.12, 0),
    top: 0.75, cap: roundedBox(0.62, 0.58, 0.56, 0.03, 0.03), capHeight: 0.58, label: [0.72, 0.5, -0.12], front: () => 0.33,
  }),
  round: () => ({
    glass: lathe(flask(0, -0.8, 0.72), { depth: 0.62 }), liquid: lathe(flask(0.09, -0.69, 0.22), { depth: 0.6 }),
    top: 0.72, cap: new THREE.SphereGeometry(0.33, 48, 32), capHeight: 0.62, label: [0.68, 0.44, -0.2],
    front: x => 0.62 * flaskRadius(-0.2) * Math.sqrt(1 - (x / flaskRadius(-0.2)) ** 2),
  }),
  tall: () => ({
    glass: lathe(tube(0.44, 0.44, -1, 0.85, 0.07)), liquid: lathe(tube(0.355, 0.355, -0.88, 0.5, 0.03)),
    top: 0.85, cap: lathe(tube(0.31, 0.31, -0.26, 0.26, 0.035)), capHeight: 0.52, label: [0.56, 0.5, -0.3],
    front: x => Math.sqrt(0.44 ** 2 - x ** 2),
  }),
  faceted: () => ({
    glass: lathe([[0, -0.8], [0.52, -0.8], [0.74, -0.58], [0.74, 0.34], [0.32, 0.74], [0, 0.74]], { segments: 8, depth: 0.72, flat: true }),
    liquid: lathe([[0, -0.68], [0.46, -0.68], [0.63, -0.53], [0.63, 0.2], [0, 0.2]], { segments: 8, depth: 0.7, flat: true }),
    top: 0.74, cap: lathe([[0, -0.3], [0.25, -0.3], [0.37, 0.24], [0.31, 0.3], [0, 0.3]], { segments: 8, flat: true }), capHeight: 0.6,
    label: [0.5, 0.5, -0.12], front: () => 0.74 * Math.cos(Math.PI / 8) * 0.72,
  }),
};
const built = new Map();
const shapeOf = name => {
  if (!built.has(name)) built.set(name, SHAPES[name]());
  return built.get(name);
};

/** Splits a name into at most two lines of similar length. */
export function balance(name) {
  const words = name.split(/\s+/);
  if (words.length < 2) return [name];
  const widest = n => Math.max(words.slice(0, n).join(' ').length, words.slice(n).join(' ').length);
  let at = 1;
  for (let i = 2; i < words.length; i += 1) if (widest(i) < widest(at)) at = i;
  return [words.slice(0, at).join(' '), words.slice(at).join(' ')];
}

function labelTexture({ name, size }, [w, h]) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = Math.round(640 * h / w);
  const c = canvas.getContext('2d');
  c.fillStyle = '#fdfcfd';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#120e14';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const lines = balance(name);
  let font = 150;
  do { font -= 4; c.font = `600 ${font}px "Bodoni Moda", serif`; } while (font > 30 && lines.some(l => c.measureText(l).width > 540));
  const middle = canvas.height * 0.45;
  lines.forEach((line, i) => c.fillText(line, 320, middle + (i - (lines.length - 1) / 2) * font * 1.02));
  c.font = '400 34px "Readex Pro", sans-serif';
  c.fillText(`${size} ml`, 320, canvas.height - 52);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Darkens the glass where it turns away from you, which is what makes its edges readable on a flat colour. */
const rimMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
  vertexShader: 'varying vec3 vN, vV; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec3 vN, vV; void main(){ float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(vec3(1. - f * .55), 1.); }',
});

/** Clear glass: only its highlights are added, so the colour behind it stays true. */
function glassMaterial() {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x000000, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0, ior: 1.5, envMapIntensity: 0.9,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = max(outgoingLight - .016, 0.);\n#include <opaque_fragment>');
  };
  return m;
}

/** Perfume: lit from above, deeper at the bottom, with a bright line where its surface meets the glass. */
function liquidMaterial(juice, geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, transmission: 1, thickness: 0.8, ior: 1.36, roughness: 0.02, metalness: 0,
    attenuationColor: juice, attenuationDistance: 0.6, envMapIntensity: 0.6, specularIntensity: 0.7,
  });
  m.onBeforeCompile = shader => {
    shader.uniforms.span = { value: new THREE.Vector2(min.y, max.y) };
    shader.uniforms.juice = { value: juice };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 span; varying float vLevel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLevel = (position.y - span.x) / (span.y - span.x);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 juice; varying float vLevel;')
      .replace('#include <opaque_fragment>', `float level = clamp(vLevel, 0., 1.);
        outgoingLight = mix(outgoingLight, juice, .3) * mix(.62, 1.3, smoothstep(0., 1., level));
        outgoingLight += juice * .55 * smoothstep(.955, .985, level);
        #include <opaque_fragment>`);
  };
  return m;
}

export function buildBottle(product) {
  const group = new THREE.Group();
  const owned = [];
  const own = item => { owned.push(item); return item; };
  const body = new THREE.Group();
  group.add(body);
  group.userData = { cap: null, head: null, nozzle: 1, dispose: () => owned.forEach(o => o.dispose()) };

  if (product.photo) {
    const texture = own(new THREE.TextureLoader().load(product.photo, t => {
      const ratio = t.image.width / t.image.height;
      card.scale.set(Math.min(2.4, 2.4 * ratio), Math.min(2.4, 2.4 / ratio) * Math.min(1, 1), 1);
      if (ratio < 1) card.scale.y = 2.4;
      group.userData.onReady?.();
    }));
    texture.colorSpace = THREE.SRGBColorSpace;
    const card = new THREE.Mesh(own(new THREE.PlaneGeometry(1, 1)), own(new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide })));
    card.scale.set(0.001, 0.001, 1);
    body.add(card);
    group.userData.flat = true;
    return group;
  }

  const shape = shapeOf(product.shape);
  const { liquid } = world(product.color);
  const juice = new THREE.Color(liquid);

  body.add(new THREE.Mesh(shape.liquid, own(liquidMaterial(juice, shape.liquid))));

  const chrome = own(new THREE.MeshStandardMaterial({ color: 0xe9e6ec, metalness: 1, roughness: 0.16 }));
  const lacquer = own(new THREE.MeshPhysicalMaterial({ color: INK, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.04 }));
  const straw = new THREE.Mesh(own(new THREE.CylinderGeometry(0.022, 0.022, 1.25, 12)), own(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })));
  straw.position.y = 0.08;
  body.add(straw);

  const collar = new THREE.Mesh(own(new THREE.CylinderGeometry(0.23, 0.23, 0.13, 48)), chrome);
  collar.position.y = shape.top + 0.05;
  body.add(collar);
  const head = new THREE.Group();
  const button = new THREE.Mesh(own(new THREE.CylinderGeometry(0.135, 0.135, 0.24, 40)), chrome);
  const hole = new THREE.Mesh(own(new THREE.SphereGeometry(0.022, 12, 12)), lacquer);
  hole.position.set(0.135, 0.05, 0);
  head.add(button, hole);
  head.position.y = shape.top + 0.2;
  body.add(head);
  const cap = new THREE.Mesh(shape.cap, lacquer);
  cap.position.y = shape.top + 0.12 + shape.capHeight / 2;
  cap.userData.rest = cap.position.y;
  body.add(cap);

  const glass = new THREE.Mesh(shape.glass, own(glassMaterial()));
  const rim = new THREE.Mesh(shape.glass, own(rimMaterial()));
  rim.renderOrder = 2;
  glass.renderOrder = 3;
  body.add(rim, glass);

  const [w, h, y] = shape.label;
  const paper = own(new THREE.PlaneGeometry(w, h, 24, 1));
  const points = paper.attributes.position;
  for (let i = 0; i < points.count; i += 1) points.setZ(i, shape.front(points.getX(i)) + 0.008);
  paper.computeVertexNormals();
  const label = new THREE.Mesh(paper, own(new THREE.MeshStandardMaterial({ map: own(labelTexture(product, shape.label)), roughness: 0.75, envMapIntensity: 0.75 })));
  label.position.y = y;
  body.add(label);

  const height = shape.top + 0.12 + shape.capHeight + (product.shape === 'tall' ? 1 : 0.8);
  body.position.y = (product.shape === 'tall' ? 1 : 0.8) - height / 2;
  group.scale.setScalar(product.size >= 100 ? 1 : 0.9);
  Object.assign(group.userData, { cap, head, headRest: head.position.y, nozzle: body.position.y + shape.top + 0.25, foot: -height / 2 });
  return group;
}
