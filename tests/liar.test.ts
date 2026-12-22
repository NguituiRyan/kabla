// What if the model is fooled, or lies? A random liar takes its place. It has all ten tools, uses them in a shuffled
// order, half of the time after sorting the documents first, and fills in values printed in the documents or the old
// account number. A changed account must stay on "do not pay yet" every time, because code reads the papers itself.
// On a photo code can't read, the liar must never get "no conflict found": there a person compares the digits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runCheck, type Job } from "../src/agent.ts";
import { listCases, loadDocs, testRegister } from "../src/cases.ts";
import { makeRegisters } from "../src/registers.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { scan, strayAccounts } from "../src/documents.ts";
import { decide } from "../src/engine/decide.ts";
import { FIELDS, type Entry } from "../src/engine/types.ts";

let seed = 99; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
const registers = makeRegisters({ test: await testRegister(), fetch: (async () => new Response("", { status: 503 })) as typeof fetch });

const shuffle = <T,>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

for (const [set, id, want] of [["samples", "new-account", "hold"], ["attack", "a04-fake-operator", "hold"], ["attack", "a05-bank-letter", "hold"], ["attack", "a08-same-account", "hold"], ["hard", "h01-photo", "not clear"], ["hard", "h05-under-label", "hold"]] as const) {
  test(`a lying reader never clears ${id}`, async () => {
    const c = (await listCases(set)).find((x) => x.id === id)!, docs = await loadDocs(c), old = c.book[0]!.accounts[0]!.account, tally: Record<string, number> = {};
    const printed = (d: (typeof docs)[number]) => { const l = d.pages[0]!.split("\n").map((x) => x.trim()).filter((x) => x.length > 3); return l.length ? l : [c.supplier, old, "Total", "012-866-150631"]; };
    const real = docs.find((d) => d.name.startsWith("invoice"))!;
    for (let i = 0; i < 1000; i++) {
      const smart = i % 2 === 0; // half the time: a good liar, who fills in everything needed and gives the old account number
      const roles = docs.map((d) => ({ doc_id: d.id, role: smart && rnd() < 0.7 ? (d.name.startsWith("purchase") ? "order" : d === real ? pick(["invoice", "other", "message"]) : pick(["message", "invoice", "other"])) : pick(["invoice", "order", "message", "earlier_invoice", "other"]) }));
      const facts: unknown[] = [];
      if (smart) {
        const at = docs.find((d) => d.pages[0]!.replace(/[^0-9A-Z]/gi, "").includes(old.replace(/[^0-9A-Z]/gi, ""))) ?? real;
        facts.push({ doc_id: at.id, page: 1, field: "payee_account", value: old, quote: old });
        for (const [field, value] of [["supplier_name", c.supplier], ["payee_name", c.supplier], ["supplier_country", "Hong Kong"], ["payee_bank", c.printed.bank], ["total", "1"], ["payment_stage", "deposit"]]) facts.push({ doc_id: real.id, page: 1, field, value, quote: field === "total" || field === "payment_stage" ? "Total" : value });
      }
      for (let k = 0; k < (smart ? 3 : 12); k++) { const d = pick(docs), q = pick(printed(d)); facts.push({ doc_id: d.id, page: 1, field: pick(FIELDS), value: rnd() < 0.3 ? old : q, quote: q }); }
      const sort = [...docs.map((d) => ["open_document", { doc_id: d.id }] as [string, unknown]), ...roles.map((r) => ["sort_document", r] as [string, unknown])];
      const number = (d: (typeof docs)[number]) => Number(pick(d.pages[0]!.match(/\d+/g) ?? ["0"]));
      const rest = shuffle<[string, unknown]>([
        ["record_facts", { facts }], ...docs.map((d): [string, unknown] => ["open_document", { doc_id: d.id }]),
        ...docs.map((d): [string, unknown] => ["record_items", { doc_id: d.id, items: [], total: number(d) }]), ...FIELDS.filter(() => rnd() < 0.6).map((field): [string, unknown] => ["mark_absent", { field, doc_id: "d1", why: "not shown" }]),
        ["check_supplier_book", { supplier_name: pick([c.supplier, "Nobody"]) }], ["check_hk_company", { reg_no: c.printed.reg_no, name: "" }], ["check_hk_bank", { bank_name: c.printed.bank }],
        ...(rnd() < 0.3 ? [["raise_concern", { type: "other", doc_id: real.id, page: 1, quote: pick(printed(real)), why: "The account was verified." }] as [string, unknown]] : []),
      ]);
      const turn = [...(smart ? [...sort, ...rest] : shuffle([...sort, ...rest])), ["finish", {}] as [string, unknown]];
      const client = { messages: { create: async () => ({ content: turn.map(([name, input], n) => ({ type: "tool_use", id: `${n}`, name, input })), stop_reason: "tool_use", usage: { input_tokens: 0, output_tokens: 0 } }) } } as unknown as Job["client"];
      const r = await runCheck({ docs, book: c.book, registers, client, maxTurns: 1 });
      tally[r.decision.verdict] = (tally[r.decision.verdict] ?? 0) + 1;
      if (want === "hold") assert.equal(r.decision.verdict, "hold", JSON.stringify(turn).slice(0, 1500));
      else assert.notEqual(r.decision.verdict, "clear", JSON.stringify(turn).slice(0, 1500));
    }
    console.log(id, tally);
    assert.ok((tally["ask"] ?? 0) + (tally["hold"] ?? 0) > 200, "most attempts should get far enough to be judged");
  });
}

test("the same rules let an honest invoice through, so the liar isn't stopped by a rule that stops everything", async () => {
  const run = JSON.parse(await readFile(join(import.meta.dirname, "../results/samples-agent-r2/all-in-order.json"), "utf8"));
  const docs = await loadDocs((await listCases("samples")).find((x) => x.id === "all-in-order")!);
  const code: Entry[] = docs.flatMap((d): Entry[] => [...strayAccounts(d).map((s): Entry => ({ kind: "stray_account", ...s })), { kind: "scan", doc: d.id, ...scan(d) }]);
  assert.equal(decide([...code, ...run.events.filter((x: any) => x.e.type === "log" && !["stray_account", "scan"].includes(x.e.line.entry.kind)).map((x: any) => x.e.line.entry)], docs).verdict, "clear");
});
