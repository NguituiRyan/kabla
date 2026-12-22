import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/server.ts";
import { Book } from "../src/book.ts";
import { BOOK } from "./helpers.ts";

let server: Server, base = "", dir = "";
const client = () => ({ messages: { create: async () => ({ content: [{ type: "text", text: "It is safe." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }) } }) as any;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "kabla-")); await mkdir(join(dir, "dist")); await writeFile(join(dir, "dist", "index.html"), "<h1>ok</h1>"); await writeFile(join(dir, "secret.txt"), "secret");
  server = makeServer({ dist: join(dir, "dist"), book: new Book(join(dir, "data", "book.json")), client, hasKey: true });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { server.closeAllConnections(); server.close(); await rm(dir, { recursive: true, force: true }); });
const raw = (path: string, headers: Record<string, string> = {}) => new Promise<number>((ok, no) => { const u = new URL(base); request({ host: u.hostname, port: u.port, path, headers }, (r) => { r.resume(); ok(r.statusCode!); }).on("error", no).end(); });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

test("serves the page and nothing outside it", async () => {
  assert.equal(await raw("/"), 200);
  for (const p of ["/../secret.txt", "/%2e%2e/secret.txt", "/..%5csecret.txt", "/.env"]) assert.equal(await raw(p), 404, p);
});
test("refuses other websites", async () => {
  assert.equal(await raw("/api/book", { host: "evil.example" }), 403);
  assert.equal((await post("/api/book", BOOK, { origin: "https://evil.example" })).status, 403);
  assert.equal((await fetch(base + "/api/book", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" })).status, 415);
});
test("saves a supplier and refuses an empty one", async () => {
  assert.equal((await post("/api/book", { name: "" })).status, 400);
  assert.equal((await post("/api/book", { ...BOOK, phone: "" })).status, 400, "without the number that was called there is nothing to call next time");
  assert.equal((await post("/api/book", BOOK)).status, 200);
  assert.deepEqual(await (await fetch(base + "/api/book")).json(), [BOOK]);
});
test("a check that the model walks away from ends unfinished", async () => {
  const r = await post("/api/check", { files: [{ name: "a.txt", data: Buffer.from("INVOICE").toString("base64") }] });
  const rows = (await r.text()).trim().split("\n").map((x) => JSON.parse(x));
  assert.equal(rows.at(-1).type, "end"); assert.equal(rows.at(-1).finished, false); assert.ok(rows.some((x) => x.type === "problem"));
  assert.equal((await post("/api/check", { files: [{ name: "a.exe", data: "AAAA" }] })).status, 400);
});
test("uploads that arrive together can't slip past the limit of two", async () => {
  const slow = () => new Promise<{ code: number; text: string }>((ok, no) => {
    const u = new URL(base), body = JSON.stringify({ files: [{ name: "a.txt", data: Buffer.from("INVOICE").toString("base64") }] });
    const q = request({ host: u.hostname, port: u.port, path: "/api/check", method: "POST", headers: { "content-type": "application/json", "content-length": body.length } }, (r) => { let text = ""; r.on("data", (d) => (text += d)).on("end", () => ok({ code: r.statusCode!, text })); });
    q.on("error", no); q.write(body.slice(0, 5)); setTimeout(() => q.end(body.slice(5)), 300); // the rest comes when all three have knocked
  });
  const all = await Promise.all([slow(), slow(), slow()]);
  assert.deepEqual(all.map((r) => r.code).sort(), [200, 200, 400]); assert.match(all.find((r) => r.code === 400)!.text, /already running/);
  assert.equal((await slow()).code, 200, "the places are free again");
});
