// A small Chrome DevTools client: opens headless Chrome, drives a page, takes stills and records scenes as JPEG frames.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME || path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function chrome(port = 9341, extra = []) {
  const profile = mkdtempSync(path.join(os.tmpdir(), "kabla-chrome-"));
  const child = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--mute-audio", ...extra, "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 400; i++) { try { await fetch(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(200); } }
  const page = await Page.open(port);
  return { page, async close() { page.send("Browser.close").catch(() => {}); await new Promise((r) => { child.once("exit", r); setTimeout(r, 4000); }); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} } };
}

class Page {
  constructor(socket) {
    this.socket = socket; this.id = 1; this.waiting = new Map(); this.frames = null;
    socket.addEventListener("message", (e) => this.receive(JSON.parse(e.data)));
  }
  static async open(port) {
    const made = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
    const socket = new WebSocket(made.webSocketDebuggerUrl);
    await new Promise((ok, no) => { socket.addEventListener("open", ok, { once: true }); socket.addEventListener("error", no, { once: true }); });
    const p = new Page(socket); await p.send("Page.enable"); return p;
  }
  receive(m) {
    if (m.id && this.waiting.has(m.id)) { const [ok, no] = this.waiting.get(m.id); this.waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); return; }
    if (m.method === "Page.screencastFrame" && this.frames) {
      const file = `${String(this.frames.length).padStart(5, "0")}.jpg`;
      writeFileSync(path.join(this.dir, file), Buffer.from(m.params.data, "base64"));
      this.frames.push({ file, t: m.params.metadata.timestamp });
      this.send("Page.screencastFrameAck", { sessionId: m.params.sessionId }).catch(() => {});
    }
  }
  send(method, params = {}) { const id = this.id++; this.socket.send(JSON.stringify({ id, method, params })); return new Promise((ok, no) => this.waiting.set(id, [ok, no])); }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  size(width, height, scale, mobile = false) { return this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile }); }
  async goto(url) { await this.send("Page.navigate", { url }); await this.until("document.readyState === 'complete'"); }
  async until(condition, ms = 45000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await this.eval(`!!(${condition})`).catch(() => false)) return; await sleep(120); } throw new Error(`Timed out: ${condition}`); }
  async still(file, clip) { const r = await this.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(file, Buffer.from(r.data, "base64")); }
  box(selector) { return this.eval(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`); }
  /** Moves a drawn pointer to an element, then clicks it, so a viewer can follow. */
  async press(selector, index = 0) {
    const at = await this.eval(`(() => {
      const e = document.querySelectorAll(${JSON.stringify(selector)})[${index}]; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect();
      let p = document.getElementById("pointer");
      if (!p) { p = document.createElement("div"); p.id = "pointer"; p.style.cssText = "position:fixed;left:50%;top:60%;width:26px;height:26px;z-index:99;pointer-events:none;transition:left .55s ease,top .55s ease,scale .12s;background:no-repeat url(\\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M4 2l15 11-7 1-3 7z' fill='%23fff' stroke='%23111' stroke-width='1.6'/%3E%3C/svg%3E\\")"; document.body.append(p); p.getBoundingClientRect(); }
      const x = r.x + Math.min(r.width * .6, 240), y = r.y + r.height * .6; p.style.left = x + "px"; p.style.top = y + "px"; return [x, y]; })()`);
    await sleep(750);
    await this.eval(`(() => { const p = document.getElementById("pointer"); p.style.scale = .8; setTimeout(() => p.style.scale = 1, 140); document.querySelectorAll(${JSON.stringify(selector)})[${index}].click(); })()`);
    return at;
  }
  async type(selector, text, gap = 110) { await this.eval(`document.querySelector(${JSON.stringify(selector)}).focus()`); for (const ch of text) { await this.send("Input.insertText", { text: ch }); await sleep(gap); } }
  async record(dir, width, height) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    this.dir = dir; this.frames = [];
    await this.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: width, maxHeight: height, everyNthFrame: 1 });
    await this.eval("document.body.style.outline = '0 solid transparent'; 1");
  }
  async stop() {
    const end = Date.now() / 1000; await this.send("Page.stopScreencast");
    writeFileSync(path.join(this.dir, "frames.json"), JSON.stringify({ end, frames: this.frames }));
    const n = this.frames.length; this.frames = null; return n;
  }
}
