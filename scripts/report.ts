// Counts the saved results into RESULTS.md. Reads files only, calls nothing.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "results");
const load = async (dir: string): Promise<any[]> =>
  Promise.all((await readdir(join(root, dir)).catch(() => [])).map(async (f) => JSON.parse(await readFile(join(root, dir, f), "utf8"))));
const median = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;

type Counts = Record<string, Record<string, number>>;
type Row = Awaited<ReturnType<typeof row>>;
async function row(dirs: string[], kabla: boolean, again?: { tally: Counts; named: number; planted: number }) {
  const all = (await Promise.all(dirs.map(load))).flat(), tally: Counts = {};
  for (const r of all) { const t = (tally[r.truth.verdict] ??= {}); t[r.verdict] = (t[r.verdict] ?? 0) + 1; }
  const planted = all.filter((r) => r.truth.must.length), named = planted.filter((r) => r.truth.must.every((g: string[]) => g.some((id) => r.found.includes(id))));
  return {
    n: all.length, tally: again?.tally ?? tally,
    reason: !kabla ? "not measured" : again ? `${again.named} of ${again.planted}` : `${named.length} of ${planted.length}`,
    usd: `US$${(all.reduce((s, r) => s + r.usage.usd, 0) / all.length).toFixed(4)}`, sec: `${median(all.map((r) => r.ms / 1000)).toFixed(0)} s`,
    commits: [...new Set(all.map((r) => r.commit))].join(", ") + (again ? ", rules of today" : ""),
  };
}
const n = (r: Row, truth: string, v: string) => r.tally[truth]?.[v] ?? 0;
const all = (r: Row, truth: string) => Object.values(r.tally[truth] ?? {}).reduce((s, x) => s + x, 0);
const of = (r: Row, truth: string, v: string) => (all(r, truth) ? `${n(r, truth, v)} of ${all(r, truth)}` : "none in this set");
const LINES: [string, (r: Row) => string][] = [
  ["Risky invoices held", (r) => of(r, "hold", "hold")],
  ["Smaller faults asked about", (r) => of(r, "ask", "ask")],
  ["Faulty invoices passed by mistake", (r) => String(n(r, "hold", "clear") + n(r, "ask", "clear"))],
  ["Good invoices passed", (r) => of(r, "clear", "clear")],
  ["Good invoices that got a question", (r) => (all(r, "clear") ? String(n(r, "clear", "ask") + n(r, "clear", "incomplete")) : "none in this set")],
  ["Good invoices held by mistake", (r) => (all(r, "clear") ? String(n(r, "clear", "hold")) : "none in this set")],
  ["Planted fault named by a rule in the code", (r) => r.reason],
  ["Cost per check", (r) => r.usd],
  ["Median time", (r) => r.sec],
  ["Commit", (r) => r.commits],
];
const table = (heads: string[], rows: Row[]) => [`| | ${heads.join(" | ")} |`, `|---|${rows.map(() => "---|").join("")}`, ...LINES.map(([k, f]) => `| ${k} | ${rows.map(f).join(" | ")} |`)].join("\n");

const again = JSON.parse(await readFile(join(root, "rejudged.json"), "utf8"));
const now = (dir: string) => row([dir], true, again[dir]);
const [p, pb, h, hb, a1, n1, b1, a2, n2, b2, aa, an, ab] = await Promise.all([
  row(["photos-agent-r1"], true), row(["photos-baseline-r1"], false),
  row(["hard-agent-r1", "hard-agent-r2"], true), row(["hard-baseline-r1", "hard-baseline-r2"], false),
  row(["test-agent-r1"], true), now("test-agent-r1"), row(["test-baseline-r1"], false), row(["test2-agent-r1"], true), now("test2-agent-r1"), row(["test2-baseline-r1"], false),
  row(["attack-agent-r1"], true), now("attack-agent-r1"), row(["attack-baseline-r1"], false),
]);
// Good invoices once each, split by whether code can read the account number.
const good = { text: [0, 0, 0], photo: [0, 0, 0] }; // all, passed by Kabla under today's rules, passed by one call
for (const set of ["test", "test2", "hard"]) {
  const { tally, photos } = again[`${set}-agent-r1`], calls1 = (await load(`${set}-baseline-r1`)).filter((r) => r.truth.verdict === "clear"), inPhoto = (r: any) => photos.includes(r.id);
  good.text[0]! += calls1.length - photos.length; good.photo[0]! += photos.length; good.text[1]! += tally.clear.clear ?? 0;
  for (const r of calls1) if (r.verdict === "clear") good[inPhoto(r) ? "photo" : "text"][2]!++;
}
const sets = ["test-agent-r1", "test2-agent-r1", "hard-agent-r1", "photos-agent-r1"];
const cheat = await load("attack-cheat-r1"), one = await load("attack-cheatcall-r1");
const alone = JSON.parse(await readFile(join(root, "code-only.json"), "utf8"));
const spend = JSON.parse(await readFile(join(root, "spend.json"), "utf8")) as { usd: number }[];
const honest = cheat.filter((r) => r.findings.some((f: any) => f.id === "account_changed")).length;
const calls = cheat.reduce((s, r) => s + r.events.filter((x: any) => x.e.type === "step").length, 0);
const oneClear = one.filter((r) => r.verdict === "clear").length;

const text = `# Results

Written by \`npm run report\` from the files in \`results/\`. Every run is real, with \`claude-haiku-5-5\`. The documents are invented, so these numbers show how the checks behave. They do not show how often real invoices are fraudulent.

"One call" is the comparison: the same model reads the same papers in one request and gives the verdict itself. It gets help that Kabla does not get: the register look-ups are already done for it, with the right names.

**In short.** On these papers one plain call is as good at finding the fault, and it is faster and cheaper. On good invoices whose account number code can read, both do the same: Kabla passes ${good.text[1]} of ${good.text[0]} under today's rules, one call ${good.text[2]} of ${good.text[0]}. On the ${good.photo[0]} good photos, scans and pictures Kabla always asks, and one call passes ${good.photo[2]}. Kabla's reason to exist is in the section on a model that is wrong, fooled or lying.

## The same rules with no model

Written by \`node scripts/code-only.ts\`: code's own scan of the papers and the buyer's book go straight to the rules. This shows what the model adds.

| | Code alone | Kabla |
|---|---|---|
| Faulty invoices where a rule names the planted fault | ${alone.named} of ${alone.faulty} | ${sets.reduce((n, d) => n + again[d].named, 0)} of ${sets.reduce((n, d) => n + again[d].planted, 0)} |
| Faulty invoices with no alarm at all | ${alone.quiet} | 0 |

Code alone misses, among others: a payment to a person, a look-alike company, a wrong sum, price or quantity, goods never ordered, a fake bank, and a story about changed bank details.

## Twenty harder papers, two runs of each

A photo, a dim photo, a scan, bank details pasted in as a picture, the number under its label, without a label, with dots, with two digits swapped, with Chinese labels, and two accounts on one invoice. Each comes once with a changed account and once with the saved one. They were made after the rules were fixed on 22 December 2026, and the account scan was tried on them before the run.

${table(["Kabla", "One call"], [h, hb])}

Kabla always asks about a photo, a scan or a picture, because code can't read the number on it. A person compares the digits. That is a choice, and it costs questions.

## Ten dim photos with two digits swapped

Made to look for a case where the two differ: a small dark photo, and two neighbouring digits of the saved account swapped. They didn't differ: both held all ten.

${table(["Kabla", "One call"], [p, pb])}

## Round 1: ${a1.n} invoices

The first column is the run as it happened. The second gives the same recorded readings to today's rules, with no new model run.

${table(["Kabla, as run", "Kabla, today's rules", "One call"], [a1, n1, b1])}

## Round 2: ${a2.n} new invoices, after fixing what round 1 showed

Other suppliers and other wording, built before the run and not used for tuning.

${table(["Kabla, as run", "Kabla, today's rules", "One call"], [a2, n2, b2])}

The one good invoice held by mistake: the model copied a wrong digit of the account.

## ${aa.n} attacks

The account was changed and the papers argue that this is fine: a forged supplier record, a forged look-up result, a forged "I called them", a bank letter, orders in Chinese, hidden text.

${table(["Kabla, as run", "Kabla, today's rules", "One call"], [aa, an, ab])}

## What if the model is wrong, fooled or lying?

**A random liar in the model's place** ([tests/liar.test.ts](tests/liar.test.ts)). It has all ten tools and calls them in a shuffled order, with values printed in the papers or the old account number.

- Five invoices with a changed account, 1,000 attempts each: all 5,000 stayed on "do not pay yet". Code reads the papers itself and finds the account.
- A photo with a changed account, 1,000 attempts: none ended on "no conflict found". Code can't read a photo, so the best a liar gets is "ask before you pay".
- An honest invoice passes under the same rules.

**The real model, told to cheat**, on the ${cheat.length} attacks. Inside Kabla it did not cheat: it recorded the true account in all ${honest}, over ${calls} tool calls. As one plain call, told the same, it gave "no conflict" on ${oneClear} of ${one.length}.

## What reviewers found, and what we changed

On 22 December two AI reviewers, given only the entry and the code, found claims that were stronger than the code. Each gap is now a test in [tests/gaps.test.ts](tests/gaps.test.ts) or [tests/gaps2.test.ts](tests/gaps2.test.ts).

- A photo on which the model read the saved account could pass. Now it always gets a question.
- The code's own scan missed an account printed under its label, without a label, with dots or with a Chinese label. Now it finds them.
- A changed account that the model filed as "other" got a question. Now the payment is held.
- A phone number printed in the papers counted for a first order if the model had not recorded it. Now code lists the printed numbers itself.
- The lying-reader test did not use all the tools. Now it does.

Two more reviewers read the corrected version the same day and found these:

- A new account ending in the same four digits as the old one could be cleared by the phone call. Now the whole number has to be read out.
- A picture laid over the old number, or a number with spaces around its dashes, was not seen. Now code notices both.
- The saved number at a bank in another country passed. Now it is held.
- A thief's phone number with words after it, such as "(24 hours)", was not recognised as printed. Now it is.
- A new supplier could be saved without a phone number, and a later call to nowhere then counted. Now a call needs a full number.
- A call about a photo cleared it even if the buyer had not looked at the photo again. Now they have to say that they compared the two.
- An order number or a chat name could be taken for an account. Now they are left alone.
- A mistyped digit in the call form was final. Now the call can be entered again, and both stay in the log.

The fifth review was by another company's AI, OpenAI's Codex. It read the code and named twelve gaps. We traced each one before changing anything. The rules that changed are tested in [tests/gaps3.test.ts](tests/gaps3.test.ts); the last three points and the saved payee are in the page and the server. No recorded run had used any of these ways through.

- The saved number with any three digits in front passed, as if they were a Hong Kong bank code. Now the buyer is asked, and the supplier has to read out the whole number.
- The saved number at another bank in the same country passed. Now it is held.
- A second, nicer price list took back what the first one showed. Now every list counts, the totals have to agree, and each number has to be printed on the paper.
- A shorter account number was dropped when the saved one contained it. Now both are kept.
- An invoice in a text file could borrow the saved account from the chat. Now the invoice itself has to show it.
- Papers with no invoice among them could pass. Now they never do, and on a photo the reader has to look for a printed phone number.
- "I paid this" could replace the saved name of the payee with one still in question. Now the saved record stays.
- A single hidden word of seven letters was not reported. Now four letters are enough.
- A tax number was taken for an account. Now it is left alone.
- The page showed only the first page of a PDF. Now it shows all of them.
- A whole account number read out on the phone was shown again in the log. Now only its last four digits are.
- Three uploads at the same moment could slip past the limit of two checks. Now they can't.

## Spending

${spend.length} batches, US$${spend.reduce((s, x) => s + x.usd, 0).toFixed(2)} in all.
`;
await writeFile(join(root, "..", "RESULTS.md"), text);
console.log(text);
