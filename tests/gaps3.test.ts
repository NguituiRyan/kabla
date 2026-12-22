// What an outside reviewer (OpenAI Codex, read only) found on 22 Dec 2026, checked in the code first and kept as tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { notPrinted, scan, strayAccounts } from "../src/documents.ts";
import { decide } from "../src/engine/decide.ts";
import type { DocMeta, Entry, LineItem } from "../src/engine/types.ts";
import { BOOK, DOCS, good, src } from "./helpers.ts";

const run = (e: Entry[]) => decide(e, DOCS), ids = (e: Entry[]) => run(e).findings.filter((f) => !f.settled && f.severity !== "note").map((f) => f.id);
const list = (o: Partial<Extract<Entry, { kind: "items" }>>): Entry => ({ kind: "items", doc: "d2", role: "invoice", items: [], total: 0, ...o });
const panel = (unit_price: number): LineItem[] => [{ description: "LED panel", qty: 300, unit_price, amount: 300 * unit_price }, { description: "Exit sign", qty: 80, unit_price: 9.2, amount: 736 }];
const call = (last4: string): Entry => ({ kind: "call", phone: BOOK.phone, from_book: true, last4, by: "Asha", at: "2026-12-22T09:00:00Z" });
const CODED = "999-012-447-118836", seen = (value: string): Entry => ({ kind: "stray_account", value, source: src("d2", value) });

test("a second, nicer price list can't take back what the first one showed", () => {
  const dear = list({ items: panel(13), total: 4636 }), nice = list({ items: panel(11.4), total: 4156 });
  for (const order of [[dear, nice], [nice, dear]]) assert.ok(ids([...good().filter((e) => e.kind !== "items" || e.role !== "invoice"), ...order]).includes("price_differs"));
  assert.equal(run([...good(), nice]).verdict, "clear"); // the same list twice is no alarm
});
test("code looks for every price on the paper", () => {
  const doc = (pages: string[], kind: DocMeta["kind"] = "pdf"): DocMeta => ({ id: "d2", name: "invoice.pdf", kind, pages });
  const text = "LED panel 300 pcs USD 11.40 3,420.00\nTotal USD 4,156.00";
  assert.deepEqual(notPrinted(doc([text]), [300, 11.4, 3420, 4156]), []); assert.deepEqual(notPrinted(doc([text]), [300, 10.4, 3120, 4156]), [10.4, 3120]);
  assert.deepEqual(notPrinted(doc(["page one", "Total 4,156"]), [4156]), []);
  assert.deepEqual(notPrinted(doc([""], "image"), [5]), []); assert.deepEqual(notPrinted(doc([" "]), [5]), []); // code can't read it, and another rule already asks
  assert.deepEqual(ids([...good(), list({ items: panel(11.4), total: 4156, unprinted: [11.4] })]), ["number_not_printed"]);
});
test("the saved number with three digits put in front is not passed in silence", () => {
  for (const e of [good({ payee_account: CODED }), [...good(), seen(CODED)]]) { const d = run(e); assert.equal(d.verdict, "ask", JSON.stringify(d)); assert.deepEqual(ids(e), ["bank_code_added"]); assert.equal(d.whole, true); }
  assert.equal(run([...good(), seen("012 447 118836")]).verdict, "clear"); // other spaces, same number
});
test("only the whole number, read out with those three digits, settles it", () => {
  const e = good({ payee_account: CODED });
  assert.ok(ids([...e, call("8836")]).includes("call_too_short")); assert.ok(ids([...e, call("8836")]).includes("bank_code_added"));
  assert.ok(ids([...e, call("012-447-118836")]).includes("bank_code_added")); // the supplier reads out the saved number, not the printed one
  assert.equal(run([...e, call("012-866-150631")]).verdict, "hold");
  assert.equal(run([...e, call(CODED)]).verdict, "clear");
  assert.ok(ids([...good(), seen(CODED), call("012-447-118836")]).includes("bank_code_added")); // the model names the saved one, the paper shows the other
});
test("the same number at another bank in the same country holds", () => {
  const book = { ...BOOK, accounts: [{ ...BOOK.accounts[0]!, swift: "HCBKHKHH" }] };
  assert.equal(run(good({ book })).verdict, "clear"); assert.equal(run(good({ book, payee_swift: "HCBKHKHHXXX" })).verdict, "clear"); // a branch of the same bank
  const other = run(good({ book, payee_swift: "OTHRHKHH" })); assert.equal(other.verdict, "hold"); assert.ok(other.findings.some((f) => f.id === "bank_differs"));
  assert.equal(run([...good({ book, payee_swift: "OTHRHKHH" }), call("8836")]).verdict, "hold"); // digits on the phone say nothing about the bank
});
const text = (page: string, kind: DocMeta["kind"] = "text"): DocMeta => ({ id: "d1", name: "paper.txt", kind, pages: [page] }), sees = (page: string) => strayAccounts(text(page)).map((s) => s.value.replace(/\D/g, ""));
test("a shorter number is not taken for a piece of a longer one that stands elsewhere", () => {
  assert.deepEqual(sees("Old account 1234567890\nPay account 234567890"), ["1234567890", "234567890"]);
  assert.deepEqual(sees("Account No. 012-447-118836-001"), ["012447118836001"]); assert.deepEqual(sees("Account No. 012-447-118836\nAccount No. 012 447 118836"), ["012447118836"]);
});
test("a tax number is no bank account, unless it is called one", () => {
  assert.deepEqual(sees("VAT 987654321\nTax No. 9876543210\nTIN: 987654321"), []);
  assert.deepEqual(sees("Account, tax free: 987654321"), ["987654321"]); assert.deepEqual(sees("VAT account 987654321"), ["987654321"]);
});
test("an invoice in a text file counts as one, a chat about an invoice does not", () => {
  for (const t of ["Acme Ltd\nINVOICE LA-3051 2026-12-14\nTotal 50", "Proforma Invoice\nLED panel 10 5.00", "Tax invoice no. 77\nLED panel"]) assert.equal(scan(text(t)).invoice, true, t);
  for (const t of ["[12/12/26, 09:11] Li: Invoice attached, please pay today", "Subject: Invoice LA-3051\nDear Asha, invoice LA-3051 is attached.", "Invoice attached. Please check it."]) assert.equal(scan(text(t)).invoice, false, t);
  // The saved number stands only in the chat. The invoice itself shows a number code doesn't recognise.
  const paper = (doc: string, invoice: boolean): Entry => ({ kind: "scan", doc, text: true, invoice, phones: [] });
  assert.ok(ids([paper("d2", false), paper("d3", false), { kind: "stray_account", value: BOOK.accounts[0]!.account, source: src("d3") }, ...good()]).includes("account_not_seen"));
});
test("papers without an invoice are never passed", () => {
  const e = good().map((x): Entry => ("role" in x && x.role === "invoice" ? { ...x, role: "earlier_invoice" } : x));
  assert.notEqual(run(e).verdict, "clear"); assert.ok(ids(e).includes("no_invoice"));
});
test("the total as a fact and the total of the list have to agree", () => assert.deepEqual(ids(good({ total: "5,156.00" })), ["total_wrong"]));
test("on a first order code can't read, the reader has to look for a printed phone number", () => {
  const e: Entry[] = [{ kind: "scan", doc: "d2", text: false, invoice: true, phones: [] }, ...good({ book: null })], asks = (x: Entry[]) => run(x).todo.some((t) => t.includes("supplier_phone"));
  assert.ok(asks(e)); assert.ok(!asks([...e, { kind: "absent", field: "supplier_phone", doc: "d2", why: "none" }])); assert.ok(!asks(good({ book: null })));
});
