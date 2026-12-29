// Draws the film: node video/film/render.mjs still 3.5 7.2      pictures of single moments, in video/work/film
//                 node video/film/render.mjs part 0 20 [samples]  seconds 0 to 20 as video/work/film/part-0000.mp4
//                 node video/film/render.mjs plan                 when each shot plays
//                 node video/film/render.mjs bench 3.4 40 [...]   seconds a frame takes at these moments, after the scene has loaded
// SOFT=1 draws without a graphics chip, for a GitHub runner (SOFT=mesa uses Mesa's renderer, SOFT=lava Mesa's Vulkan one). WIDE=960 makes the stills smaller.
// Q=0.667 draws each quick render smaller, SH=0.5 halves the shadow maps (see core.js). AS=name puts a name before the stills.
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { chrome } from "../cdp.mjs";

const HERE = import.meta.dirname, ROOT = path.join(HERE, "../.."), OUT = path.join(HERE, "../work/film"), [mode, ...args] = process.argv.slice(2), PORT = 4180 + (process.pid % 300);
mkdirSync(OUT, { recursive: true });
const kinds = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".ttf": "font/ttf" };
let take = () => {};
const server = http.createServer((q, r) => { if (q.method === "POST") { const all = []; q.on("data", (d) => all.push(d)).on("end", async () => { await take(all); r.writeHead(204).end(); }); return; } const url = decodeURIComponent(q.url.split("?")[0]), base = url.startsWith("/dist/") ? ROOT : HERE, file = path.join(base, url); if (!file.startsWith(ROOT) || !existsSync(file)) { r.writeHead(404).end(); return; } r.writeHead(200, { "content-type": kinds[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }); createReadStream(file).pipe(r); }).listen(PORT, "127.0.0.1");
const SOFT = process.env.SOFT, soft = { mesa: ["--use-gl=angle", "--use-angle=gl-egl", "--enable-gpu"], lava: ["--use-gl=angle", "--use-angle=vulkan", "--enable-features=Vulkan", "--disable-vulkan-surface", "--enable-gpu"] };
const gl = SOFT ? [...(soft[SOFT] ?? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]), "--ignore-gpu-blocklist", "--no-sandbox"] : ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"];
const { page, close } = await chrome(9400 + (process.pid % 300), [...gl, "--force-color-profile=srgb", "--disable-gpu-vsync", "--disable-frame-rate-limit"]);
try {
  await page.size(1920, 1080, 1); await page.send("Runtime.enable");
  page.socket.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.method === "Runtime.exceptionThrown") console.error("page:", m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) console.error("page:", m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 600)); });
  await page.goto(`http://127.0.0.1:${PORT}/film.html?q=${process.env.Q || 1}&sh=${process.env.SH || 1}`); await page.until("window.ready", SOFT ? 400000 : 40000);
  if (mode === "plan") { const p = await page.eval("plan"); writeFileSync(path.join(OUT, "plan.json"), JSON.stringify(p, null, 1)); console.log(p.total.toFixed(2), "s"); for (const s of p.shots) console.log(s.name.padEnd(12), s.from.toFixed(2), s.to.toFixed(2)); }
  const RAW = ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", "1920x1080", "-framerate", "30", "-i", "-"];
  if (mode === "still") for (const a of args) {
    const t0 = performance.now(), file = path.join(OUT, `${process.env.AS || "still"}-${Number(a).toFixed(2).padStart(6, "0")}.jpg`); let data; take = (d) => { data = d; };
    const name = await page.eval(`still(${a}, ${Number(process.env.SAMPLES || 16)})`); spawnSync("ffmpeg", ["-v", "error", "-y", ...RAW, "-vf", `vflip,scale=${process.env.WIDE || 1920}:-2:flags=lanczos`, "-frames:v", "1", "-q:v", "2", file], { input: Buffer.concat(data) }); console.log(a, name, Math.round(performance.now() - t0), "ms");
  }
  if (mode === "bench") {
    const n = Number(process.env.SAMPLES || 16), all = []; console.log(await page.eval(`(() => { const g = document.getElementById("gl").getContext("webgl2"), x = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(x.UNMASKED_RENDERER_WEBGL); })()`));
    for (const a of args) { const f = Math.round(a * 30); await page.eval(`still(${a}, ${n})`); const s = await page.eval(`run(${f}, ${f + Number(process.env.FRAMES || 4)}, ${n})`); all.push(s); console.log(a, s.toFixed(2), "s a frame"); }
    console.log("mean", (all.reduce((x, y) => x + y, 0) / all.length).toFixed(2));
  }
  if (mode === "poster") { let data; take = (d) => { data = d; }; await page.eval(`poster(${Number(process.env.SAMPLES || 48)})`); spawnSync("ffmpeg", ["-v", "error", "-y", ...RAW, "-vf", "vflip,scale=1280:720:flags=lanczos", "-frames:v", "1", path.join(HERE, "../out/kabla-thumbnail.png")], { input: Buffer.concat(data) }); console.log("poster"); }
  if (mode === "part") {
    const [a, b] = args.map(Number), n = Number(args[2] || 20), first = Math.round(a * 30), end = Math.min(Math.round(b * 30), await page.eval("frames_")), file = path.join(OUT, `part-${String(first).padStart(5, "0")}.mp4`);
    const ff = spawn("ffmpeg", ["-v", "error", "-y", ...RAW, "-vf", "vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "15", "-threads", "3", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", `${file}.tmp.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
    take = async (d) => { for (const x of d) if (!ff.stdin.write(x)) await new Promise((ok) => ff.stdin.once("drain", ok)); };
    for (let f = first; f < end; f += 60) { const s = await page.eval(`run(${f}, ${Math.min(end, f + 60)}, ${n})`); console.log(`${Math.min(end, f + 60) - first}/${end - first}`, s.toFixed(2), "s a frame"); }
    ff.stdin.end(); await new Promise((ok) => ff.once("close", ok)); renameSync(`${file}.tmp.mp4`, file); console.log("done", path.basename(file), (await page.eval("tally.renders / tally.frames")).toFixed(1), "renders a frame");
  }
} finally { await close(); server.close(); server.closeAllConnections(); }
