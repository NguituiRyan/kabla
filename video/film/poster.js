// The thumbnail: a scene of its own, drawn like a film frame. node video/film/render.mjs poster
import { V, World, expose } from "./core.js";
import * as K from "./kit.js";
import { write } from "./words.js";
const { std, C } = K;

export async function poster(glass, n = 48) {
  const w = new World({ key: [-0.58, 0.66, 0.5], soft: 0.08, keyPower: 3.9, skyPower: 1.05, reach: 6.5, back: 0x0a2019 }), wall = K.desk(40, 0x124a3d); wall.rotation.x = 0; wall.position.z = -0.02; w.add(wall);
  const words = [["Check", 0, 1.38, std(0xf6f4ee, 0.45)], ["before", 1, 1.38, std(C.red, 0.42)], ["you pay", 2, 1.38, std(0xf6f4ee, 0.45)]];
  for (const [text, row, size, m] of words) { const g = w.add(K.letters(text, size, m, { depth: 0.4, align: "left" })); g.position.set(-5.35, 1.35 - row * 1.72, 0.2); }
  const k = 1.92, page = K.card(K.PW * k, K.PH * k, await K.picture("assets/invoice.png"), { rough: 0.7 }), hold = K.group(page); hold.position.set(3.15, -0.12, 0.34); hold.rotation.set(-0.04, -0.16, -0.075); w.add(hold);
  const seal = K.rbox(2.2, 2.2, 0.36, 0.13, std(0xa82313, 0.45), 0.75, -0.35, 0.2), face = K.card(2.14, 2.14, K.sealMap("#c4301c", false), { rough: 0.45, transparent: true }); face.position.z = 0.186; seal.add(face); seal.rotation.z = 0.1; hold.add(seal);
  w.middle.set(0, 0, 0); await w.prepare(0); w.update?.(0);
  write([], 0, 0); glass.needsUpdate = true;
  const pos = V(0.35, -0.25, 10.4), at = V(0.02, 0.02, 0); expose(0, [{ world: w, look: () => ({ pos: pos.clone(), at: at.clone(), focus: V(0, 0, 0.4), roll: 0, fov: 37, lens: 0.02 }), weight: 1 }], 0, { n, dim: 1, red: 0 });
}
