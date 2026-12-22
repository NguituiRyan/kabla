// Photographs the real app for the film: node video/film/capture.mjs [live] [hidden] [mobile]
// Needs the local server (npm start). "live" makes one real live run, so the server needs a key.
// Each set is a list of sharp stills with the second they were taken, and where the pointer clicked.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chrome, sleep } from "../cdp.mjs";

const OUT = path.join(import.meta.dirname, "assets", "app"), SITE = "http://127.0.0.1:4170/";
const want = process.argv.slice(2), only = (s) => !want.length || want.includes(s);
const { page, close } = await chrome(9343);
let set, dir, t0, busy, on;

function begin(name) { dir = path.join(OUT, name); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); set = { shots: [], clicks: [] }; t0 = performance.now(); on = true; busy = loop(); }
const now = () => +((performance.now() - t0) / 1000).toFixed(3);
async function shot() {
  const t = now(), r = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
  const last = set.shots.at(-1); if (last && last.data === r.data) return;
  const file = `${String(set.shots.length).padStart(4, "0")}.jpg`; writeFileSync(path.join(dir, file), Buffer.from(r.data, "base64")); set.shots.push({ t, file, data: r.data });
}
async function loop() { while (on) { await shot(); await sleep(20); } }
async function end(extra = {}) { on = false; await busy; await shot(); const file = path.join(dir, "set.json"); writeFileSync(file, JSON.stringify({ ...set, ...extra, shots: set.shots.map(({ t, file }) => ({ t, file })) }, null, 1)); console.log(path.basename(dir), set.shots.length, "stills,", now(), "s"); }
async function click(selector, index = 0, label = "") {
  const p = await page.eval(`(() => { const e = document.querySelectorAll(${JSON.stringify(selector)})[${index}], r = e.getBoundingClientRect(); return [r.x + Math.min(r.width * .6, 240), r.y + r.height * .55]; })()`);
  set.clicks.push({ t: now(), x: p[0], y: p[1], label }); await page.eval(`document.querySelectorAll(${JSON.stringify(selector)})[${index}].click()`);
}
const jump = (selector, gap) => page.eval(`scrollTo({ top: scrollY + document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().top - ${gap}, behavior: "instant" })`);
const start = async (query) => { await page.goto("about:blank"); await page.goto(SITE + query); await page.until("document.querySelectorAll('.sample').length === 4 && document.querySelector('.poster canvas, .poster img')"); await sleep(900); };
const box = (selector, index = 0) => page.eval(`(() => { const r = document.querySelectorAll(${JSON.stringify(selector)})[${index}]?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height]; })()`);

try {
  if (only("live")) {
    await page.size(1280, 800, 1.8); await start("?live");
    begin("home"); await sleep(500); await end();
    begin("live"); await sleep(600); await click(".sample", 0, "sample");
    await page.until("document.querySelector('.papers .tabs button')"); await sleep(2200); await click(".papers .tabs button", 0, "order"); await sleep(2400); await click(".papers .tabs button", 2, "emails"); await sleep(2400); await click(".papers .tabs button", 1, "invoice");
    await page.until("!/Reading and checking/.test(document.querySelector('.verdict')?.textContent ?? 'Reading and checking')"); await sleep(1500);
    await end({ finding: await box(".findings li"), verdict: await box(".verdict"), side: await page.eval("document.querySelector('.side').innerText.slice(0, 1500)") });
    begin("showme"); await sleep(400); await click(".findings .link", 0, "Show me"); await sleep(1800); await end({ button: await box(".findings .link"), mark: await box(".viewer mark, .viewer .mark, .viewer .hit") });
  }
  // The phone check, one still after every step, so nothing falls between two pictures.
  if (only("call")) {
    await page.size(1280, 800, 1.8); await start(""); await page.eval("document.querySelectorAll('.sample')[0].click()"); await page.until("document.querySelector('form.call')", 60000); await sleep(1500);
    await jump("form.call", 60); await sleep(300); on = false; begin("call"); on = false; await busy;
    const step = async (label, act) => { await act(); await sleep(250); await shot(); set.shots.at(-1).label = label; };
    await step("form", async () => {}); await step("digits", async () => { await click("#digits", 0, "digits"); await page.eval("document.querySelector('#digits').focus()"); });
    for (const n of "8836") await step(n, () => page.send("Input.insertText", { text: n }));
    await step("name", async () => { await click("#by", 0, "name"); await page.type("#by", "Buyer", 20); });
    await step("save", () => click("form.call button.main", 0, "save")); await step("top", () => page.eval("scrollTo({ top: 0, behavior: 'instant' })"));
    writeFileSync(path.join(dir, "set.json"), JSON.stringify({ ...set, shots: set.shots.map(({ file, label }) => ({ file, label })), finding: await box(".findings li", 2), after: await page.eval("document.querySelector('.side').innerText.slice(0, 700)") }, null, 1)); console.log("call", set.shots.length, "stills");
  }
  if (only("hidden")) {
    await page.size(1280, 800, 1.8); await start("");
    begin("hidden"); await sleep(300); await click(".sample", 1, "sample"); await page.until("document.querySelectorAll('.findings .link').length > 2", 60000); await sleep(1500);
    await click(".findings .link", 2, "Show me"); await sleep(1500); await end({ finding: await box(".findings li", 1), side: await page.eval("document.querySelector('.side').innerText.slice(0, 1200)") });
  }
  if (only("mobile")) {
    await page.size(390, 844, 2.6, true); await start("");
    await page.eval("document.querySelectorAll('.sample')[0].click()"); await page.until("!/Reading and checking/.test(document.querySelector('.verdict')?.textContent ?? 'Reading and checking')", 60000); await sleep(1500);
    await page.eval("scrollTo({ top: 0, behavior: 'instant' })"); await sleep(300); mkdirSync(path.join(OUT, "mobile"), { recursive: true }); await page.still(path.join(OUT, "mobile", "en.png"));
    await page.eval("[...document.querySelectorAll('.langs button')].at(-1).click()"); await sleep(900); await page.eval("scrollTo({ top: 0, behavior: 'instant' })"); await sleep(300); await page.still(path.join(OUT, "mobile", "zh.png")); console.log("mobile 2 stills");
  }
} finally { await close(); }
