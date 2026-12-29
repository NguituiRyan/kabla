// The swap, the money, the three billion, the map.
import { V, World, clamp, lerp, seg, E, path, spring, rng } from "./core.js";
import * as K from "./kit.js";
const { C, THREE, onSheet, std } = K, marks = await fetch("assets/marks.json").then((r) => r.json()), M = marks.invoice;

/** The first picture lasts this long: the account number turning. Then the invoice falls. */
const CUT = 0.9;
/** Number wheels let into the paper, for the digits of the account that change: 012-447-118836 becomes 012-866-150631. */
function wheels() {
  const [x0, z0, x1, z1] = onSheet(M.digits), h = z1 - z0, adv = (x1 - x0) / 4, dash = adv * 0.599, R = h * 1.7, g = new THREE.Group(), cz = (z0 + z1) / 2, n = 10, left = x0 - 5 * adv - dash;
  const turn = [["447", "866", left], ["118836", "150631", x0 - 2 * adv]].flatMap(([a, b, x]) => [...a].map((q, i) => ({ from: +q, to: +b[i], x: x + adv * (i + 0.5) })));
  const tex = K.canvas(128, 1280, () => {}), paint = (k) => { const c = tex.canvas.getContext("2d"), q = Math.round(k * 32) / 32; if (tex.q === q) return; tex.q = q; c.fillStyle = "#fdfdfb"; c.fillRect(0, 0, 128, 1280); c.fillStyle = `rgb(${lerp(18, 196, q)},${lerp(18, 48, q)},${lerp(18, 28, q)})`; c.font = `${q > 0.5 ? 700 : 500} 88px Arial`; c.textAlign = "center"; c.textBaseline = "middle"; for (let i = 0; i < n; i++) c.fillText(String(i), 64, 1280 - (i * 128 + 64) + 4); tex.needsUpdate = true; };
  paint(0); const m = std(0xffffff, 0.7, 0, { map: tex });
  const all = turn.map(({ x }) => { const geo = new THREE.CylinderGeometry(R, R, adv * 0.94, 90, 1, true); geo.rotateZ(Math.PI / 2); const uv = geo.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, 1 - uv.getY(j), uv.getX(j)); const d = K.mesh(geo, m, x, 0.0052 - R + R * 0.085, cz); g.add(d); return d; });
  const frame = K.mesh(new THREE.PlaneGeometry(x1 - left + h * 0.2, h * 1.62), std(0x1a211e, 0.8), (left + x1) / 2 + h * 0.06, 0.0056, cz), hyphen = K.mesh(new THREE.PlaneGeometry(dash * 0.62, h * 0.09), std(0xfdfdfb, 0.7), x0 - 2 * adv - dash / 2, 0.006, cz + h * 0.05); for (const q of [frame, hyphen]) { q.rotation.x = -Math.PI / 2; q.castShadow = false; g.add(q); }
  g.set = (t, a, b) => { all.forEach((d, i) => { const { from: s, to: e } = turn[i], turns = (e - s + 10) % 10 + 10 * (1 + i % 2), k = seg(t, a + i * 0.04, b - (8 - i) * 0.045, E.inout), v = s + turns * k; d.rotation.x = zero + (v / n) * Math.PI * 2; }); paint(seg(t, b - 0.35, b, E.line)); };
  const zero = -Math.PI / 2 + (0.5 / n) * Math.PI * 2; g.cz = cz; g.cx = (x0 + x1) / 2; g.first = left - 3 * adv - dash; g.last = x1; return g;
}

async function invoiceWorld({ say }) {
  const w = new World({ ...K.MOOD.clean, fog: null, key: [-0.75, 0.62, -0.35], keyPower: 3.3, skyPower: 1.05, reach: 2.4 }), sheet = new K.Sheet(await K.picture("assets/invoice.png")), floor = K.desk(60, K.FLOOR.clean);
  const calm = [K.MOOD.clean.keyColor, K.MOOD.clean.sky, K.MOOD.clean.back, K.FLOOR.clean], fear = [0xb9d2ff, 0x86a9dc, K.MOOD.cold.back, K.FLOOR.cold], tones = calm.map((c, i) => [new THREE.Color(c), new THREE.Color(fear[i])]);
  w.add(floor, sheet.mesh); const near = []; for (const k of ["near-name", "near-goods", "near-total", "near-account"]) near.push(w.add(K.patch(await K.picture(`assets/${k}.png`), marks[k].area)));
  const good = 0x1c7a56, [, , nx] = onSheet(M.name), row = (k, i = 0.5) => { const [, a, , b] = onSheet(M[k]); return lerp(a + 0.019, b - 0.019, i); }, goods = say("s1", "goods");
  // Three things are right, and each gets its tick: beside the name, beside each line of goods, beside the total.
  const ticks = [[nx + 0.075, row("name"), 0.085, say("s1", "name") + 0.05], [0.955, row("goods", 0), 0.066, goods], [0.955, row("goods", 0.5), 0.066, goods + 0.2], [0.955, row("goods", 1), 0.066, goods + 0.4], [0.955, row("total"), 0.075, say("s1", "total") + 0.05]].map(([x, z, s, at]) => ({ at, m: w.add(K.check(x, z, s, good)) }));
  const wh = w.add(wheels()), bad = w.add(K.pen([[wh.first - 0.006, wh.cz + 0.034], [(wh.first + wh.last) / 2, wh.cz + 0.0375], [wh.last + 0.008, wh.cz + 0.0325]], C.red, 0.0105));
  const slot = w.add(K.mesh(new THREE.ShapeGeometry(K.rounded(0.3, 0.05, 0.022), 12), new THREE.MeshBasicMaterial({ color: 0x050202 }), wh.cx, 0.0085, wh.cz)); slot.rotation.x = -Math.PI / 2; slot.castShadow = false;
  const lip = w.add(K.mesh(new THREE.ShapeGeometry(K.rounded(0.33, 0.078, 0.034), 12), std(C.red, 0.45), wh.cx, 0.0078, wh.cz)); lip.rotation.x = -Math.PI / 2; lip.castShadow = false;
  w.rush = (t) => (t > say("s1", "pay") && t < say("s1", "thief") + 1.5 ? 70 : 0);   // rolling coins turn faster than the camera moves
  const coins = Array.from({ length: 9 }, () => w.add(K.coin(0.105, 0.021))), pay = say("s1", "pay"), acct = say("s1", "bank"), changed = say("s1", "changed");
  // prepare runs once a frame, so a frame at the cut never mixes the two pictures.
  let open = true; w.prepare = async (t) => { open = t < CUT - 1e-6; };
  w.update = (t) => {
    const d = open ? 1 : seg(t, CUT - 0.35, CUT + 1.2, E.soft), fall = 1 - d, flat = open || t > CUT + 1.22, chill = open ? 1 : seg(t, acct - 0.3, changed + 0.3, E.sine);
    [w.key.color, w.dome.color, w.scene.background, floor.material.color].forEach((c, i) => c.lerpColors(tones[i][0], tones[i][1], chill)); w.key.intensity = lerp(3.3, 2.75, chill);
    sheet.lay(flat ? null : (u, v) => { const wave = Math.sin(u * 3.2 + v * 4.2 - t * 7) * 0.16 * fall, lift = 1.5 * fall ** 1.5 + wave + 0.5 * fall * (v - 0.2) ** 2; return [(u - 0.5) * K.PW + 0.25 * fall * fall, 0.004 + Math.max(0, lift * 0.62), (v - 0.5) * K.PH - 0.5 * fall ** 1.6]; });
    for (const n of near) n.visible = flat; wh.visible = flat;
    for (const r of ticks) r.m.set(open ? 0 : seg(t, r.at, r.at + 0.3, E.sine)); if (open) wh.set(t, -0.35, 0.7); else wh.set(t, acct, changed + 0.05); bad.set(open ? seg(t, 0.52, 0.8, E.sine) : seg(t, changed + 0.05, changed + 0.45, E.sine) * (t < pay - 0.1 ? 1 : 0));
    const gap = seg(t, pay - 0.28, pay - 0.05, E.out) * (1 - seg(t, pay + 2.02, pay + 2.2, E.in)); slot.visible = lip.visible = gap > 0.01; slot.scale.set(gap, 0.4 + 0.6 * gap, 1); lip.scale.set(gap, gap, 1);
    wh.visible = wh.visible && gap < 0.5; coins.forEach((c, i) => {
      const land = pay + 0.32 + i * 0.185, s = t - land, r = 0.105, speed = 2.3; c.visible = t > pay - 0.3 && s < 0.34;
      if (s < 0) { const x = wh.cx - s * speed; c.position.set(x, r + 0.0085, wh.cz + 0.02 * Math.sin(i * 9) * clamp(-s * 2)); c.rotation.set(Math.PI / 2, x / r, 0, "ZXY"); c.rotation.set(Math.PI / 2, 0, 0); c.rotateY(x / r); }
      else { const y = r + 0.0085 - 3.6 * s * s - 0.35 * s; c.position.set(wh.cx - Math.min(s, 0.05) * speed * 0.4, y, wh.cz); c.rotation.set(Math.PI / 2, 0, 0); c.rotateY((wh.cx - s * 0.6) / r); }
    });
    if (open) { w.middle.set(-0.4, 0, -0.1); w.reach = 0.8; } else if (t < pay - 0.15) { w.middle.set(lerp(0, -0.35, seg(t, acct - 1, acct)), 0, lerp(-0.6, -0.1, seg(t, acct - 1, acct))); w.reach = lerp(2.4, 0.8, seg(t, acct - 0.8, acct - 0.79)); } else { w.middle.set(0, 0, -0.1); w.reach = 1.9; }
  };
  w.wh = wh; return w;
}

/** The first second: the account number turns, very close, in a cold light. */
const O = (c) => ({ from: 0, world: "invoice", build: () => invoiceWorld(c), look: () => path([[-0.2, V(-0.33, 0.19, 0.105), V(-0.418, 0, -0.118), { fov: 34, lens: 0.0075 }], [CUT + 0.2, V(-0.462, 0.168, 0.09), V(-0.43, 0, -0.118), { fov: 33.5, lens: 0.0065, ease: E.sine }]]) });

const A = (c) => { const { say } = c, only = say("s1", "only"); return { from: CUT, world: "invoice", build: () => invoiceWorld(c),
  look: () => path([[CUT, V(0.78, 1.5, 1.0), V(-0.22, 0.42, -0.95), { fov: 40, lens: 0.022 }], [say("s1", "name") - 0.25, V(-0.14, 0.72, -0.36), V(-0.36, 0, -1.25), { fov: 34, lens: 0.016, ease: E.inout }], [say("s1", "right") + 0.15, V(-0.06, 0.66, -0.4), V(-0.35, 0, -1.26), { fov: 33 }],
    [goodsAt(c), V(0.14, 1.36, 0.46), V(0.07, 0, -0.64), { fov: 38, ease: E.inout }], [say("s1", "right", 2) + 0.1, V(0.24, 1.3, 0.38), V(0.1, 0, -0.64), { fov: 37.5 }],
    [say("s1", "total") + 0.02, V(0.94, 0.44, 0.06), V(0.72, 0, -0.5), { fov: 35, lens: 0.013, ease: E.inout }], [only - 0.12, V(0.9, 0.4, 0.03), V(0.72, 0, -0.5), { fov: 34 }],
    [only + 0.34, V(0.16, 1.62, 0.92), V(0.02, 0, -0.42), { fov: 34, lens: 0.014, ease: E.inout }], [say("s1", "bank") + 0.12, V(-0.3, 0.19, 0.16), V(-0.43, 0, -0.116), { fov: 32, lens: 0.0065, ease: E.inout }], [say("s1", "you", 2) + 0.2, V(-0.36, 0.165, 0.115), V(-0.43, 0, -0.118), { fov: 30.5, lens: 0.006, ease: E.line }]]) }; };

function goodsAt({ say }) { return say("s1", "goods") - 0.02; }

const B = (c) => { const { say, stop } = c, p = say("s1", "you", 2); return { from: p - 0.12, world: "invoice", build: () => invoiceWorld(c),
  look: () => path([[p - 0.12, V(-0.05, 0.3, 0.72), V(-0.12, 0.05, -0.12), { fov: 34, lens: 0.013, focus: V(-0.34, 0.05, -0.12) }], [stop.s1, V(-0.42, 0.42, 0.5), V(-0.33, 0.0, -0.13), { fov: 30, lens: 0.011, ease: E.sine, focus: V(-0.34, 0.02, -0.12) }]]),
  dim: (t) => 1 - 0.45 * seg(t, say("s1", "thief"), stop.s1, E.sine), red: (t) => 0.92 * seg(t, say("s1", "thief") - 0.25, stop.s1 - 0.05, E.sine) }; };

const D3 = (c) => { const { say, start, stop } = c, on = say("s1b", "$3"), bill = say("s1b", "billion"); return { from: stop.s1, world: "billion",
  build: async () => {
    const w = new World({ ...K.MOOD.cold, key: [-0.7, 0.52, 0.55], keyPower: 3.5, skyPower: 1.0, reach: 7, fog: [10, 30] }); w.add(K.desk(70, K.FLOOR.cold, 1.1, 0.5), K.skyline(-9.5)); const r = rng(4);
    const white = std(0xf6f4ee, 0.5), year = w.add(K.letters("2025", 1.5, white, { depth: 0.42 })); year.position.set(-5.6, 0, 0.2);
    const a = w.add(K.letters("US$3", 1.5, std(C.red, 0.42), { depth: 0.42 })), b = w.add(K.letters("billion", 1.5, white, { depth: 0.42 })); const left = -2.3, gap = 0.42, mid = left + (a.width + gap + b.width) / 2; a.position.set(left + a.width / 2, 0, 0); b.position.set(left + a.width + gap + b.width / 2, 0, 0); w.mid = mid;
    const [g, m] = K.coinParts(0.17, 0.034), n = 420, pile = w.add(new THREE.InstancedMesh(g, m, n)), o = new THREE.Object3D(); pile.castShadow = pile.receiveShadow = true; pile.frustumCulled = false;
    const spots = Array.from({ length: n }, (_, i) => { const x = -7.4 + 16.4 * r(), z = (r() < 0.6 ? 0.55 + r() ** 1.6 * 2.6 : -0.6 - r() ** 1.4 * 2.4); return { x, z, y: 0.018 + (r() < 0.25 ? 0.034 : 0), tilt: r() < 0.16 ? 0.12 : 0.015, a: r() * 6.3, d: on - 0.1 + r() * 1.6 }; });
    w.update = (t) => {
      for (const [g2, at] of [[a, on - 0.26], [b, bill - 0.12]]) g2.glyphs.forEach((l, i) => { const s = t - at - i * 0.055, y = s < 0 ? 2.1 : Math.max(0, 2.1 * (1 - (s / 0.26) ** 2)), k = s - 0.26, hop = k > 0 ? 0.09 * Math.exp(-k * 9) * Math.abs(Math.sin(k * 17)) : 0; l.visible = s > 0; l.position.y = y + hop; l.rotation.z = k > 0 ? 0.05 * Math.exp(-k * 8) * Math.sin(k * 24 + i) : 0.05 * Math.sin(i * 7); });
      spots.forEach((p, i) => { const early = p.x < -2.6, s = t - (early ? -9 : p.d), y = s < 0 ? 9 : Math.max(p.y, 3.4 - 5.5 * s * s), air = clamp((y - p.y) / 2); o.position.set(p.x, y, p.z); o.rotation.set(p.tilt + air * 5 * Math.sin(i), p.a, p.tilt * Math.cos(i) + air * 4); o.updateMatrix(); pile.setMatrixAt(i, o.matrix); }); pile.instanceMatrix.needsUpdate = true;
      const x = seg(t, on - 0.7, on + 0.35); w.middle.set(lerp(-5.2, mid, x), 0.5, 0.3); w.reach = 5.6;
    }; return w; },
  look: (w) => path([[stop.s1, V(-7.3, 0.5, 5.0), V(-5.75, 0.86, 0.2), { fov: 36, lens: 0.075 }], [on - 0.75, V(-5.0, 0.55, 5.2), V(-5.45, 0.84, 0.2), { fov: 36, ease: E.line }], [on + 0.42, V(w.mid - 1.3, 0.5, 11.0), V(w.mid - 0.05, 1.0, 0), { fov: 36, ease: E.inout }], [say("s1b", "hong") - 0.2, V(w.mid + 0.6, 1.15, 11.9), V(w.mid, 0.8, 0), { fov: 36, lens: 0.06, ease: E.sine }]]),
  type: (t, put) => { const k = seg(t, bill + 0.5, bill + 0.9, E.out); put({ lines: ["Reported lost to business email compromise in 2025", [["FBI Internet Crime Report 2025: US$3,046,598,558", { size: 30, weight: 500, color: "#cfe0d7" }]]], x: 128, y: 70 + (1 - k) * 14, size: 42, weight: 700, alpha: k, plate: true }); } }; };

const places = [["Hong Kong", 1858, 114.2, 22.3], ["Mexico", 1782, -101, 22.5], ["Indonesia", 1685, 110, -7], ["Vietnam", 1583, 106.5, 15.5], ["Philippines", 1538, 122, 12.5]];
const D4 = (c) => { const { say, stop } = c, hk = say("s1b", "hong"); return { from: hk - 0.2, world: "map", build: async () => {
    const w = new World({ ...K.MOOD.cold, fog: null, key: [-0.6, 0.62, 0.35], keyPower: 3.2, skyPower: 1.15, reach: 8 }); w.add(K.desk(60, 0x0b2540), await K.land(std(0x47697f, 0.7)));
    w.cols = places.map(([name, n, lon, lat], i) => { const [x, z] = K.mapAt(lon, lat), h = (n / 1858) * 1.05, m = w.add(K.rbox(0.17, h, 0.17, 0.012, std(i ? 0xf4f2ea : C.red, 0.45), x, 0, z)); return { name, n, h, m, x, z, i }; });
    w.update = (t) => { for (const q of w.cols) { const k = seg(t, hk - 0.15 + (q.i ? 0.1 + q.i * 0.07 : 0.0), hk + 0.55 + q.i * 0.07, E.out); q.k = k; q.m.scale.y = Math.max(0.001, k); q.m.position.y = 0.05 + (q.h * k) / 2; } w.middle.set(lerp(0.5, -2, seg(t, hk + 0.4, hk + 2)), 0, -0.6); w.reach = lerp(8, 4, seg(t, hk + 1.6, hk + 1.61)); }; return w; },
  look: () => path([[hk - 0.2, V(1.9, 9.0, 7.4), V(1.6, 0, -0.9), { fov: 36, lens: 0.05 }], [say("s1b", "was") + 0.1, V(1.6, 8.5, 7.0), V(1.5, 0, -0.95), { fov: 36, ease: E.line }], [say("s1b", "destination") + 0.3, V(-0.55, 2.5, 2.3), V(-2.15, 0.72, -1.12), { fov: 34, lens: 0.035, ease: E.inout }], [stop.s1b, V(-1.05, 2.1, 2.0), V(-2.22, 0.78, -1.16), { fov: 33, ease: E.line }]]), top: 1,
  type: (t, put, w, v) => { const k = seg(t, hk + 0.1, hk + 0.45, E.out); put({ lines: ["Where the fraudulent wires went", [["Wires reported to the FBI. Internet Crime Report 2025", { size: 30, weight: 500, color: "#d3e2f2" }]]], x: 150, y: 84, size: 42, weight: 700, alpha: k });
    for (const q of w.cols) { const [x, y, ok] = w.spot(V(q.x, 0.05 + q.h * q.k + 0.05, q.z), v), far = v.pos.y > 4.4; if (ok && x > 60 && x < 1860 && y > 190) { const near = !far && q.i, side = Math.max(...[-0.085, 0.085].flatMap((z) => [0, 0.25].map((d) => w.spot(V(q.x + 0.085, 0.05 + q.h * q.k - d, q.z + z), v)[0]))), n = Math.round(q.n * q.k).toLocaleString("en"); put({ lines: [[[q.name, { size: q.i ? 32 : 44 }]], [[q.i ? n : `${n} wires`, { size: q.i ? 36 : 60, weight: 800 }]]], x: near ? side + 18 : x, y: near ? y + 84 : y - 4, foot: true, align: near ? "left" : "center", gap: 1.05, alpha: k * (far && q.i && q.i !== 1 && q.i !== 2 ? 0 : 1) }); } } } }; };

export const shots = { opening: O, invoice: A, thief: B, billion: D3, map: D4 };
