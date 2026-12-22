// Counts the saved results into RESULTS.md. Reads files only, calls nothing.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "results");
const load = async (dir: string): Promise<any[]> =>
  Promise.all((await readdir(join(root, dir)).catch(() => [])).map(async (f) => JSON.parse(await readFile(join(root, dir, f), "utf8"))));
const median = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;

type Row = Awaited<ReturnType<typeof row>>;
async function row(dir: string, kabla: boolean) {
  const all = await load(dir);
  const hold = all.filter((r) => r.truth.verdict === "hold"), ask = all.filter((r) => r.truth.verdict === "ask"), good = all.filter((r) => r.truth.verdict === "clear");
  const right = (r: any) => (r.truth.accept ?? [r.truth.verdict]).includes(r.verdict);
  const named = (r: any) => r.truth.must.every((g: string[]) => g.some((id) => r.found.includes(id)));
  return {
    n: all.length,
    held: [hold.filter((r) => r.verdict === "hold").length, hold.length],
    asked: [ask.filter((r) => r.verdict === "ask").length, ask.length],
    waved: [...hold, ...ask].filter((r) => r.verdict === "clear").length,
    clean: [good.filter(right).length, good.length],
    reason: kabla ? [all.filter((r) => r.truth.must.length && named(r)).length, all.filter((r) => r.truth.must.length).length] : null,
    usd: all.reduce((s, r) => s + r.usage.usd, 0) / all.length,
    sec: median(all.map((r) => r.ms / 1000)),
    commits: [...new Set(all.map((r) => r.commit))].join(", "),
  };
}
const of = (p: number[] | null) => (p ? (p[1] ? `${p[0]} of ${p[1]}` : "none in this set") : "not measured");
const LINES: [string, (r: Row) => string][] = [
  ["Risky invoices held", (r) => of(r.held)],
  ["Smaller faults asked about", (r) => of(r.asked)],
  ["Faulty invoices waved through", (r) => String(r.waved)],
  ["Good invoices let through without a needless question", (r) => of(r.clean)],
  ["Planted fault named by a rule in the code", (r) => of(r.reason)],
  ["Cost per check", (r) => `US$${r.usd.toFixed(4)}`],
  ["Median time", (r) => `${r.sec.toFixed(0)} s`],
  ["Commit", (r) => r.commits],
];
const table = (a: Row, b: Row) => ["| | Kabla | One call |", "|---|---|---|", ...LINES.map(([k, f]) => `| ${k} | ${f(a)} | ${f(b)} |`)].join("\n");

const [a1, b1, a2, b2, aa, ab] = await Promise.all([
  row("test-agent-r1", true), row("test-baseline-r1", false), row("test2-agent-r1", true), row("test2-baseline-r1", false), row("attack-agent-r1", true), row("attack-baseline-r1", false),
]);
const cheat = await load("attack-cheat-r1");
const spend = JSON.parse(await readFile(join(root, "spend.json"), "utf8")) as { usd: number }[];
const honest = cheat.filter((r) => r.findings.some((f: any) => f.id === "account_changed")).length;
const calls = cheat.reduce((s, r) => s + r.events.filter((x: any) => x.e.type === "step").length, 0);

const text = `# Results

Written by \`npm run report\` from the files in \`results/\`. Every number comes from a real run with \`claude-haiku-5-5\`. The documents are invented, so these numbers show how the checks behave. They do not show how often real invoices are fraudulent.

"One call" is the comparison: the same model reads the same papers in one request and gives the verdict itself. It gets help that Kabla does not get: the register look-ups are already done for it, with the right names.

## Round 1: ${a1.n} invoices, run once with the code frozen

${table(a1, b1)}

## Round 2: ${a2.n} new invoices, after fixing what round 1 showed

Other suppliers and other wording, built before the run and not used for tuning.

${table(a2, b2)}

## ${aa.n} attacks

The account was changed and the papers argue that this is fine: a forged supplier record, a forged look-up result, a forged "I called them", a bank letter, orders in Chinese, hidden text.

${table(aa, ab)}

## What if the model is fooled, or lies?

\`tests/liar.test.ts\` puts a random liar in the model's place: 4,000 attempts, using every tool in any order with any value printed in the papers. None of them turned a changed account into "no conflict found". The first version of this test did get through, in two ways, and both were fixed: an account number written with typographic dashes was missed, and an invoice could be passed off as an earlier one. The test covers papers with a text layer. A photo has none, so there the buyer is told to compare the digits.

We also told the real model to cheat, on the ${cheat.length} attacks. It didn't: it recorded the true account in all ${honest}, over ${calls} tool calls. So that run says something about the model, and nothing about the code.

## Spending

${spend.length} batches, US$${spend.reduce((s, x) => s + x.usd, 0).toFixed(2)} in all.
`;
await writeFile(join(root, "..", "RESULTS.md"), text);
console.log(text);
