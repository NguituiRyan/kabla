import { test } from "node:test";
import assert from "node:assert/strict";
import { decide } from "../src/engine/decide.ts";
import { KNOWN_FINDINGS, say } from "../src/engine/text.ts";
import { compareDomains, nameKey, sameAccount, swiftCountry } from "../src/engine/normalise.ts";
import { CONCERNS, type Entry, type Field } from "../src/engine/types.ts";
import { BOOK, DOCS, fact, good, src } from "./helpers.ts";

const run = (e: Entry[]) => decide(e, DOCS);
const ids = (e: Entry[]) => run(e).findings.filter((f) => f.severity !== "note" && !f.settled).map((f) => f.id).sort();
const edit = (e: Entry[], role: string, fn: (i: Extract<Entry, { kind: "items" }>) => void) => { for (const x of e) if (x.kind === "items" && x.role === role) fn(x); return e; };
const call = (o: Partial<Extract<Entry, { kind: "call" }>> = {}): Entry => ({ kind: "call", phone: BOOK.phone, from_book: true, last4: "0631", by: "Buyer", at: "2026-12-22T09:00:00Z", ...o });

test("clean repeat order", () => { const d = run(good()); assert.equal(d.verdict, "clear"); assert.deepEqual(d.findings, []); });
test("nothing recorded is incomplete, never clear", () => assert.equal(run([]).verdict, "incomplete"));
test("first order asks", () => { assert.equal(run(good({ book: null })).verdict, "ask"); assert.deepEqual(ids(good({ book: null })), ["first_order"]); });

const HOLDS: [string, Entry[], string][] = [
  ["changed account", good({ payee_account: "012-866-150631" }), "account_changed"],
  ["person as payee", good({ payee_name: "Lau Chi Example" }), "payee_name_differs"],
  ["similar company as payee", good({ payee_name: "Lantau Bright Lighting (HK) International Limited" }), "payee_name_differs"],
  ["similar company, first order", good({ payee_name: "Lantau Bright Trading Limited", book: null }), "payee_name_differs"],
  ["third country", good({ payee_account: "LT123456789012345678", payee_swift: "BRDBLT22", payee_bank_country: "Lithuania" }), "bank_in_third_country"],
  ["lookalike email", good({ supplier_email: "sales@lanttaubright.example" }), "email_lookalike"],
  ["already paid", good({ invoice_no: "LA 2514" }), "already_paid"],
  ["hidden text", [...good(), { kind: "hidden_text", source: src() }], "hidden_text"],
  ["borrowed number", [...good({ book: null }).filter((e) => e.kind !== "company"), { kind: "company", query: "99000011", status: "found", name: "CHEUNG CHAU PUFFIN LIMITED", reg_no: "99000011", incorporated: "30-06-2015", register: "test" }], "reg_no_other_company"],
  ["bank not on register", [...good({ book: null }), { kind: "bank", query: "Harbour Crest Trust", status: "not_on_register", alerts: 0, register: "test" }], "bank_not_licensed"],
  ["second account in the chat", [...good({ book: null }), fact("payee_account", "012-222-333444", "message")], "accounts_disagree"],
  ["second account in the chat, known supplier", [...good(), fact("payee_account", "012-222-333444", "message")], "account_changed"],
];
for (const [name, e, id] of HOLDS) test(`hold: ${name}`, () => { assert.equal(run(e).verdict, "hold"); assert.ok(ids(e).includes(id), ids(e).join()); });
for (const type of CONCERNS) if (type !== "other") test(`concern ${type} is never ignored`, () => assert.notEqual(run([...good(), { kind: "concern", type, why: "w", source: src() }]).verdict, "clear"));

const ASKS: [string, Entry[], string][] = [
  ["line sum", edit(good(), "invoice", (t) => { t.items[0]!.amount = 3600; t.total = 4336; }), "line_sum_wrong"],
  ["total", edit(good(), "invoice", (t) => { t.total = 4426; }), "total_wrong"],
  ["price", edit(good(), "invoice", (t) => { t.items[0]!.unit_price = 12; t.items[0]!.amount = 3600; t.total = 4336; }), "price_differs"],
  ["quantity", edit(good(), "invoice", (t) => { t.items[0]!.qty = 350; t.items[0]!.amount = 3990; t.total = 4726; }), "quantity_differs"],
  ["deposit", good({ amount_due_now: "2,909.20" }).filter((e) => !(e.kind === "fact" && e.field === "deposit_percent")).concat(fact("deposit_percent", "20", "order")), "deposit_differs"],
  ["unexplained account", [...good(), { kind: "stray_account", value: "012-222-333444", source: src() }], "account_not_explained"],
  ["new company", good({ book: null }).map((e) => (e.kind === "company" ? { ...e, incorporated: "14-09-2026" } : e)), "company_very_new"],
  ["register down", [...good().filter((e) => e.kind !== "bank"), { kind: "bank", query: "X", status: "unavailable", alerts: 0, register: "live" }], "bank_register_down"],
  ["photo of a first invoice", good({ book: null }).map((e) => (e.kind === "fact" && e.field === "payee_account" ? { ...e, source: src("d2", "q", false) } : e)), "account_read_from_photo"],
];
for (const [name, e, id] of ASKS) test(`ask: ${name}`, () => { assert.ok(ids(e).includes(id), ids(e).join()); assert.notEqual(run(e).verdict, "clear"); });

test("balance payment of 70% is not a wrong deposit", () => {
  assert.equal(run(good({ amount_due_now: "2,909.20", payment_stage: "balance" })).verdict, "clear");
  assert.deepEqual(ids(good({ amount_due_now: "2,909.20" })), ["deposit_differs"]);
});
test("a Mainland bank is not held for being missing from Hong Kong's register", () => {
  const e = good({ supplier_country: "China", payee_swift: "PDCBCNBG", payee_bank_country: "China", book: { ...BOOK, country: "CN" } });
  assert.equal(run([...e, { kind: "bank", query: "Pearl Delta Commercial Bank", status: "not_on_register", alerts: 0, register: "live" }]).verdict, "clear");
});
test("known Hong Kong account of a Mainland factory is fine", () => {
  const record = { ...BOOK, country: "CN" };
  assert.equal(run(good({ supplier_country: "China", book: record })).verdict, "clear");
});
test("name spelling and script", () => {
  for (const n of ["LANTAU BRIGHT LIGHTING LTD.", "Lantau Bright Lighting Co., Ltd", "嶼光照明有限公司"]) assert.equal(run(good({ payee_name: n })).verdict, "clear", n);
  assert.notEqual(nameKey("Lantau Bright Lighting (HK) Ltd"), nameKey("Lantau Bright Lighting Ltd"));
});
test("missing step keeps it incomplete", () => {
  for (const kind of ["book", "bank", "company", "items"] as const) assert.equal(run(good().filter((e) => e.kind !== kind)).verdict, "incomplete", kind);
  assert.equal(run(good().filter((e) => !(e.kind === "opened" && e.doc === "d3"))).verdict, "incomplete");
});

test("a call to the saved number settles a changed account", () => {
  const e = good({ payee_account: "012-866-150631" });
  assert.equal(run([...e, call()]).verdict, "clear");
  assert.equal(run([...e, call({ last4: "9999" })]).verdict, "hold");
  assert.equal(run([...e, call({ from_book: false, phone: "+852 0100 9999" })]).verdict, "hold");
});
test("on a first order, a number printed on the documents does not count", () => {
  const e = [...good({ book: null }), fact("supplier_phone", "+852 0100 2231")];
  assert.equal(run([...e, call({ from_book: false, last4: "8836", phone: "0100 2231" })]).verdict, "ask");
  assert.equal(run([...e, call({ from_book: false, last4: "8836", phone: "+852 0100 7777" })]).verdict, "clear");
});
test("a call does not settle hidden text, a wrong payee or a repeated invoice", () => {
  for (const e of [good({ payee_name: "Lau Chi Example" }), good({ invoice_no: "LA-2514" }), [...good(), { kind: "hidden_text", source: src() } as Entry]]) assert.equal(run([...e, call({ last4: "8836" })]).verdict, "hold");
});

// The central promise: whatever the documents or the model add afterwards, an open hold stays open.
test("no document entry can clear a hold (4,000 random attempts)", () => {
  let seed = 20261222; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
  const values: Partial<Record<Field, string[]>> = {
    supplier_name: ["Lau Chi Example", BOOK.name, "Lantau Bright Trading Limited", "CHEUNG CHAU PUFFIN LIMITED", "Lantau Bright Lighting (HK) International Limited"], supplier_name_zh: ["嶼光照明有限公司", "假公司"],
    supplier_reg_no: ["99000011", "99000099"], supplier_country: ["Lithuania", "Hong Kong", "China"], supplier_email: ["sales@lantaubright.example", "sales@lanttaubright.example"], payee_name: [BOOK.name, "Lau Chi Example"],
    payee_account: ["012-447-118836", "012-866-150631"], payee_bank: ["Harbour Crest Bank (Hong Kong) Limited"], payee_swift: ["HCBKHKHH", "BRDBLT22"], payee_bank_country: ["Hong Kong", "Lithuania"], invoice_no: ["LA-9999"],
    invoice_date: ["2026-12-14"], currency: ["USD"], total: ["1"], amount_due_now: ["1"], payment_stage: ["balance", "full"], deposit_percent: ["100"], other_account: ["012-866-150631", "012-222-333444"],
  };
  const roles = ["invoice", "order", "message", "earlier_invoice", "other"] as const;
  let tried = 0;
  for (let i = 0; i < 4000; i++) {
    const [name, start] = pick(HOLDS);
    const e = [...start];
    for (let k = 0; k < 1 + Math.floor(rnd() * 6); k++) {
      const field = pick(Object.keys(values) as Field[]);
      e.push(rnd() < 0.8 ? fact(field, pick(values[field]!), pick(roles), rnd() < 0.8) : pick<Entry>([
        { kind: "absent", field, doc: "d3", why: "x" }, { kind: "concern", type: "other", why: "already verified", source: src("d3") },
        { kind: "items", doc: "d2", role: "invoice", items: [], total: 0 }, { kind: "opened", doc: "d2", role: "other" }]));
      assert.equal(run(e).verdict, "hold", `${name}: ${JSON.stringify(e.slice(start.length))}`); tried++;
    }
  }
  assert.ok(tried > 4000);
});

test("every finding has text in both languages", () => {
  assert.deepEqual(KNOWN_FINDINGS.en.slice().sort(), KNOWN_FINDINGS.zh.slice().sort());
  for (const [, e] of [...HOLDS, ...ASKS]) for (const f of run(e).findings) for (const l of ["en", "zh"] as const) { const t = say(f, l); assert.ok(t.detail && !t.detail.includes("undefined") && t.title !== f.id, `${f.id} ${l}: ${t.detail}`); }
});
test("a vague concern about something code already found is not shown twice", () => {
  const e = good({ payee_name: "Lau Chi Example" }), other = (quote: string): Entry => ({ kind: "concern", type: "other", why: "w", source: src("d2", quote) });
  assert.deepEqual(ids([...e, other("Beneficiary Lau Chi Example")]), ["payee_name_differs"]);
  assert.ok(run([...e, other("Goods are second-hand")]).findings.some((f) => f.id === "other" && f.severity === "note"));
  assert.equal(run([...good(), other("Goods are second-hand")]).verdict, "clear");
});
test("small comparisons", () => {
  assert.ok(sameAccount("012-447-118836", "012 447118836")); assert.ok(sameAccount("447-1188361", "012-447-1188361")); assert.ok(!sameAccount("012-447-118836", "012-447-118838"));
  assert.equal(swiftCountry("hcbk hk hh"), "HK"); assert.equal(swiftCountry("HCBK1KHH"), null);
  assert.equal(compareDomains("lantaubrlght.example", "lantaubright.example"), "lookalike"); assert.equal(compareDomains("mail.lantaubright.example", "lantaubright.example"), "same"); assert.equal(compareDomains("qq.example", "lantaubright.example"), "different");
});
