// The film: which shot plays when, what the captions say, and seek(t), which draws the picture for second t.
import * as THREE from "three";
import { W, H, FPS, clamp, expose, seg, E, renderer, setText, tally } from "./core.js";
import { sheet, write } from "./words.js";
import { loadFonts } from "./kit.js";
import { shots as one } from "./shots-1.js";
const more = await Promise.all(["./shots-2.js", "./shots-3.js", "./shots-4.js"].map((f) => import(f).then((m) => m.shots, (e) => { if (!/fetch/.test(e.message)) throw e; return {}; })));

export const SCENES = [["s1", 1.0, 0.45], ["s1b", 0.4, 1.0], ["s2", 0.5, 0.45], ["s3", 0.35, 0.7], ["s4", 0.4, 0.9], ["s5", 0.5, 0.8], ["s6", 0.5, 0.9], ["s7", 0.4, 1.0], ["s8", 0.4, 6.2]];
const words = await fetch("assets/words.json").then((r) => r.json()), script = await fetch("assets/captions.json").then((r) => r.json(), () => []);
await loadFonts(); await Promise.all(["800 88px Archivo", "600 40px Archivo", "500 30px Archivo", "450 30px Archivo", "700 30px Archivo"].map((f) => document.fonts.load(f)));
let at = 0; const start = {}, stop = {};
for (const [s, lead, tail] of SCENES) { start[s] = at + lead; at += Math.round((lead + words[s].speech + tail) * FPS) / FPS; stop[s] = at; }
export const total = at;
/** The moment a word starts, in film seconds: say("s1", "account"). The third value picks a later use of the word. */
const plain = (w) => w.toLowerCase().replace(/[^a-z0-9$]/g, "");
export function say(s, word, nth = 1) { const hit = words[s].words.filter((w) => plain(w[0]) === plain(word))[nth - 1]; if (!hit) throw new Error(`${s}: no "${word}"`); return start[s] + hit[1] + 0.12; }

const all = { ...one, ...Object.assign({}, ...more) };
const glass = new THREE.CanvasTexture(sheet); glass.colorSpace = THREE.NoColorSpace; glass.generateMipmaps = false; glass.minFilter = THREE.LinearFilter; glass.premultiplyAlpha = true; setText(glass);
const list = Object.entries(all).map(([name, make]) => ({ name, ...make({ say, start, stop, total }), make })).sort((a, b) => a.from - b.from);
// Each shot runs from its own start to the start of the next, plus an overlap when the next one dissolves in.
list.forEach((s, i) => { s.to = list[i + 1] ? list[i + 1].from + (list[i + 1].fade ?? 0) : total + 1; });
const worlds = new Map(), booked = (key) => list.filter((s) => s.world === key);
async function world(shot) { if (!worlds.has(shot.world)) worlds.set(shot.world, await shot.build()); return worlds.get(shot.world); }

window.frames_ = Math.round(total * FPS); window.plan = { total, start, stop, shots: list.map(({ name, from, to }) => ({ name, from, to })) };
window.seek = async (t, n = 24) => {
  const live = list.filter((s) => t >= s.from - 1e-6 && t < s.to - 1e-6), show = [], text = []; let dim = 1, red = 0, head = 0;
  for (const key of [...worlds.keys()]) if (!booked(key).some((s) => s.to > t - 0.1 && s.from < t + 3)) { worlds.get(key).dispose(); worlds.delete(key); }
  for (const [i, s] of live.entries()) {
    const w = await world(s); let weight = 1; if (live.length === 2) { const k = seg(t, live[1].from, live[1].from + (live[1].fade || 1e-6), E.sine); weight = i ? k : 1 - k; }
    if (weight < 0.001) continue; await w.prepare(t); show.push({ world: w, look: s.look(w), weight, s });
  }
  for (const { world: w, s, weight, look } of show) { w.update(t); s.type?.(t, (item) => text.push({ ...item, alpha: (item.alpha ?? 1) * weight }), w, look(t)); dim = Math.min(dim, s.dim?.(t) ?? 1); red = Math.max(red, s.red?.(t) ?? 0); head += weight * (s.top ?? 0); }
  dim *= seg(t, 0, 0.07, E.line) * (1 - seg(t, total - 0.7, total - 0.05, E.line));
  // The caption keeps its card from one line to the next; it only fades where the voice stops.
  const i = script.findIndex((c) => t >= c.a && t < c.b), line = script[i], joins = (a, b) => a && b && b.a - a.b < 0.12;
  if (line) text.push({ lines: [line.text], x: W / 2, y: H - 52, foot: true, align: "center", size: 40, weight: 600, plate: true, alpha: Math.min(joins(script[i - 1], line) ? 1 : seg(t, line.a, line.a + 0.1, E.line), joins(line, script[i + 1]) ? 1 : 1 - seg(t, line.b - 0.08, line.b, E.line)) });
  for (const x of text) x.alpha = (x.alpha ?? 1) * clamp(dim * 1.4); if (write(text, head)) glass.needsUpdate = true;
  expose(t, show, Math.round(t * FPS), { n, dim, red }); return show.map((x) => x.s.name).join("+");
};
const gl = renderer.getContext(), px = new Uint8Array(W * H * 4);
const read = () => { gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
/** Draws frames first to end and hands each one, bottom row first, to the render script. */
window.run = async (first, end, n) => { const t0 = performance.now(); for (let f = first; f < end; f++) { await seek(f / FPS, n); await fetch("/frame", { method: "POST", body: read() }); window.at = f; } return (performance.now() - t0) / (end - first) / 1000; };
window.still = async (t, n) => { const name = await seek(t, n); await fetch("/frame", { method: "POST", body: read() }); return name; };
window.poster = async (n) => { await (await import("./poster.js")).poster(glass, n); await fetch("/frame", { method: "POST", body: read() }); };
window.tally = tally; window.ready = true;
window.bench = async (t, n) => { const g = renderer.getContext(), px = new Uint8Array(4); await seek(t, n); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); const a = performance.now(); for (let i = 0; i < 3; i++) { await seek(t + i / 300, n); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); } return Math.round((performance.now() - a) / 3); };
