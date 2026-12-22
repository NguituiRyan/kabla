// Records the scenes: node video/record.mjs [scene ...]
// Needs the local server (npm start) with a key, because scene s2 is a real live run.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chrome, sleep } from "./cdp.mjs";

const HERE = import.meta.dirname, WORK = path.join(HERE, "work"), SITE = "http://127.0.0.1:4170/";
const speech = (s) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(WORK, `${s}.wav`)], { encoding: "utf8" }).stdout);
/** When each caption-worthy sentence starts, from cues.json (seconds into the speech). */
const cues = existsSync(path.join(HERE, "cues.json")) ? JSON.parse(readFileSync(path.join(HERE, "cues.json"), "utf8")) : {};
const LEAD = 0.35, TAIL = 0.6, want = process.argv.slice(2), only = (s) => !want.length || want.includes(s);
const { page, close } = await chrome();
const notes = {};
/** Runs the steps on the clock of the speech: [second, action], then waits for the end of the scene. */
async function scene(name, steps) {
  await page.record(path.join(WORK, "frames", name), 1920, 960);
  const t0 = Date.now(), at = (s) => sleep(Math.max(0, t0 + (s + LEAD) * 1000 - Date.now()));
  for (const [when, act] of steps) { await at(when); await act(); }
  await at(speech(name) + TAIL);
  notes[name] = { frames: await page.stop(), seconds: +((Date.now() - t0) / 1000).toFixed(1) };
  console.log(name, JSON.stringify(notes[name]));
}
async function card(name, id, at = "") {
  await page.goto("about:blank"); await page.goto(`${pathToFileURL(path.join(HERE, "cards.html")).href}?wait=1&len=${speech(name)}&at=${at}#${id}`);
  await page.until("document.title === 'ready' && [...document.images].every((i) => i.complete)"); await sleep(400);
  await scene(name, [[-LEAD + 0.05, () => page.eval("go()")]]);
}
const start = async (query) => { await page.goto("about:blank"); await page.goto(SITE + query); await page.until("document.querySelectorAll('.sample').length === 4 && document.querySelector('.poster canvas, .poster img')"); await sleep(900); };
const slide = (y, ms = 900) => page.eval(`new Promise((ok) => { const a = scrollY, b = ${y}, t = performance.now(); const f = (n) => { const k = Math.min(1, (n - t) / ${ms}), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; scrollTo(0, a + (b - a) * e); k < 1 ? requestAnimationFrame(f) : ok(1); }; requestAnimationFrame(f); })`);
const top = (selector, gap = 24) => page.eval(`scrollY + document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().top - ${gap}`);

try {
  await page.size(1280, 640, 1.5);
  if (only("s1")) await card("s1", "swap", cues.s1);
  if (only("s1b")) await card("s1b", "fact");
  if (only("s2") || only("s3") || only("s4")) {
    await start("?live");
    await scene("s2", [
      [1.3, async () => slide(await top(".samples", 90))],
      [3.2, () => page.press(".sample", 0)],
      // While the run goes on, look at the papers it is reading.
      [5.3, () => page.press(".papers .tabs button", 0)],
      [7.6, () => page.press(".papers .tabs button", 2)],
      [12.2, () => page.press(".papers .tabs button", 1)],
      [13.2, async () => { await page.until("document.querySelector('.log') || /failed/i.test(document.querySelector('.verdict')?.textContent ?? '')"); }],
    ]);
    notes.live = await page.eval("document.querySelector('.side').innerText.slice(0, 900)");
    await scene("s3", [[cues.s3 ?? 9, () => page.press(".findings .link", 0)]]);
    await scene("s4", [
      [0.6, async () => slide(await top("form.call"))],
      [cues.s4 ?? 8, async () => { await page.press("#digits"); await page.type("#digits", "8836", 230); await page.press("#by"); await page.type("#by", "Buyer", 90); await page.press("form.call button.main"); await slide(0, 700); }],
    ]);
    notes.after = await page.eval("document.querySelector('.side').innerText.slice(0, 700)");
  }
  if (only("s5")) {
    await start(""); await page.eval(`scrollTo(0, ${await top(".samples", 90)})`); await sleep(300);
    await scene("s5", [[0, () => page.press(".sample", 1)], [cues.s5 ?? 6, async () => { await page.until("document.querySelectorAll('.findings .link').length > 2"); await page.press(".findings .link", 2); }]]);
  }
  if (only("s6")) await card("s6", "how");
  if (only("s7")) await card("s7", "results");
  if (only("s8")) await card("s8", "end");
} finally { writeFileSync(path.join(WORK, "notes.json"), JSON.stringify(notes, null, 1)); await close(); }
