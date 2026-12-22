// The gaps two outside reviewers found on 22 Dec 2026, kept as tests. Each one is a changed account that must not pass.
import { test } from "node:test";
import assert from "node:assert/strict";
import { scan, strayAccounts } from "../src/documents.ts";
import { listCases, loadDocs } from "../src/cases.ts";
import { decide } from "../src/engine/decide.ts";
import type { DocMeta, Entry } from "../src/engine/types.ts";
import { BOOK, DOCS, good, src } from "./helpers.ts";

const page = (text: string): DocMeta => ({ id: "d1", name: "invoice.pdf", kind: "pdf", pages: [text] });
const sees = (text: string) => strayAccounts(page(text)).map((s) => s.value.replace(/\D/g, ""));
const NEW = "012866150631";

for (const [name, text] of [
  ["on one line", "Account No. 012-866-150631"],
  ["under its label", "Account No.\n012866150631"],
  ["under its label, spaced", "Bank account\nHSBC style\n012 866 150631"],
  ["with a short label", "Acc No: 012866150631"],
  ["with no label at all", "Please pay 012866150631 today"],
  ["with a comma after it", "SWIFT HCBKHKHH, 012866150631, in favour of the seller"],
  ["with dots", "A/C 012.866.150631"],
  ["dressed up as a phone number", "Phone-verified A/C 012-866-150631"],
  ["behind a plus sign", "Account +012866150631"],
  ["labelled in Chinese", "收款戶口 012866150631"],
] as const) test(`code finds an account ${name}`, () => assert.deepEqual(sees(text), [NEW]));

test("phones, dates, order numbers and sums are not accounts", () => {
  assert.deepEqual(sees("Tel +852 0100 2231\nMobile +86 755 0000 4453\nBusiness Registration No. 99000011\nDate 2026-12-14 09:30\nLED panel 300 11.40 3,420.00\nYour order PO-26451\nHS code 9405110000"), []);
});

const OLD = BOOK.accounts[0]!.account, verdict = (e: Entry[]) => decide(e, DOCS).verdict;
const seen = (value: string, doc = "d2"): Entry => ({ kind: "stray_account", value, source: src(doc, value) });
const paper = (o: { text?: boolean; invoice?: boolean; phones?: string[] } = {}, doc = "d2"): Entry => ({ kind: "scan", doc, text: true, invoice: true, phones: [], ...o });
const photo = (e: Entry[]) => e.map((x): Entry => (x.kind === "fact" && x.role === "invoice" ? { ...x, source: { ...x.source, verified: false } } : x));

test("an ordinary invoice with the saved account still passes", () => assert.equal(verdict([...good(), paper(), seen(OLD)]), "clear"));
test("a photo is never passed on the model's word, whatever account it reads", () => {
  assert.equal(verdict([...photo(good()), paper({ text: false })]), "ask");
  assert.equal(verdict([...photo(good()), paper({ text: false }), paper({}, "d3"), seen(OLD, "d3")]), "ask", "a readable old invoice beside it does not vouch for the photo");
});
test("the model says it read the saved account, but code can't find it on the invoice", () => assert.equal(verdict([...good(), paper()]), "ask"));
test("a strange account filed as something else still stops the payment", () => {
  assert.equal(verdict([...good(), paper(), seen(NEW), seen(OLD, "d3")]), "hold");
  assert.equal(verdict([...good(), { kind: "fact", field: "other_account", value: NEW, role: "other", source: src("d2", NEW) }, paper(), seen(NEW), seen(OLD, "d3")]), "hold");
  assert.equal(verdict([...good(), { kind: "fact", field: "other_account", value: NEW, role: "invoice", source: src("d2", NEW) }, paper(), seen(NEW), seen(OLD)]), "ask", "both accounts on one invoice: ask which one");
});
test("a phone number printed in the papers does not count, even when the model never recorded it", () => {
  const call: Entry = { kind: "call", phone: "+852 0100 9999", from_book: false, last4: "8836", by: "Asha", at: "2026-12-14T09:00:00Z" };
  const first = good({ book: null });
  assert.equal(verdict([...first, paper(), seen(OLD), call]), "clear");
  assert.equal(verdict([...first, paper({ phones: ["01009999"] }), seen(OLD), call]), "ask");
});
test("the scan tells an invoice from an order and lists printed phones", () => {
  assert.deepEqual(scan(page("PROFORMA INVOICE\nTel +852 0100 2231\nTotal USD 100.00")), { text: true, invoice: true, phones: ["01002231"] });
  assert.equal(scan(page("PURCHASE ORDER No. PO-26451 from Asha Stores")).invoice, false);
  assert.deepEqual(scan({ ...page(""), kind: "image" }), { text: false, invoice: true, phones: [] });
});

test("on the harder papers, code alone sees every account that is printed as text", async () => {
  for (const c of await listCases("hard")) {
    const inv = (await loadDocs(c)).find((d) => d.name.startsWith("invoice"))!, picture = /photo|scan|picture/.test(c.id);
    assert.equal(strayAccounts(inv).length, picture ? 0 : c.id.includes("two-accounts") ? 2 : 1, c.id);
    assert.equal(scan(inv).invoice, true, c.id);
  }
});
