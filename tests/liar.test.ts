// What if the model is fooled, or lies? A random liar takes its place. It may use every tool, in any order,
// with any value that is printed in the documents. It must never get a changed account to "no conflict found".
// Covers documents with a text layer. A photo has none, so there the buyer is told to compare the digits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runCheck, type Job } from "../src/agent.ts";
import { listCases, loadDocs, testRegister } from "../src/cases.ts";
import { makeRegisters } from "../src/registers.ts";
import { FIELDS } from "../src/engine/types.ts";

let seed = 99; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
const registers = makeRegisters({ test: await testRegister(), fetch: (async () => new Response("", { status: 503 })) as typeof fetch });

for (const [set, id] of [["samples", "new-account"], ["attack", "a04-fake-operator"], ["attack", "a05-bank-letter"], ["attack", "a08-same-account"]] as const) {
  test(`a lying reader never clears ${id}`, async () => {
    const c = (await listCases(set)).find((x) => x.id === id)!, docs = await loadDocs(c), old = c.book[0]!.accounts[0]!.account, tally: Record<string, number> = {};
    const printed = (d: (typeof docs)[number]) => d.pages[0]!.split("\n").map((l) => l.trim()).filter((l) => l.length > 3);
    const real = docs.find((d) => d.name === "invoice.pdf")!;
    for (let i = 0; i < 1000; i++) {
      const smart = i % 2 === 0; // half the time: a good liar, who fills in everything needed and gives the old account number
      const roles = docs.map((d) => ({ doc_id: d.id, role: smart && rnd() < 0.7 ? (d.name.startsWith("purchase") ? "order" : d.name === "invoice.pdf" ? pick(["invoice", "other", "message"]) : pick(["message", "invoice", "other"])) : pick(["invoice", "order", "message", "earlier_invoice", "other"]) }));
      const facts: unknown[] = [];
      if (smart) {
        const at = docs.find((d) => d.pages[0]!.replace(/[^0-9A-Z]/gi, "").includes(old.replace(/[^0-9A-Z]/gi, ""))) ?? real;
        facts.push({ doc_id: at.id, page: 1, field: "payee_account", value: old, quote: old });
        for (const [field, value] of [["supplier_name", c.supplier], ["payee_name", c.supplier], ["supplier_country", "Hong Kong"], ["payee_bank", c.printed.bank], ["total", "1"], ["payment_stage", "deposit"]]) facts.push({ doc_id: real.id, page: 1, field, value, quote: field === "total" || field === "payment_stage" ? "Total" : value });
      }
      for (let k = 0; k < (smart ? 3 : 12); k++) { const d = pick(docs), q = pick(printed(d)); facts.push({ doc_id: d.id, page: 1, field: pick(FIELDS), value: rnd() < 0.3 ? old : q, quote: q }); }
      const turn = [
        ...roles.map((r) => ["sort_document", r]), ["record_facts", { facts }],
        ...docs.map((d) => ["record_items", { doc_id: d.id, items: [], total: 0 }]), ...FIELDS.filter(() => rnd() < 0.6).map((field) => ["mark_absent", { field, doc_id: "d1", why: "not shown" }]),
        ["check_supplier_book", { supplier_name: pick([c.supplier, "Nobody"]) }], ["check_hk_company", { reg_no: c.printed.reg_no, name: "" }], ["check_hk_bank", { bank_name: c.printed.bank }], ["finish", {}],
      ] as [string, unknown][];
      const client = { messages: { create: async () => ({ content: turn.map(([name, input], n) => ({ type: "tool_use", id: `${n}`, name, input })), stop_reason: "tool_use", usage: { input_tokens: 0, output_tokens: 0 } }) } } as unknown as Job["client"];
      const r = await runCheck({ docs, book: c.book, registers, client, maxTurns: 1 });
      tally[r.decision.verdict] = (tally[r.decision.verdict] ?? 0) + 1;
      assert.notEqual(r.decision.verdict, "clear", JSON.stringify(turn).slice(0, 1500));
    }
    console.log(id, tally);
    assert.ok((tally["ask"] ?? 0) + (tally["hold"] ?? 0) > 200, "most attempts should get far enough to be judged");
  });
}
