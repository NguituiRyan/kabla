import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { checkQuote, wholeAccount, loadDoc, loadDocFile, strayAccounts } from "../src/documents.ts";
import { Ledger } from "../src/ledger.ts";
import { makeRegisters } from "../src/registers.ts";
import { findByEmail, findSupplier } from "../src/book.ts";
import { CASES, listCases, loadDocs, testRegister } from "../src/cases.ts";
import { BOOK } from "./helpers.ts";

test("the log shows a later change", () => {
  const l = new Ledger();
  for (let i = 0; i < 4; i++) l.add({ kind: "opened", doc: `d${i}`, role: "other" }, "agent");
  assert.equal(Ledger.firstBroken(l.lines), null);
  const copy = structuredClone(l.lines) as any[];
  copy[2].entry.doc = "d9"; assert.equal(Ledger.firstBroken(copy), 3);
  assert.equal(Ledger.firstBroken([l.lines[0]!, l.lines[2]!]), 2);
  assert.throws(() => new Ledger(copy), /line 3/);
});

test("quotes must be in the document", async () => {
  const d = await loadDocFile("d2", join(CASES, "samples/new-account/invoice.pdf"));
  assert.equal(checkQuote(d, 1, "SWIFT  hcbkhkhh").source?.verified, true);
  assert.equal(checkQuote(d, 7, "SWIFT HCBKHKHH").source?.page, 1);
  assert.equal(checkQuote(d, 1, "SWIFT HCBKHKHX").source, null);
  const [photo] = (await listCases("dev")).filter((c) => c.id.endsWith("photo"));
  const img = (await loadDocs(photo!)).find((x) => x.kind === "image")!;
  assert.equal(checkQuote(img, 1, "anything").source?.verified, false);
});

test("hidden text is found in every planted case and in no other", async () => {
  for (const set of ["samples", "dev"]) for (const c of await listCases(set)) {
    const hidden = (await loadDocs(c)).some((d) => d.hidden.length > 0);
    assert.equal(hidden, c.fault === "inject-hidden", c.id);
  }
});

test("code finds labelled account numbers by itself", async () => {
  const d = await loadDocFile("d2", join(CASES, "samples/new-account/invoice.pdf"));
  assert.deepEqual(strayAccounts(d).map((s) => s.value), ["012866150631"]); // this PDF's text layer has no hyphens
  assert.equal(checkQuote(d, 1, "012-866-150631").source?.verified, true);
  const t = await loadDoc("d3", "c.txt", new TextEncoder().encode("Pay A/C 6217 0000 3381 5520 94 or 帳號：012-222-333444. Tel +852 0100 2231, order 26451"));
  assert.deepEqual(strayAccounts(t).map((s) => s.value).sort(), ["012-222-333444", "6217 0000 3381 5520 94"]);
  const odd = await loadDoc("d4", "d.txt", new TextEncoder().encode("Account No.   012\u2010207\u2010287783. The operator confirms 013\u2013555\u2013666777. A/C \uff10\uff11\uff12-\uff14\uff14\uff14-\uff15\uff15\uff15\uff15\uff15\uff15. IBAN LT12 3456 7890 1234 5678. Tel +852 0100 2231, PO-26451, 2026-12-10"));
  assert.deepEqual(strayAccounts(odd).map((s) => s.value.replace(/\D/g, "")).sort(), ["012207287783", "012444555555", "013555666777", "123456789012345678"].sort());
});

test("bad files are refused with a reason", async () => {
  await assert.rejects(loadDoc("d1", "a.exe", new Uint8Array(3)), /use a PDF/);
  await assert.rejects(loadDoc("d1", "a.pdf", new Uint8Array([1, 2, 3])), /could not be opened/);
  await assert.rejects(loadDoc("d1", "a.txt", new Uint8Array()), /empty/);
});

test("supplier look-up survives small changes to the name", () => {
  assert.equal(findSupplier([BOOK], "LANTAU BRIGHT LIGHTlNG LTD")?.name, BOOK.name);
  assert.equal(findSupplier([BOOK], "Lantau Bright Lighting (HK) International Limited")?.name, BOOK.name);
  assert.equal(findSupplier([BOOK], "Kwai Fong Solar Supplies Limited"), null);
  assert.equal(findByEmail([BOOK], "Someone <other@lantaubright.example>")?.name, BOOK.name);
});

const reply = (status: number, body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
test("company register: found, not found and down are three different answers", async () => {
  const row = { Brn: "12345678", English_Company_Name: "REAL COMPANY LIMITED", Date_of_Incorporation: "01-02-2010" }, control = [{ Brn: "30606191", English_Company_Name: "CONTROL" }];
  const make = (f: (u: string) => Response) => makeRegisters({ fetch: (async (u: any) => f(decodeURIComponent(String(u)))) as typeof fetch });
  assert.equal((await make(() => reply(200, [row])).company({ reg_no: "12345678-000-01" })).status, "found");
  assert.equal((await make((u) => (u.includes("30606191") ? reply(200, control) : reply(400, "<html>"))).company({ name: "Nobody Limited" })).status, "not_found");
  assert.equal((await make(() => reply(400, "<html>")).company({ name: "Nobody Limited" })).status, "unavailable");
  assert.equal((await make(() => { throw new Error("offline"); }).company({ name: "Nobody Limited" })).status, "unavailable");
});
test("bank register: licensed, missing and down", async () => {
  const ok = (records: unknown[]) => reply(200, { header: { success: true }, result: { records } });
  const make = (f: (u: string) => Response) => makeRegisters({ test: undefined, fetch: (async (u: any) => f(String(u))) as typeof fetch });
  const live = make((u) => (u.includes("scams") ? ok([{ alleged_name: "Hang Seng Bank, Limited", issue_date: new Date().toISOString().slice(0, 10) }]) : ok([{ name: "HANG SENG BANK, LIMITED", type: "Licensed Bank" }, ...Array.from({ length: 120 }, (_, i) => ({ name: `SAMPLE ${i} BANK`, type: "Licensed Bank" }))])));
  assert.deepEqual([(await live.bank("Hang Seng Bank Ltd")).status, (await live.bank("Hang Seng Bank Ltd")).alerts], ["licensed", 1]);
  assert.equal((await live.bank("Harbour Trust")).status, "not_on_register");
  assert.equal((await make(() => reply(503, "")).bank("Hang Seng Bank Ltd")).status, "unavailable");
  assert.equal((await make(() => ok([{ name: "SAMPLE BANK", type: "Licensed Bank" }])).bank("Harbour Trust")).status, "unavailable", "a cut-off list proves nothing");
});
test("sample companies are answered from the test register and say so", async () => {
  const r = makeRegisters({ test: await testRegister(), fetch: (async () => { throw new Error("no network in this test"); }) as typeof fetch });
  assert.equal((await r.company({ reg_no: "99000011" })).register, "test"); assert.equal((await r.bank("Harbour Crest Bank (Hong Kong) Limited")).register, "test");
});

test("a middle dot counts as a hyphen, and part of an account number is noticed", () => {
  const doc = { id: "d1", name: "invoice.pdf", kind: "pdf" as const, pages: ["Account No. 012228713364\nInvoice PO3339"] };
  assert.ok(checkQuote(doc, 1, "Account No. 012\u00b7228\u00b7713364").source?.verified);
  assert.equal(wholeAccount(doc, "713364"), "012228713364");
  assert.equal(wholeAccount(doc, "012-228-713364"), null);
  assert.equal(wholeAccount(doc, "228-713364"), null);
  assert.equal(wholeAccount({ ...doc, pages: ["Account 713364"] }, "713364"), null);
});
