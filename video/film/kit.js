// The things on the desk: paper, coins, the stamp, the laptop, phones, the book, letters, the map.
import * as THREE from "three";
import { TTFLoader } from "three/addons/loaders/TTFLoader.js";
import { Font } from "three/addons/loaders/FontLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { feature } from "topojson";
import { V, clamp, lerp, rng, renderer, studio } from "./core.js";

export { THREE, RoundedBoxGeometry };
export const C = { green: 0x12463a, deep: 0x0d352c, red: 0xc4301c, ink: 0x17211d, wall: 0xdfe8e0, brass: 0xdcbc74, gold: 0xe9bd58, wood: 0x6b3d22, stone: 0xe9e4d6 };
/** Three states of light: cold while the money is in danger, clean while Kabla checks, warm when the money is safe. Each goes into World's options, with its own floor. */
export const MOOD = {
  cold: { keyColor: 0xd6e5ff, sky: 0x9dbbe2, back: 0x050d18, room: "cold", soft: 0.05, fog: [9, 26] },
  clean: { keyColor: 0xfffaf1, sky: 0xe9f3ee, back: 0xa9c1b5, room: "clean", soft: 0.1, fog: [11, 30] },
  warm: { keyColor: 0xffdcae, sky: 0xffe0bd, back: 0x170d07, room: true, soft: 0.08, fog: [9, 26] },
};
export const FLOOR = { cold: 0x10314f, clean: 0x86a697, warm: 0x55331d };
export const INK = "#0f2b23"; // Labels on a light floor.
export const PW = 2.1, PH = 2.97; // An A4 sheet. One unit is 10 cm.
const cache = new Map(), once = (k, make) => { if (!cache.has(k)) cache.set(k, make()); return cache.get(k); };
export const std = (color, roughness = 0.6, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
/** Metal with its own share of the room's light, so it never goes dull. */
export const metal = (color, roughness = 0.34, power = 1.5, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 1, envMap: studio(new THREE.Color(color).r > new THREE.Color(color).b * 1.6), envMapIntensity: power, ...more });
export const physical = (o) => new THREE.MeshPhysicalMaterial(o);
export function mesh(geometry, material, x = 0, y = 0, z = 0, shadow = true) { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadow; return m; }
export const group = (...o) => { const g = new THREE.Group(); g.add(...o.filter(Boolean)); return g; };
export const rbox = (w, h, d, r, material, x, y, z) => mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), material, x, y, z);

export function finish(tex, color = true) { tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; tex.anisotropy = 16; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true; return tex; }
export const picture = (url) => once(url, async () => { const im = new Image(); im.src = url; await im.decode(); const t = finish(new THREE.Texture(im)); t.keep = true; return t; });
export function canvas(w, h, draw, color = true) { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); draw(g, w, h); const t = finish(new THREE.CanvasTexture(c), color); t.canvas = c; return t; }
export const face = (size, weight = 800, stretch = 88) => `${weight} ${size}px Archivo`;

/** Soft noise for cloth, leather and paper bumps. */
export function noise(size, seed, layers, contrast = 1) {
  const t = canvas(size, size, (g) => {
    const r = rng(seed), d = g.createImageData(size, size), v = new Float32Array(size * size);
    for (const [cells, power, sx = 1] of layers) {
      const nx = Math.max(1, Math.round(cells * sx)), ny = cells, p = Float32Array.from({ length: nx * ny }, () => r());
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const fx = (x / size) * nx, fy = (y / size) * ny, x0 = fx | 0, y0 = fy | 0, u = fx - x0, w = fy - y0, a = u * u * (3 - 2 * u), b = w * w * (3 - 2 * w), at = (i, j) => p[((j % ny) * nx) + (i % nx)]; v[y * size + x] += power * lerp(lerp(at(x0, y0), at(x0 + 1, y0), a), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), a), b); }
    }
    const total = layers.reduce((s, l) => s + l[1], 0);
    for (let i = 0; i < v.length; i++) { const k = clamp(0.5 + (v[i] / total - 0.5) * contrast) * 255; d.data.set([k, k, k, 255], i * 4); } g.putImageData(d, 0, 0);
  }, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
/** The desk: green leather with a fine grain. */
export function desk(size = 60, color = 0x10443a, repeat = 1.1, rough = 0.78) {
  const bump = once("leather", () => { const t = noise(1024, 7, [[260, 1], [120, 0.8], [40, 0.5], [512, 0.35]], 2.1); t.keep = true; return t; }), tint = once("leather-tint", () => { const t = noise(512, 9, [[5, 1], [13, 0.6], [200, 0.25]], 1); t.keep = true; return t; });
  const b = bump.clone(), r = tint.clone(); b.repeat.set(size / repeat / 1.6, size / repeat / 1.6); r.repeat.set(size / 9, size / 9); b.needsUpdate = r.needsUpdate = true;
  const m = std(color, rough, 0, { bumpMap: b, bumpScale: 0.9, roughnessMap: r }); const p = mesh(new THREE.PlaneGeometry(size, size), m); p.rotation.x = -Math.PI / 2; p.castShadow = false; return p;
}

/** A sheet lying in the x/z plane, top edge towards -z. bend(u, v) gives [x, y, z] for u, v from 0 to 1. */
export class Sheet {
  constructor(map, { w = PW, h = PH, cols = 28, rows = 40, rough = 0.86, tint = 0xffffff } = {}) {
    Object.assign(this, { w, h, cols, rows }); this.geometry = new THREE.PlaneGeometry(w, h, cols, rows);
    const grain = once("paper", () => { const t = noise(512, 3, [[256, 1], [90, 0.7], [20, 0.3]], 1.6); t.repeat.set(2, 3); t.keep = true; return t; });
    this.mesh = mesh(this.geometry, std(tint, rough, 0, { map, bumpMap: grain, bumpScale: 0.12, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.lay();
  }
  lay(bend) {
    const p = this.geometry.attributes.position, { w, h, cols, rows } = this; let i = 0;
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) { const u = x / cols, v = y / rows, q = bend ? bend(u, v) : [(u - 0.5) * w, 0.004, (v - 0.5) * h]; p.setXYZ(i++, q[0], q[1], q[2]); }
    p.needsUpdate = true; if (bend || !this.flat) this.geometry.computeVertexNormals(); this.flat = !bend;
  }
}
/** Where a mark from marks.json sits on a flat sheet: [x0, z0, x1, z1]. */
export const onSheet = ([a, b, c, d], w = PW, h = PH) => [(a - 0.5) * w, (b - 0.5) * h, (c - 0.5) * w, (d - 0.5) * h];
/** A sharp close-up of part of the sheet, laid over it. area = [x0, y0, x1, y1] as parts of the page. */
export function patch(map, area, y = 0.0052) {
  const [a, b, c, d] = onSheet(area), m = mesh(new THREE.PlaneGeometry(c - a, d - b), std(0xffffff, 0.86, 0, { map, bumpMap: cache.get("paper"), bumpScale: 0.1 }), (a + c) / 2, y, (b + d) / 2); m.rotation.x = -Math.PI / 2; m.castShadow = false; return m;
}
/** A pen line that draws itself. points = [[x, z], ...]. set(k) shows the first part. */
export function pen(points, color, width = 0.012, y = 0.0075, rough = 0.1) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => V(x, y, z))), n = 160, pos = [], idx = [], p = V(), d = V();
  for (let i = 0; i <= n; i++) { curve.getPointAt(i / n, p); curve.getTangentAt(i / n, d); const s = width * (0.62 + 0.38 * Math.sin(Math.PI * clamp(i / n * 1.1)) + rough * Math.sin(i * 0.7)); pos.push(p.x - d.z * s / 2, y, p.z + d.x * s / 2, p.x + d.z * s / 2, y, p.z - d.x * s / 2); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = mesh(g, std(color, 0.5, 0, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })); m.castShadow = false; m.set = (k) => { m.visible = k > 0; g.setDrawRange(0, Math.floor(clamp(k) * n) * 6); }; m.set(0); return m;
}
/** A pen tick: right. */
export const check = (x, z, s, color, width = s * 0.2) => pen([[x - 0.5 * s, z + 0.04 * s], [x - 0.24 * s, z + 0.36 * s], [x - 0.17 * s, z + 0.4 * s], [x - 0.1 * s, z + 0.3 * s], [x + 0.14 * s, z - 0.16 * s], [x + 0.5 * s, z - 0.62 * s]], color, width, undefined, 0);
export function ring([x0, z0, x1, z1], color, pad = 0.05, width) { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2 + pad, rz = (z1 - z0) / 2 + pad * 0.8, pts = []; for (let i = 0; i <= 26; i++) { const a = -2.5 + (i / 26) * Math.PI * 2.16, k = 1 + 0.05 * Math.sin(i * 0.9) + i * 0.0016, c = Math.cos(a), s = Math.sin(a), e = 0.62; pts.push([cx + rx * k * Math.sign(c) * Math.abs(c) ** e, cz + rz * k * Math.sign(s) * Math.abs(s) ** e]); } return pen(pts, color, width); }

const fonts = {}; export async function loadFonts() { for (const w of [800, 600]) fonts[w] = new Font(await new TTFLoader().loadAsync(`assets/archivo-${w}.ttf`)); }
/** Solid letters standing up, centred on x, feet on y = 0. */
export function letters(text, size, material, { depth = size * 0.22, bevel = size * 0.014, weight = 800, spacing = 0, align = "center" } = {}) {
  const g = new THREE.Group(); let x = 0; g.glyphs = [];
  for (const ch of text) {
    const adv = (fonts[weight].data.glyphs[ch]?.ha ?? 300) * size / fonts[weight].data.resolution;
    if (ch !== " ") {
      const geo = once(`${ch}|${size}|${depth}|${weight}|${bevel}`, () => { const e = new THREE.ExtrudeGeometry(fonts[weight].generateShapes(ch, size), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 }); e.translate(0, 0, -depth / 2); return e; });
      const m = mesh(geo.clone(), material, x); m.home = x; m.adv = adv; g.add(m); g.glyphs.push(m);
    }
    x += adv + spacing;
  }
  g.width = x - spacing; g.name = text; if (align === "center") for (const m of g.glyphs) { m.position.x -= g.width / 2; m.home = m.position.x; } return g;
}

/** Things that stand far behind the subject, out of focus, so that no scene ends in an empty floor. list = [[what, x, z, size, turn], ...] */
export function still(list, light = 1) {
  const g = new THREE.Group(), m = (geo, mat, x, y, z) => mesh(geo, mat, x, y, z, false), cyl = (a, b, h, mat, x, y, z, open = false) => m(new THREE.CylinderGeometry(a, b, h, 40, 1, open), mat, x, y, z), brass = metal(C.brass, 0.34, 1.3), paperish = std(0xefe8d6, 0.85);
  const make = {
    lamp: (o) => { const shade = std(0x1c6a54, 0.35, 0, { side: THREE.DoubleSide }); o.add(cyl(0.42, 0.46, 0.09, brass, 0, 0.045, 0), cyl(0.03, 0.03, 2.0, brass, 0, 1.05, 0), cyl(0.26, 0.62, 0.5, shade, 0, 2.05, 0, true), m(new THREE.SphereGeometry(0.2, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd08a).multiplyScalar(2.6 * light), fog: false }), 0, 1.92, 0), cyl(0.55, 0.55, 0.02, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc87c).multiplyScalar(1.7 * light), fog: false }), 0, 1.81, 0)); },
    books: (o) => [[0x7c2a1c, 1.5], [0xe4dcc6, 1.32], [0x1f5a49, 1.42], [0xc99a3f, 1.12]].forEach(([c, w], i) => { const b = rbox(w, 0.2, 1.0, 0.03, std(c, 0.7), 0.05 * Math.sin(i * 4), 0.1 + i * 0.205, 0); b.rotation.y = 0.14 * Math.sin(i * 7 + 1); b.castShadow = false; o.add(b); }),
    mug: (o) => { o.add(cyl(0.34, 0.3, 0.72, std(0xb23420, 0.35), 0, 0.36, 0)); const h = m(new THREE.TorusGeometry(0.2, 0.05, 14, 32), std(0xb23420, 0.35), 0.36, 0.38, 0); o.add(h); },
    plant: (o) => { o.add(cyl(0.42, 0.3, 0.62, std(0xb8623a, 0.75), 0, 0.31, 0)); const leaf = new THREE.SphereGeometry(1, 16, 10), green = std(0x2f7a4f, 0.55); for (let i = 0; i < 15; i++) { const a = i * 2.4, r = 0.18 + (i % 4) * 0.13, l = m(leaf, green, Math.cos(a) * r, 0.95 + (i % 5) * 0.16, Math.sin(a) * r); l.scale.set(0.13, 0.5, 0.03); l.rotation.set(0.5 * Math.sin(a), -a, 0.75 * Math.cos(a), "YXZ"); o.add(l); } },
    crates: (o) => [[0, 0, 1], [1.08, 0, 0.92], [0.45, 1, 0.86]].forEach(([x, y, s], i) => { const b = rbox(s, s, s, 0.03, std([0xb98a55, 0xa87747, 0xc79a63][i], 0.85), x, y * 1.0 + s / 2, 0); b.rotation.y = 0.2 - i * 0.17; b.castShadow = false; o.add(b); }),
    window: (o) => { for (const x of [-1, 1]) for (const y of [0, 1]) o.add(m(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4fbff).multiplyScalar(1.25 * light), fog: false }), x, 1.6 + y * 2, 0)); },
  };
  for (const [what, x, z, size = 1, turn = 0] of list) { const o = new THREE.Group(); o.name = `behind: ${what}`; make[what](o); o.position.set(x, 0, z); o.scale.setScalar(size); o.rotation.y = turn; g.add(o); } return g;
}
/** A city at night, far behind: dark towers with lit windows. */
export function skyline(z = -11, seed = 6, wide = 34) {
  const r = rng(seed), g = new THREE.Group(), lit = canvas(256, 512, (c) => { c.fillStyle = "#0a1a2b"; c.fillRect(0, 0, 256, 512); for (let y = 0; y < 32; y++) for (let x = 0; x < 12; x++) if (r() < 0.36) { c.fillStyle = r() < 0.7 ? "#ffd79a" : "#bfe0ff"; c.globalAlpha = 0.25 + 0.75 * r(); c.fillRect(10 + x * 20, 8 + y * 16, 11, 8); } });
  for (let i = 0; i < 26; i++) { const h = 1.6 + 5.6 * r() ** 1.7, w = 0.8 + 1.1 * r(), t = lit.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w * 0.42, h * 0.2); t.offset.set(r(), r()); t.needsUpdate = true; const b = mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1, 1, 1).multiplyScalar(0.85), fog: false }), (i / 25 - 0.5) * wide + r() * 0.6, h / 2, z - r() * 4, false); g.add(b); } return g;
}

const coinFace = () => once("coin", () => { const t = canvas(512, 512, (g) => { g.fillStyle = "#777"; g.fillRect(0, 0, 512, 512); g.strokeStyle = "#fff"; g.lineWidth = 26; g.beginPath(); g.arc(256, 256, 226, 0, 7); g.stroke(); g.lineWidth = 5; g.strokeStyle = "#bbb"; g.beginPath(); g.arc(256, 256, 186, 0, 7); g.stroke(); g.fillStyle = "#fff"; g.font = "800 300px Archivo"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("$", 256, 272); }, false); t.keep = true; return t; });
const coinEdge = () => once("edge", () => { const t = canvas(1024, 8, (g) => { for (let i = 0; i < 128; i++) { g.fillStyle = i % 2 ? "#fff" : "#333"; g.fillRect(i * 8, 0, 8, 8); } }, false); t.keep = true; return t; });
export function coinParts(r = 0.17, h = 0.034, color = C.gold) { const side = metal(color, 0.38, 1.5, { bumpMap: coinEdge(), bumpScale: 1.5 }), top = metal(0xf2c55c, 0.32, 1.6, { bumpMap: coinFace(), bumpScale: 4 }); return [domed(new THREE.CylinderGeometry(r, r, h, 56, 1)), [side, top, top]]; }
/** Tilts the normals of the two faces outwards, so light rolls over a coin as if it were slightly domed. A flat face mirrors one spot and looks like card. */
function domed(g, tilt = 0.42) { const p = g.attributes.position, n = g.attributes.normal, r = g.parameters.radiusTop; for (let i = 0; i < p.count; i++) if (Math.abs(n.getY(i)) > 0.9) { const v = new THREE.Vector3((p.getX(i) / r) * tilt, Math.sign(n.getY(i)), (p.getZ(i) / r) * tilt).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; }
export function coin(r, h, color) { const [g, m] = coinParts(r, h, color); return mesh(g, m); }

/** The seal character, white on red, as the app prints it. */
export const sealMap = (bg = "#c4301c", rough = true, sign = "停") => canvas(1024, 1024, (g, w) => {
  const r = rng(5); g.clearRect(0, 0, w, w); g.fillStyle = bg; g.beginPath(); g.roundRect(30, 30, w - 60, w - 60, 46); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 22; g.beginPath(); g.roundRect(82, 82, w - 164, w - 164, 26); g.stroke();
  g.fillStyle = "#fff"; g.font = "700 690px 'Microsoft JhengHei', 'Noto Sans CJK HK', 'Noto Sans CJK TC'"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(sign, w / 2, w / 2 + 18);
  if (rough) { g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 1500; i++) { g.globalAlpha = r() * 0.55; g.beginPath(); g.arc(r() * w, r() * w, r() ** 4 * 13 + 0.7, 0, 7); g.fill(); } }
});
/** The printed seal on paper. set(k): 0 none, 1 dry. */
export function print(size) { const map = sealMap(), m = mesh(new THREE.PlaneGeometry(size, size), std(0xffffff, 0.42, 0, { map, transparent: true, polygonOffset: true, polygonOffsetFactor: -3 }), 0, 0.009, 0); m.rotation.x = -Math.PI / 2; m.castShadow = false; return m; }
/** A hand stamp: turned wood, a brass collar and a red block. Its face is at y = 0. */
export function stamp(size = 0.62) {
  const wood = physical({ color: 0x5a2f18, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18, bumpMap: once("grain", () => { const t = noise(512, 21, [[4, 1, 40], [9, 0.6, 20], [200, 0.2]], 1.4); t.keep = true; return t; }), bumpScale: 0.35 });
  const s = size, pts = [[0, 2.62], [0.16, 2.6], [0.31, 2.5], [0.385, 2.32], [0.36, 2.1], [0.25, 1.9], [0.185, 1.7], [0.17, 1.45], [0.2, 1.15], [0.3, 0.92], [0.4, 0.8], [0.44, 0.7], [0.44, 0.62], [0, 0.62]].map(([x, y]) => new THREE.Vector2(x * s, y * s));
  const handle = mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts.slice(0, -1)).getPoints(90).concat(pts.at(-1)), 72), wood), brass = metal(C.brass, 0.28, 1.6);
  const collar = mesh(new THREE.CylinderGeometry(0.452 * s, 0.452 * s, 0.1 * s, 64), brass, 0, 0.6 * s), plate = rbox(1.02 * s, 0.3 * s, 1.02 * s, 0.04 * s, wood, 0, 0.42 * s, 0), block = rbox(0.96 * s, 0.27 * s, 0.96 * s, 0.03 * s, std(0xa82313, 0.55), 0, 0.14 * s, 0);
  const g = group(handle, collar, plate, block), rim = mesh(new THREE.BoxGeometry(1.035 * s, 0.035 * s, 1.035 * s), brass, 0, 0.285 * s); g.add(rim); return g;
}

/** Text or a picture on a flat card facing up or forward. */
export function card(w, h, map, { rough = 0.6, up = false, basic = false, power = 1, transparent = false } = {}) { const m = mesh(new THREE.PlaneGeometry(w, h), basic ? new THREE.MeshBasicMaterial({ map, transparent, toneMapped: false, color: new THREE.Color(power, power, power) }) : std(0xffffff, rough, 0, { map, transparent })); if (up) m.rotation.x = -Math.PI / 2; m.castShadow = !basic && !transparent; return m; }

/** A laptop. Its screen is 2.9 wide and 1.8125 high; screen is the lit picture, face is a group on the glass with x right and y up. */
export function laptop(open = 1.92) {
  const alu = metal(0xc6ccca, 0.42, 1.1), dark = std(0x0c100f, 0.5), key = std(0x141a18, 0.62), g = new THREE.Group();
  g.add(rbox(3.25, 0.075, 2.2, 0.03, alu, 0, 0.055, 0)); const keys = new THREE.InstancedMesh(new RoundedBoxGeometry(0.172, 0.03, 0.15, 2, 0.012), key, 14 * 5 + 1), m = new THREE.Matrix4(); keys.castShadow = keys.receiveShadow = true;
  for (let i = 0; i < 70; i++) keys.setMatrixAt(i, m.makeTranslation(-1.3 + (i % 14) * 0.2, 0.1, -0.72 + Math.floor(i / 14) * 0.18)); keys.setMatrixAt(70, m.makeScale(5.4, 1, 1).setPosition(0, 0.1, 0.18)); g.add(keys);
  g.add(rbox(1.2, 0.006, 0.7, 0.003, std(0xa8b0ad, 0.42, 0.8), 0, 0.094, 0.68));
  const lid = new THREE.Group(); lid.position.set(0, 0.09, -1.08); lid.add(rbox(3.25, 2.12, 0.05, 0.024, alu, 0, 1.06, -0.03), rbox(3.19, 2.06, 0.012, 0.006, dark, 0, 1.06, 0));
  const screen = mesh(new THREE.PlaneGeometry(2.9, 1.8125), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 0, 1.09, 0.0075, false); lid.add(screen); lid.rotation.x = -(open - Math.PI / 2); g.add(lid);
  const front = new THREE.Group(); front.position.set(0, 1.09, 0.009); lid.add(front); return Object.assign(g, { lid, screen, front });
}
/** A phone lying in x/y, screen towards +z, 0.71 wide and 1.5365 high of glass. */
export function phone(map) { const g = group(rbox(0.8, 1.63, 0.085, 0.09, std(0x1b2422, 0.3, 0.85)), rbox(0.772, 1.602, 0.09, 0.08, std(0x050807, 0.25))); const s = mesh(new THREE.ShapeGeometry(rounded(0.71, 1.5365, 0.062), 12), new THREE.MeshBasicMaterial({ map, toneMapped: false }), 0, 0, 0.0462, false), p = s.geometry.attributes.position, uv = s.geometry.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.71 + 0.5, p.getY(i) / 1.5365 + 0.5); g.add(s); g.screen = s; return g; }
export function rounded(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h).lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y); return s; }
/** The pointer, on the laptop's glass. */
export function pointer(size = 0.075) { const s = new THREE.Shape([[0, 0], [0, -1.0], [0.24, -0.78], [0.4, -1.14], [0.55, -1.07], [0.4, -0.72], [0.72, -0.7]].map(([x, y]) => new THREE.Vector2(x * size, y * size))), b = mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 0, 0.004, false), e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.ShapeGeometry(s)), new THREE.LineBasicMaterial({ color: 0x000000 })); const o = mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.07, 0.16], [-0.07, -1.16], [0.2, -0.93], [0.36, -1.26], [0.66, -1.12], [0.52, -0.79], [0.9, -0.76]].map(([x, y]) => new THREE.Vector2(x * size, y * size)))), new THREE.MeshBasicMaterial({ color: 0x101614 }), 0, 0, 0.003, false); return group(o, b); }

/** Land, pressed out of a sheet, Pacific in the middle. at(lon, lat) gives the place on it. */
export const mapAt = (lon, lat, s = 0.062) => { let x = lon - 152; if (x < -180) x += 360; if (x > 180) x -= 360; const q = (lat * Math.PI) / 180; return [x * s, -(1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * q)) * 180 / Math.PI) * s]; };
export async function land(material, height = 0.05) {
  const topo = await fetch("node_modules/world-atlas/land-110m.json").then((r) => r.json()), shapes = [];
  for (const poly of feature(topo, topo.objects.land).features.flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates))) {
    const o = poly[0]; if (o.every((p) => p[1] < -60)) continue; let cut = false; const pts = o.map(([lon, lat], i) => { const a = mapAt(lon, lat); if (i && Math.abs(a[0] - mapAt(o[i - 1][0], o[i - 1][1])[0]) > 8) cut = true; return a; });
    if (cut) { for (const side of [-1, 1]) { const part = o.map(([lon, lat]) => { const a = mapAt(lon, lat); return side < 0 ? (a[0] > 0 ? [-180 * 0.062, a[1]] : a) : a[0] < 0 ? [180 * 0.062, a[1]] : a; }); shapes.push(new THREE.Shape(part.map(([x, z]) => new THREE.Vector2(x, -z)))); } } else shapes.push(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))));
  }
  const g = mergeGeometries(shapes.map((s) => new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 1 }))); g.rotateX(-Math.PI / 2); return mesh(g, material);
}
export const upload = (t) => renderer.initTexture(t);
