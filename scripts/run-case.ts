// Runs one prepared case with the real model and prints what happened.
//   npm run case -- samples/new-account
import Anthropic from "@anthropic-ai/sdk";
import { runCheck } from "../src/agent.ts";
import { listCases, loadDocs, testRegister } from "../src/cases.ts";
import { makeRegisters } from "../src/registers.ts";
import { say, VERDICT } from "../src/engine/text.ts";
import { letter } from "../src/engine/letter.ts";

const [set, id] = (process.argv[2] ?? "samples/new-account").split("/");
const width = process.argv.includes("-v") ? 4000 : 170;
const c = (await listCases(set!)).find((x) => x.id === id || x.id.startsWith(id!));
if (!c) throw new Error(`No case ${process.argv[2]}`);
const r = await runCheck({
  docs: await loadDocs(c), book: c.book, client: new Anthropic(), registers: makeRegisters({ test: await testRegister() }),
  onEvent: (e) => {
    if (e.type === "step") console.log(`${e.ok ? "  " : "! "}${e.tool} ${JSON.stringify(e.input).slice(0, width)}\n     ${e.note.slice(0, 400)}`);
    if (e.type === "problem") console.log("PROBLEM", e.message);
  },
});
console.log(`\n${c.id}: ${VERDICT.en[r.decision.verdict].title}  (expected ${c.truth.verdict} ${JSON.stringify(c.truth.must)})`);
for (const f of r.decision.findings) { const t = say(f, "en"); console.log(`  [${f.severity}] ${f.id}: ${t.title}. ${t.detail}`); }
if (r.decision.todo.length) console.log("  todo:", r.decision.todo);
const no = r.ledger.entries.find((e) => e.kind === "fact" && e.field === "invoice_no") as { value: string } | undefined;
console.log(`\n${letter(r.decision, no?.value ?? "", "en")}\n${letter(r.decision, no?.value ?? "", "zh-Hant")}\n${r.turns} turns, ${(r.ms / 1000).toFixed(1)} s, $${r.usage.usd.toFixed(5)}`, r.usage);
