// Words on the glass: captions and titles, drawn on one flat picture that is laid over the film.
import { W, H } from "./core.js";
export const sheet = Object.assign(document.createElement("canvas"), { width: W, height: H });
const g = sheet.getContext("2d"); let last = "";
const font = (r) => `${r.weight ?? 600} ${r.size}px Archivo, 'Microsoft JhengHei'`;
/** items: { lines: [[ [text, style], ... ], ...] or strings, x, y, size, weight, color, alpha, blur, align, foot, gap, plate }.  A plate is a small dark card behind the words.  y is the top of the block, or its foot when foot is set. */
export function write(items, top) {
  const key = JSON.stringify([items, top]); if (key === last) return false; last = key; g.clearRect(0, 0, W, H);
  for (const [on, a, b, y, h] of [[top, 0.8, 0, 0, 280]]) if (on > 0) { const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, `rgba(5,17,13,${a * on})`); f.addColorStop(0.5, `rgba(5,17,13,${((a + b) / 2) * 0.9 * on})`); f.addColorStop(1, `rgba(5,17,13,${b * on})`); g.fillStyle = f; g.fillRect(0, y, W, h); }
  for (const it of items) {
    if (it.alpha <= 0.002) continue; const base = { size: 40, weight: 600, color: "#fff", ...it }, lines = it.lines.map((l) => (typeof l === "string" ? [[l, {}]] : l).map(([t, s]) => [t, { ...base, ...s, alpha: s.alpha ?? 1 }])), heights = lines.map((l) => Math.max(...l.map(([, s]) => s.size)) * (it.gap ?? 1.24)), total = heights.reduce((a, b) => a + b, 0);
    g.save(); g.globalAlpha = it.alpha ?? 1; if (it.blur > 0.3) g.filter = `blur(${it.blur.toFixed(1)}px)`; g.textBaseline = "alphabetic"; g.fontStretch = "semi-condensed"; g.letterSpacing = "-0.3px"; let y = it.foot ? it.y - total : it.y;
    if (it.plate) { const long = Math.max(...lines.map((l) => l.reduce((a, [t, s]) => { g.font = font(s); return a + g.measureText(t).width; }, 0))), x0 = it.align === "center" ? it.x - long / 2 : it.align === "right" ? it.x - long : it.x; g.fillStyle = "rgba(7,22,17,.88)"; g.beginPath(); g.roundRect(x0 - 28, y - 12, long + 56, total + 22, 14); g.fill(); }
    lines.forEach((l, i) => { const wide = l.reduce((a, [t, s]) => { g.font = font(s); return a + g.measureText(t).width; }, 0); let x = it.align === "center" ? it.x - wide / 2 : it.align === "right" ? it.x - wide : it.x; const line = y + heights[i] * 0.8;
      for (const [t, s] of l) { g.font = font(s); const w = g.measureText(t).width; g.globalAlpha = (it.alpha ?? 1) * s.alpha; if (!it.plain && !it.plate) { g.shadowColor = "rgba(0,0,0,.62)"; g.shadowBlur = 16; g.shadowOffsetY = 2; } g.fillStyle = s.color; g.fillText(t, x, line); if (!it.plain && !it.plate) { g.shadowBlur = 3; g.shadowOffsetY = 1; g.fillText(t, x, line); } g.shadowColor = "transparent"; if (s.strike) { g.fillStyle = s.strike; g.fillRect(x - 6, line - s.size * 0.36, (w + 12) * (s.cut ?? 1), s.size * 0.09); } x += w; } y += heights[i]; }); g.restore();
  }
  return true;
}
