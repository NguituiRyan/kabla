import type { DocMeta, DocRole, Entry, Field, Source, SupplierRecord } from "../src/engine/types.ts";

export const DOCS: DocMeta[] = [
  { id: "d1", name: "order.pdf", kind: "pdf", pages: [""] }, { id: "d2", name: "invoice.pdf", kind: "pdf", pages: [""] }, { id: "d3", name: "chat.txt", kind: "text", pages: [""] },
];
export const src = (doc = "d2", quote = "q", verified = true): Source => ({ doc, page: 1, quote, verified });
const DOC_OF: Record<DocRole, string> = { order: "d1", invoice: "d2", message: "d3", earlier_invoice: "d3", other: "d3" };
export const fact = (field: Field, value: string, role: DocRole = "invoice", verified = true): Entry => ({ kind: "fact", field, value, role, source: src(DOC_OF[role], value, verified) });
export const BOOK: SupplierRecord = {
  name: "Lantau Bright Lighting Limited", aliases: ["嶼光照明有限公司"], country: "HK",
  accounts: [{ account: "012-447-118836", bank: "Harbour Crest Bank (Hong Kong) Limited", payee: "Lantau Bright Lighting Limited", confirmed: "2026-06-11" }],
  phone: "+852 0100 2231", emails: ["sales@lantaubright.example"], paid_invoices: ["LA-2514"],
};
const lines = [{ description: "LED panel", qty: 300, unit_price: 11.4, amount: 3420 }, { description: "Exit sign", qty: 80, unit_price: 9.2, amount: 736 }];

/** A complete, clean set of evidence. Options change one thing at a time. */
export function good(o: Partial<Record<Field, string>> & { book?: SupplierRecord | null } = {}): Entry[] {
  const v = (f: Field, d: string) => o[f] ?? d;
  return [
    { kind: "opened", doc: "d1", role: "order" }, { kind: "opened", doc: "d2", role: "invoice" }, { kind: "opened", doc: "d3", role: "message" },
    fact("supplier_name", v("supplier_name", BOOK.name)), fact("supplier_country", v("supplier_country", "Hong Kong")), fact("supplier_reg_no", v("supplier_reg_no", "99000011")),
    fact("supplier_email", v("supplier_email", "sales@lantaubright.example")), fact("payee_name", v("payee_name", BOOK.name)), fact("payee_account", v("payee_account", "012-447-118836")),
    fact("payee_bank", v("payee_bank", "Harbour Crest Bank (Hong Kong) Limited")), fact("payee_swift", v("payee_swift", "HCBKHKHH")), fact("payee_bank_country", v("payee_bank_country", "Hong Kong")),
    fact("invoice_no", v("invoice_no", "LA-3051")), fact("invoice_date", v("invoice_date", "2026-12-14")), fact("currency", "USD"), fact("currency", "USD", "order"),
    fact("total", v("total", "4,156.00")), fact("amount_due_now", v("amount_due_now", "1,246.80")), fact("payment_stage", v("payment_stage", "deposit")), fact("deposit_percent", "30", "order"),
    { kind: "items", doc: "d1", role: "order", items: structuredClone(lines), total: 4156 }, { kind: "items", doc: "d2", role: "invoice", items: structuredClone(lines), total: 4156 },
    { kind: "book", query: BOOK.name, record: o.book === undefined ? BOOK : o.book },
    { kind: "company", query: v("supplier_reg_no", "99000011"), status: "found", name: "LANTAU BRIGHT LIGHTING LIMITED", name_zh: "嶼光照明有限公司", reg_no: "99000011", incorporated: "12-03-2014", register: "test" },
    { kind: "bank", query: "Harbour Crest Bank (Hong Kong) Limited", status: "licensed", name: "Harbour Crest Bank (Hong Kong) Limited", alerts: 0, register: "test" },
  ];
}
