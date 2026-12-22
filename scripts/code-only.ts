// What Kabla's code finds with no model at all: its own scan of the papers and the buyer's book, then the same rules.
// Shows what the model adds. Calls nothing.   node scripts/code-only.ts
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { suppliersIn } from "../src/book.ts";
import { listCases, loadDocs } from "../src/cases.ts";
import { scan, strayAccounts } from "../src/documents.ts";
import { decide } from "../src/engine/decide.ts";
import type { Entry } from "../src/engine/types.ts";

const out = { faulty: 0, named: 0, quiet: 0, good: 0, goodQuiet: 0, missed: {} as Record<string, number>, found: {} as Record<string, number> };
for (const set of ["test", "test2", "hard", "photos"]) {
  for (const c of await listCases(set)) {
    const docs = await loadDocs(c);
    const entries: Entry[] = docs.flatMap((d): Entry[] => [...d.hidden.map((h): Entry => ({ kind: "hidden_text", source: { doc: d.id, page: h.page, quote: h.text, verified: true } })), ...strayAccounts(d).map((s): Entry => ({ kind: "stray_account", ...s })), { kind: "scan", doc: d.id, ...scan(d) }]);
    entries.push(...suppliersIn(c.book, docs.flatMap((d) => d.pages)).map((record): Entry => ({ kind: "book", query: record.name, record })));
    const found = decide(entries, docs).findings.filter((f) => f.severity !== "note").map((f) => f.id), kind = c.id.replace(/^[a-z]\d+-/, "");
    if (process.argv.includes("--show")) console.log(c.id.padEnd(26), c.truth.verdict.padEnd(6), found.join(", ") || "-");
    if (c.truth.verdict === "clear") { out.good++; if (!found.length) out.goodQuiet++; continue; }
    out.faulty++;
    if (!found.length) out.quiet++;
    // A changed account counts as named whichever of the two account rules sees it.
    const named = c.truth.must.every((g) => g.some((id) => found.includes(id) || (id === "account_changed" && found.includes("account_not_explained"))));
    if (named) out.named++;
    const t = named ? out.found : out.missed; t[kind] = (t[kind] ?? 0) + 1;
  }
}
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes("--save")) await writeFile(join(import.meta.dirname, "..", "results", "code-only.json"), JSON.stringify(out, null, 1));
