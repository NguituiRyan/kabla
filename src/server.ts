// The local app: serves the page, runs checks with your key, and keeps your supplier book in data/book.json.
// It listens on this computer only. Uploaded files stay in memory and go nowhere but the Claude API.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { buildSite } from "../scripts/build-site.ts";
import { runCheck } from "./agent.ts";
import { Book } from "./book.ts";
import { listCases, loadDocs, testRegister } from "./cases.ts";
import { loadDoc, type Doc } from "./documents.ts";
import { makeRegisters } from "./registers.ts";
import type { SupplierRecord } from "./engine/types.ts";

const PORT = Number(process.env["PORT"] ?? 4170), MAX = 40 * 1024 * 1024, MAX_FILES = 6;
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".pdf": "application/pdf", ".jpg": "image/jpeg", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2" };

export function makeServer(o: { dist: string; book: Book; client: () => Pick<Anthropic, "messages">; hasKey: boolean }) {
  let busy = 0;
  const json = (res: ServerResponse, code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const body = async (req: IncomingMessage): Promise<any> => {
    const parts: Buffer[] = []; let n = 0;
    for await (const p of req) { n += p.length; if (n > MAX) throw new Bad("The files are too large together. The limit is 30 MB."); parts.push(p); }
    try { return JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { throw new Bad("That request could not be read."); }
  };
  async function check(req: IncomingMessage, res: ServerResponse) {
    if (!o.hasKey) throw new Bad("Add your Claude API key to the .env file first (ANTHROPIC_API_KEY).");
    if (busy >= 2) throw new Bad("Two checks are already running. Wait for one to finish.");
    busy++; // from here on, so uploads that arrive together can't all slip past the limit
    try { await started(req, res); } finally { busy--; }
  }
  async function started(req: IncomingMessage, res: ServerResponse) {
    const b = await body(req); let docs: Doc[], book: SupplierRecord[], registers;
    if (typeof b.sample === "string") {
      const c = (await listCases("samples")).find((x) => x.id === b.sample); if (!c) throw new Bad("There is no such sample.");
      docs = await loadDocs(c); book = c.book; registers = makeRegisters({ test: await testRegister() });
    } else {
      if (!Array.isArray(b.files) || !b.files.length || b.files.length > MAX_FILES) throw new Bad(`Choose between one and ${MAX_FILES} files.`);
      docs = await Promise.all(b.files.map((f: any, i: number) => loadDoc(`d${i + 1}`, String(f.name).slice(0, 120), new Uint8Array(Buffer.from(String(f.data), "base64"))).catch((e: Error) => { throw new Bad(e.message); })));
      book = await o.book.all(); registers = makeRegisters();
    }
    const stop = new AbortController(); res.on("close", () => stop.abort());
    res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" });
    const send = (x: unknown) => { if (!res.writableEnded) res.write(JSON.stringify(x) + "\n"); };
    try {
      const r = await runCheck({ docs, book, registers, client: o.client(), signal: stop.signal, onEvent: (e) => { if (e.type === "log" || e.type === "problem") send(e); } });
      send({ type: "end", finished: r.finished, usd: r.usage.usd, ms: r.ms });
    } catch (e) { console.error(e); send({ type: "problem", message: "Something went wrong on this computer. See the terminal." }); }
    finally { res.end(); }
  }
  return createServer(async (req, res) => {
    try {
      const host = req.headers.host ?? "", url = new URL(req.url ?? "/", "http://localhost");
      // Another website must not be able to use this server through the browser.
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (req.headers.origin && req.headers.origin !== `http://${host}`)) return json(res, 403, { error: "Not allowed" });
      if (req.method === "GET" && url.pathname === "/api/mode") return json(res, 200, { live: o.hasKey, book: (await o.book.all()).length });
      if (req.method === "GET" && url.pathname === "/api/book") return json(res, 200, await o.book.all());
      if (req.method === "POST" && !req.headers["content-type"]?.startsWith("application/json")) return json(res, 415, { error: "Send JSON" });
      if (req.method === "POST" && url.pathname === "/api/check") return await check(req, res);
      if (req.method === "POST" && url.pathname === "/api/book") { await o.book.save(supplier(await body(req))); return json(res, 200, { ok: true }); }
      if (req.method !== "GET") return json(res, 405, { error: "Not allowed" });
      const file = normalize(join(o.dist, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
      if (!file.startsWith(o.dist + sep)) return json(res, 404, { error: "Not found" });
      const data = await readFile(file).catch(() => null);
      if (!data) return json(res, 404, { error: "Not found" });
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "x-content-type-options": "nosniff" }); res.end(data);
    } catch (e) {
      if (!(e instanceof Bad)) console.error(e);
      if (!res.headersSent) { res.writeHead(e instanceof Bad ? 400 : 500, { "content-type": "text/plain; charset=utf-8" }); res.end(e instanceof Bad ? e.message : "Something went wrong."); } else res.end();
    }
  });
}
class Bad extends Error {}

function supplier(x: any): SupplierRecord {
  const s = (v: unknown) => String(v ?? "").trim().slice(0, 200), list = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 500);
  const r: SupplierRecord = { name: s(x?.name), aliases: list(x?.aliases).map(s), country: s(x?.country), phone: s(x?.phone), emails: list(x?.emails).map(s), paid_invoices: list(x?.paid_invoices).map(s), accounts: list(x?.accounts).map((a: any) => ({ account: s(a?.account), bank: s(a?.bank), payee: s(a?.payee), confirmed: s(a?.confirmed), ...(s(a?.swift) && { swift: s(a.swift) }) })) };
  if (!r.name || !r.accounts.length || r.accounts.some((a) => !/\d{3}/.test(a.account.replace(/[ -]/g, "")))) throw new Bad("A supplier needs a name and an account number.");
  if (r.phone.replace(/\D/g, "").length < 8) throw new Bad("A supplier needs a full phone number, the one you called.");
  return r;
}

if (import.meta.main) {
  const hasKey = !!process.env["ANTHROPIC_API_KEY"] && process.env["ANTHROPIC_API_KEY"] !== "your-key-here";
  const server = makeServer({ dist: await buildSite(), book: new Book(join(import.meta.dirname, "..", "data", "book.json")), client: () => new Anthropic(), hasKey });
  server.listen(PORT, "127.0.0.1", () => console.log(`Kabla is at http://localhost:${PORT}${hasKey ? "" : "  (no API key found: prepared cases only)"}`));
}
