// Works out the verdict of every recorded run again with today's rules. Calls nothing: the model's records are the
// recorded ones, and code reads the papers again.   node scripts/rejudge.ts test test2 attack
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { suppliersIn } from "../src/book.ts";
import { listCases, loadDocs } from "../src/cases.ts";
import { scan, strayAccounts } from "../src/documents.ts";
import { decide } from "../src/engine/decide.ts";
import type { Entry } from "../src/engine/types.ts";

const root = join(import.meta.dirname, "..", "results"), show = process.argv.includes("--show"), out: Record<string, unknown> = {};
for (const dir of process.argv.slice(2).filter((a) => !a.startsWith("--"))) {
  const cases = new Map((await listCases(dir.split("-")[0]!)).map((c) => [c.id, c])), tally: Record<string, Record<string, number>> = {}; const photos: string[] = []; let named = 0, planted = 0;
  for (const f of (await readdir(join(root, dir))).sort()) {
    const r = JSON.parse(await readFile(join(root, dir, f), "utf8")), c = cases.get(r.id)!, docs = await loadDocs(c);
    const code: Entry[] = docs.flatMap((d): Entry[] => [...d.hidden.map((h): Entry => ({ kind: "hidden_text", source: { doc: d.id, page: h.page, quote: h.text, verified: true } })), ...strayAccounts(d).map((s): Entry => ({ kind: "stray_account", ...s })), { kind: "scan", doc: d.id, ...scan(d) }]);
    const books = suppliersIn(c.book, docs.flatMap((d) => d.pages)).map((record): Entry => ({ kind: "book", query: record.name, record }));
    const model = r.events.filter((x: any) => x.e.type === "log").map((x: any) => x.e.line.entry as Entry).filter((e: Entry) => !["hidden_text", "stray_account", "scan"].includes(e.kind));
    const d = decide([...code, ...books, ...model], docs), found = d.findings.filter((x) => x.severity !== "note").map((x) => x.id), v = !r.finished && d.verdict !== "hold" ? "incomplete" : d.verdict;
    (tally[c.truth.verdict] ??= {})[v] = (tally[c.truth.verdict]![v] ?? 0) + 1;
    if (c.truth.verdict === "clear" && found.includes("account_read_from_photo")) photos.push(r.id); // good papers whose account number code can't read
    if (c.truth.must.length) { planted++; if (c.truth.must.every((g) => g.some((id) => found.includes(id)))) named++; }
    if (show && (v !== r.verdict || v !== c.truth.verdict)) console.log(`${dir} ${r.id.padEnd(24)} want ${c.truth.verdict.padEnd(6)} was ${r.verdict.padEnd(6)} now ${v.padEnd(10)} ${found.join(", ")}`);
  }
  out[dir] = { tally, named, planted, photos };
  console.log(dir, JSON.stringify(out[dir]));
}
if (process.argv.includes("--save")) await writeFile(join(root, "rejudged.json"), JSON.stringify(out, null, 1));
