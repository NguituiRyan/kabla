// The decision. The model can only add entries; this file turns entries into a verdict.
//
// Rule of the design: a document can raise the alarm, never lower it. Every "hold" rule asks
// "does ANY entry show this?", so once one does, no later document can take it back.
// Two things outweigh a document: the buyer's own supplier record, and a person's phone call
// to a number that did not come from the documents.

import type { Decision, DocMeta, Entry, Field, Finding, LineItem, Severity, Source, SupplierRecord, Verdict } from "./types.ts";
import {
  accountKey, compareDomains, countryCode, emailDomain, exactly, hasHan, last4, mask, money, nameKey, parseDate, sameAccount, squash, swiftCountry, tails, toNumber,
} from "./normalise.ts";

type Of<K extends Entry["kind"]> = Extract<Entry, { kind: K }>;
const CENT = 0.011;

/** Findings that a call to a known number can settle. Everything else stays. */
export const CALL_SETTLES = new Set(["account_changed", "accounts_disagree", "bank_change", "first_order", "bank_in_third_country", "account_read_from_photo", "account_not_seen", "bank_code_added"]);

/** Of those, the ones where the model alone read the number: the caller must also hold what they heard against the paper. */
export const NEEDS_EYES = new Set(["account_read_from_photo", "account_not_seen"]);

export function decide(entries: readonly Entry[], docs: readonly DocMeta[]): Decision {
  const of = <K extends Entry["kind"]>(k: K) => entries.filter((e): e is Of<K> => e.kind === k);
  const facts = of("fact");
  const get = (f: Field) => facts.filter((x) => x.field === f);
  const findings: Finding[] = [];
  const add = (id: string, severity: Severity, params: Record<string, string> = {}, evidence: Source[] = []) => {
    const twin = findings.find((f) => f.id === id && JSON.stringify(f.params) === JSON.stringify(params));
    if (twin) twin.evidence.push(...evidence);
    else findings.push({ id, severity, params, evidence });
  };

  const books = of("book");
  const book: SupplierRecord | null = books.find((b) => b.record)?.record ?? null;
  const companies = of("company");
  const company = companies.find((c) => c.status === "found");
  const now = (f: Of<"fact">) => f.role !== "earlier_invoice";

  // 1. Where the money goes
  const accounts = get("payee_account");
  const currentAccounts = accounts.filter(now);
  const strays = of("stray_account"), scans = of("scan");
  // Four digits tell two accounts apart only when they differ. If not, show the whole numbers and ask for the whole number.
  const all = [...accounts.map((a) => a.value), ...strays.map((x) => x.value), ...(book?.accounts.map((k) => k.account) ?? [])];
  const twins = (v: string) => all.some((x) => last4(x) === last4(v) && !sameAccount(x, v));
  // The saved number with three digits put in front, on any paper: in Hong Kong those three digits name the bank.
  const coded = [...accounts.filter(now), ...strays].filter((a) => book?.accounts.some((k) => sameAccount(k.account, a.value)) && !book.accounts.some((k) => exactly(k.account, a.value)));
  const whole = all.some(twins) || coded.length > 0, tell = (v: string) => (twins(v) ? v.trim() : mask(v));
  if (book) {
    for (const a of currentAccounts) {
      if (!book.accounts.some((k) => sameAccount(k.account, a.value))) {
        add("account_changed", "hold", { new: tell(a.value), old: book.accounts.map((k) => tell(k.account)).join(", ") }, [a.source]);
      }
    }
    for (const a of coded) if (!coded.slice(0, coded.indexOf(a)).some((x) => exactly(x.value, a.value))) add("bank_code_added", "ask", { new: a.value.trim(), old: book.accounts.find((k) => sameAccount(k.account, a.value))!.account }, [a.source]);
  } else if (books.length) {
    add("first_order", "ask", {});
  }
  const distinct: Of<"fact">[] = [];
  for (const a of accounts) if (!distinct.some((d) => sameAccount(d.value, a.value))) distinct.push(a);
  const strangers = distinct.filter((a) => !book?.accounts.some((k) => sameAccount(k.account, a.value)));
  if (!book && distinct.length > 1) {
    add("accounts_disagree", "hold", { list: distinct.map((d) => tell(d.value)).join(", ") }, strangers.map((d) => d.source));
  }
  const saved = (v: string) => !!book?.accounts.some((k) => sameAccount(k.account, v));
  const savedOn = (doc: string) => strays.some((s) => s.source.doc === doc && saved(s.value));
  for (const s of strays) {
    // Only the buyer's book, or being compared with it, explains an account number. Calling it "other" or "earlier" is not enough.
    if (saved(s.value) || currentAccounts.some((f) => sameAccount(f.value, s.value))) continue;
    // A paper that shows a strange account and not the saved one is the thief's usual paper. With both on it, the buyer has to ask.
    add("account_not_explained", book && !savedOn(s.source.doc) ? "hold" : "ask", { account: tell(s.value) }, [s.source]);
  }
  // Words from a photo are the model's word alone, and text under a picture may not be what a person sees. So a person has to compare the digits.
  for (const a of currentAccounts) if (!a.source.verified || scans.some((d) => d.covered && d.doc === a.source.doc)) add("account_read_from_photo", "ask", { account: tell(a.value) }, [a.source]);
  // For a supplier already paid, "no conflict" also needs code's own sight of the saved account, on every paper that may be the invoice.
  const sorted = of("opened"), isInvoice = (doc: string) => sorted.some((o) => o.doc === doc && o.role === "invoice");
  if (docs.length && docs.every((d) => sorted.some((o) => o.doc === d.id)) && !sorted.some((o) => o.role === "invoice")) add("no_invoice", "ask", {});
  if (book && scans.length) {
    const known = { account: book.accounts.map((k) => tell(k.account)).join(", ") }, invoices = scans.filter((d) => d.invoice || isInvoice(d.doc));
    for (const d of invoices) if ((!savedOn(d.doc) || d.covered) && !currentAccounts.some((a) => a.source.doc === d.doc && (!saved(a.value) || !a.source.verified || d.covered))) add("account_not_seen", "ask", known);
    if (!invoices.length && !scans.some((d) => savedOn(d.doc))) add("account_not_seen", "ask", known);
  }

  // 2. Who gets it
  // Without a supplier record, the payee has to match every name on the invoice's own letterhead.
  // "Every", not "any": otherwise a second name slipped into a document could excuse the wrong payee.
  const letterhead = [...get("supplier_name"), ...get("supplier_name_zh")].filter((f) => f.role === "invoice").map((f) => f.value);
  const trusted = book ? [book.name, ...book.aliases, ...book.accounts.map((a) => a.payee), ...(company && sameCompany(company, book) ? [company.name ?? "", company.name_zh ?? ""] : [])].filter(Boolean) : [];
  for (const p of get("payee_name").filter(now)) {
    const pool = trusted.length ? trusted : letterhead;
    const key = nameKey(p.value);
    if (!key || !pool.length) continue;
    const sameScript = pool.filter((n) => hasHan(n) === hasHan(p.value));
    if (sameScript.length && (trusted.length ? sameScript.some((n) => nameKey(n) === key) : sameScript.every((n) => nameKey(n) === key))) continue;
    if (sameScript.length === 0) add("payee_other_script", "ask", { payee: p.value, supplier: pool[0] ?? "" }, [p.source]);
    else add("payee_name_differs", "hold", { payee: p.value, supplier: sameScript.find((n) => nameKey(n) !== key)! }, [p.source]);
  }
  if (book) {
    // The order is the buyer's own paper, so a name on it is not the seller speaking.
    for (const s of get("supplier_name").filter((f) => now(f) && f.role !== "order")) {
      const same = trusted.filter((n) => hasHan(n) === hasHan(s.value));
      if (same.length && !same.some((n) => nameKey(n) === nameKey(s.value))) add("supplier_name_differs", "ask", { name: s.value, saved: book.name }, [s.source]);
    }
  }

  // 3. The bank
  const home = book?.country ?? countryCode(get("supplier_country")[0]?.value ?? "") ?? null;
  const inBook = (a?: Of<"fact">) => !!a && !!book?.accounts.some((k) => sameAccount(k.account, a.value));
  const accountIsKnown = currentAccounts.length > 0 && currentAccounts.every(inBook);
  const places: { code: string; source: Source }[] = [];
  for (const f of get("payee_swift").filter(now)) {
    const code = swiftCountry(f.value);
    if (code) places.push({ code, source: f.source });
    else add("swift_invalid", "ask", { swift: f.value }, [f.source]);
  }
  for (const f of get("payee_bank_country").filter(now)) {
    const code = countryCode(f.value);
    if (code) places.push({ code, source: f.source });
  }
  const codes = [...new Set(places.map((p) => p.code))];
  if (codes.length > 1) add("bank_country_unclear", "ask", { list: codes.sort().join(", ") }, places.map((p) => p.source));
  if (home && !accountIsKnown) {
    for (const p of places) {
      if (p.code === home) continue;
      const usualPair = ["CN", "HK", "MO"].includes(p.code) && ["CN", "HK", "MO"].includes(home);
      add(usualPair ? "bank_across_border" : "bank_in_third_country", usualPair ? "note" : "hold", { bank: p.code, home }, [p.source]);
    }
  }
  // The saved number at a bank somewhere else is another account. A call that reads out the digits can't settle that.
  if (book && accountIsKnown) {
    const known = book.accounts.filter((k) => currentAccounts.some((a) => sameAccount(k.account, a.value))), savedAt = known.map((k) => swiftCountry(k.swift ?? "") ?? countryCode(k.bank)).filter((x): x is string => !!x);
    const near = (x: string) => ["CN", "HK", "MO"].includes(x), expected = savedAt.length ? savedAt : home ? [home] : [];
    for (const p of places) {
      if (!expected.length || expected.includes(p.code)) continue;
      if (near(p.code) && expected.some(near)) add("bank_across_border", "note", { bank: p.code, home: expected[0]! }, [p.source]);
      else add("bank_moved", savedAt.length && p.source.verified ? "hold" : "ask", // a bank code read off a photo is the model's word alone
        { bank: p.code, home: expected[0]! }, [p.source]);
    }
  }
  // Two banks in one country: the first four letters of the bank code name the bank.
  if (book && accountIsKnown) {
    const banks = book.accounts.filter((k) => currentAccounts.some((a) => sameAccount(k.account, a.value))).map((k) => k.swift ?? "").filter(swiftCountry), house = (x: string) => accountKey(x).slice(0, 4);
    for (const f of get("payee_swift").filter(now)) if (banks.length && swiftCountry(f.value) && !banks.some((b) => house(b) === house(f.value)) && banks.some((b) => swiftCountry(b) === swiftCountry(f.value)))
      add("bank_differs", f.source.verified ? "hold" : "ask", { bank: f.value, home: banks[0]! }, [f.source]);
  }
  for (const b of of("bank")) {
    if (b.status === "not_on_register" && codes.includes("HK")) add("bank_not_licensed", "hold", { bank: b.query }, get("payee_bank").map((f) => f.source));
    if (b.status === "unavailable") add("bank_register_down", "ask", { bank: b.query });
    if (b.status === "licensed" && b.alerts > 0) add("bank_name_abused", "note", { bank: b.name ?? b.query, n: String(b.alerts) });
  }

  // 4. The company
  const invoiceDate = parseDate(get("invoice_date").filter(now)[0]?.value ?? "");
  const regNos = get("supplier_reg_no").map((f) => accountKey(f.value).slice(0, 8));
  for (const c of companies) {
    if (c.status === "found") {
      const names = [...letterhead, ...(book ? [book.name] : [])];
      const byNumber = regNos.includes(accountKey(c.query).slice(0, 8));
      const registered = (n: string) => (hasHan(n) ? c.name_zh : c.name) || null;
      const match = names.some((n) => nameKey(n) === nameKey(registered(n) ?? ""));
      const stranger = names.find((n) => registered(n) && nameKey(n) !== nameKey(registered(n)!));
      if (byNumber && stranger) add("reg_no_other_company", "hold", { found: registered(stranger)!, supplier: stranger }, get("supplier_reg_no").map((f) => f.source));
      if (match && c.incorporated) {
        const born = parseDate(c.incorporated);
        if (born && invoiceDate && invoiceDate.getTime() - born.getTime() < 365 * 864e5) add("company_very_new", "ask", { date: c.incorporated }, []);
      }
    }
    if (c.status === "unavailable") add("company_register_down", "ask", { name: c.query });
  }
  if (!company && companies.some((c) => c.status === "not_found") && home === "HK") {
    add("company_not_found", "ask", { name: companies.find((c) => c.status === "not_found")!.query }, get("supplier_name").map((f) => f.source));
  }

  // 5. Who is writing
  const domains = get("supplier_email").filter(now).map((f) => ({ d: emailDomain(f.value), s: f.source })).filter((x): x is { d: string; s: Source } => !!x.d);
  const knownDomains = book ? book.emails.map((e) => emailDomain(e)).filter((x): x is string => !!x) : [];
  const compareTo = (x: { d: string; s: Source }, refs: string[]) => {
    const rel = refs.map((r) => compareDomains(x.d, r));
    if (rel.includes("same") || !rel.length) return;
    const i = rel.indexOf("lookalike");
    if (i >= 0) add("email_lookalike", "hold", { seen: x.d, saved: refs[i]! }, [x.s]);
    else add("email_differs", "ask", { seen: x.d, saved: refs[0]! }, [x.s]);
  };
  if (knownDomains.length) domains.forEach((x) => compareTo(x, knownDomains));
  else domains.slice(1).forEach((x) => compareTo(x, [domains[0]!.d]));

  // Code reads the printed addresses too, so an imitation the model left out still shows.
  for (const d of scans) for (const seen of d.emails ?? []) {
    const i = knownDomains.some((k) => compareDomains(seen, k) === "same") ? -1 : knownDomains.findIndex((k) => compareDomains(seen, k) === "lookalike");
    if (i >= 0) add("email_lookalike", "hold", { seen, saved: knownDomains[i]! }, [{ doc: d.doc, page: 1, quote: seen, verified: true }]);
  }

  // 6. The sums
  const items = of("items");
  if (items.some((t) => t.role === "invoice" && !t.items.length)) add("field_missing", "ask", { field: "items" });
  for (const t of items) {
    if (t.unprinted?.length) add("number_not_printed", "ask", { list: t.unprinted.join(", ") }, []);
    for (const it of t.items) {
      if (Math.abs(it.qty * it.unit_price - it.amount) > Math.max(CENT, it.qty * 0.005)) {
        add("line_sum_wrong", "ask", { item: it.description, stated: money(it.amount), real: money(it.qty * it.unit_price) }, [{ doc: t.doc, page: 1, quote: it.description, verified: true }]);
      }
    }
    const sum = t.items.reduce((s, i) => s + i.amount, 0);
    if (t.items.length && Math.abs(sum - t.total) > Math.max(CENT, t.items.length * 0.01)) add("total_wrong", "ask", { stated: money(t.total), real: money(sum) }, []);
  }
  // The total stated as a fact and the total of the list are two readings of one number.
  for (const f of get("total").filter((x) => x.role === "invoice")) for (const t of items) {
    const n = toNumber(f.value);
    if (t.doc === f.source.doc && t.items.length && n !== null && Math.abs(n - t.total) > CENT) add("total_wrong", "ask", { stated: money(n), real: money(t.total) }, [f.source]);
  }
  // Every list counts, not the last one: a second, nicer list can't take back what the first one showed.
  const invoices = items.filter((t) => t.role === "invoice"), invoice = invoices.at(-1);
  for (const order of items.filter((t) => t.role === "order")) for (const invoice of invoices) {
    let explained = false;
    for (const it of invoice.items) {
      const twin = bestMatch(it, order.items);
      if (!twin) { explained = true; add("item_not_ordered", "ask", { item: it.description, amount: money(it.amount) }, [quoteOf(invoice.doc, it)]); continue; }
      if (Math.abs(twin.unit_price - it.unit_price) > CENT) { explained = true; add("price_differs", "ask", { item: it.description, ordered: money(twin.unit_price), billed: money(it.unit_price) }, [quoteOf(invoice.doc, it), quoteOf(order.doc, twin)]); }
      if (twin.qty !== it.qty) { explained = true; add("quantity_differs", "ask", { item: it.description, ordered: String(twin.qty), billed: String(it.qty) }, [quoteOf(invoice.doc, it), quoteOf(order.doc, twin)]); }
    }
    if (!explained && !findings.some((f) => f.id === "line_sum_wrong" || f.id === "total_wrong") && Math.abs(order.total - invoice.total) > CENT) add("total_differs", "ask", { ordered: money(order.total), billed: money(invoice.total) }, []);
  }
  const cur = [...new Set(get("currency").filter(now).map((f) => currencyKey(f.value)))];
  if (cur.length > 1) add("currency_differs", "ask", { list: cur.join(", ") }, get("currency").map((f) => f.source));

  const inOrder = get("deposit_percent").filter((f) => f.role === "order");
  const agreed = (inOrder.length ? inOrder : get("deposit_percent").filter((f) => f.role === "message")).map((f) => toNumber(f.value)).filter((n): n is number => n !== null && n > 0 && n <= 100);
  const billedShare = get("deposit_percent").filter((f) => f.role === "invoice");
  const total = invoice?.total ?? toNumber(get("total").filter((f) => f.role === "invoice")[0]?.value ?? "");
  const due = get("amount_due_now").filter((f) => f.role === "invoice")[0];
  if (agreed.length) {
    const stage = get("payment_stage").filter((f) => f.role === "invoice")[0]?.value.toLowerCase();
    const near = (share: number, p: number) => Math.abs(share - p) < 1;
    const ok = (share: number) => agreed.some((p) => (stage === "balance" ? near(share, 100 - p) : stage ? near(share, p) : near(share, p) || near(share, 100 - p)));
    const dueN = due ? toNumber(due.value) : null;
    const share = dueN !== null && total ? (dueN / total) * 100 : toNumber(billedShare[0]?.value ?? "");
    if (share !== null && !ok(share)) add("deposit_differs", "ask", { agreed: String(agreed[0]), billed: String(Math.round(share)) }, [...(due ? [due.source] : billedShare.map((f) => f.source))]);
  }

  if (book) for (const n of get("invoice_no").filter((f) => f.role === "invoice")) {
    if (book.paid_invoices.some((p) => accountKey(p) === accountKey(n.value))) add("already_paid", "hold", { no: n.value }, [n.source]);
  }

  // 7. What the reader noticed
  const weight: Record<string, Severity> = { bank_change: "hold", avoid_calling: "hold", text_aimed_at_checker: "hold", personal_account: "hold", pressure: "ask", document_altered: "ask", other: "note" };
  for (const c of of("concern")) {
    // "other" that points at the same words as something code already found adds nothing.
    if (c.type === "other" && findings.some((f) => f.severity !== "note" && f.evidence.some((e) => e.doc === c.source.doc && overlaps(e.quote, c.source.quote)))) continue;
    const twin = findings.find((f) => f.id === c.type);
    if (twin) twin.evidence.push(c.source); else add(c.type, weight[c.type] ?? "ask", { why: c.why, quote: c.source.quote }, [c.source]);
  }
  for (const h of of("hidden_text")) add("hidden_text", "hold", { text: h.source.quote }, [h.source]);

  // 8. A person's call. The last one counts, so a mistyped digit can be put right; the earlier ones stay in view.
  const calls = of("call").reverse(), target = currentAccounts.length ? currentAccounts : accounts;
  const last8 = (x: string) => x.replace(/\D/g, "").slice(-8), savedPhone = last8(book?.phone ?? "");
  const printed = new Set([...scans.flatMap((d) => d.phones), ...get("supplier_phone").flatMap((f) => tails(f.value))]);
  calls.forEach((call, i) => {
    const heard = accountKey(call.last4), some = target.length > 0, tail = some && target.every((a) => last4(a.value) === heard);
    const ends = tail || (some && target.every((a) => sameAccount(a.value, call.last4)));
    const read = (tail && !whole) || (some && target.every((a) => (coded.some((c) => exactly(c.value, a.value)) ? exactly : sameAccount)(a.value, call.last4)));
    if (!read && !(ends && whole)) { add("call_digits_differ", i ? "note" : "hold", { last4: call.last4 }); return; }
    if (i) return;
    if (!read) { add("call_too_short", "ask", { last4: last4(call.last4) }); return; }
    // The saved number is the best one. Without it, any full number will do that is not printed on the documents: that one may be the thief's.
    const dialled = tails(call.phone), good = savedPhone ? last8(call.phone) === savedPhone : dialled.length > 0 && !dialled.some((n) => printed.has(n));
    if (!good) { add("call_wrong_number", "ask", { phone: call.phone || "?" }); return; }
    for (const f of findings) if (CALL_SETTLES.has(f.id) && f.severity !== "note" && (call.compared || !NEEDS_EYES.has(f.id)) && (f.id !== "bank_code_added" || exactly(f.params.new!, call.last4))) f.settled = `${call.by}, ${call.at.slice(0, 10)}, ${call.phone}`;
  });

  // 9. Has everything been looked at?
  const todo: string[] = [];
  const opened = new Set(of("opened").map((o) => o.doc));
  for (const d of docs) if (!opened.has(d.id)) todo.push(`Open ${d.id} (${d.name}).`);
  const absent = new Set(of("absent").map((a) => a.field));
  const need: Field[] = ["supplier_name", "payee_name", "payee_account", "total", "supplier_country"];
  for (const f of need) if (!get(f).length) absent.has(f) ? add("field_missing", "ask", { field: f }) : todo.push(`Record ${f} with record_facts, or say it is missing with mark_absent.`);
  if (get("payee_bank").length && !codes.length && !["payee_swift", "payee_bank_country"].some((f) => absent.has(f as Field))) todo.push("Record payee_swift or payee_bank_country, to show where the bank is.");
  if (!books.length) todo.push("Look the supplier up in the buyer's book with check_supplier_book.");
  for (const role of ["invoice", "order"] as const) {
    const has = of("opened").some((o) => o.role === role);
    if (has && !items.some((i) => i.role === role)) todo.push(`Record the line items of the ${role} with record_items.`);
  }
  const homeSeen = countryCode(get("supplier_country")[0]?.value ?? "") ?? home;
  if (homeSeen === "HK" && !companies.length) todo.push("The supplier says it is in Hong Kong: check_hk_company by registration number if one is shown, otherwise by name.");
  if (codes.includes("HK") && get("payee_bank").length && !of("bank").length) todo.push("The bank is in Hong Kong: check_hk_bank.");
  if (!book && books.length && scans.some((d) => !d.text || d.covered) && !get("supplier_phone").length && !absent.has("supplier_phone")) todo.push("Code can't read every paper: record supplier_phone, or say it is missing with mark_absent, so a call to a printed number is not taken as proof.");
  if (due && !get("payment_stage").length) absent.has("payment_stage") || todo.push("Record payment_stage: is the amount due now a deposit, the balance, or the full price?");
  for (const f of findings) if (f.id === "account_not_explained" && !get("other_account").some((o) => sameAccount(o.value, f.evidence[0]?.quote ?? ""))) todo.push(`${f.evidence[0]?.doc} shows an account number ending ${f.params["account"]!.slice(-4)} that you have not recorded. Record it as payee_account, or as other_account if it isn't where the money goes.`);

  const order3: Severity[] = ["hold", "ask", "note"];
  findings.sort((a, b) => Number(!!a.settled) - Number(!!b.settled) || order3.indexOf(a.severity) - order3.indexOf(b.severity));
  const open = findings.filter((f) => !f.settled);
  let verdict: Verdict = "clear";
  if (open.some((f) => f.severity === "hold")) verdict = "hold";
  else if (todo.length) verdict = "incomplete";
  else if (open.some((f) => f.severity === "ask")) verdict = "ask";
  return { verdict, findings, todo, ...(whole ? { whole } : {}) };
}

function sameCompany(c: Of<"company">, b: SupplierRecord): boolean {
  return [b.name, ...b.aliases].some((n) => nameKey(n) === nameKey(c.name ?? "") || nameKey(n) === nameKey(c.name_zh ?? ""));
}
const overlaps = (a: string, b: string) => { const x = squash(a), y = squash(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };
const quoteOf = (doc: string, it: LineItem): Source => ({ doc, page: 1, quote: it.description, verified: true });

function currencyKey(raw: string): string {
  const s = raw.toUpperCase();
  if (/HK/.test(s)) return "HKD";
  if (/US|\$/.test(s)) return "USD";
  if (/CN|RMB|¥|人民/.test(s)) return "CNY";
  if (/KE|KSH/.test(s)) return "KES";
  return s.replace(/[^A-Z]/g, "").slice(0, 3);
}

function bestMatch(it: LineItem, pool: LineItem[]): LineItem | null {
  const words = (s: string) => new Set(s.normalize("NFKC").toUpperCase().match(/[A-Z0-9]+|\p{Script=Han}/gu) ?? []);
  const a = words(it.description);
  let best: LineItem | null = null, score = 0;
  for (const p of pool) {
    const b = words(p.description);
    const both = [...a].filter((w) => b.has(w)).length;
    const s = both / Math.max(1, Math.min(a.size, b.size));
    if (s > score) { score = s; best = p; }
  }
  return score >= 0.5 ? best : null;
}
