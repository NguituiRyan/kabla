// Shared by the agent, the server, the tests and the web page. No imports, no side effects.

export type DocKind = "pdf" | "image" | "text";

export interface DocMeta {
  id: string;
  name: string;
  kind: DocKind;
  /** Text layer per page. Empty strings for images. */
  pages: string[];
}

export interface Source {
  doc: string;
  page: number;
  quote: string;
  /** true when code found the quote in the document's own text. Images can't be checked this way. */
  verified: boolean;
}

export const FIELDS = [
  "supplier_name", "supplier_name_zh", "supplier_reg_no", "supplier_country", "supplier_email", "supplier_phone",
  "payee_name", "payee_account", "payee_bank", "payee_swift", "payee_bank_country",
  "invoice_no", "invoice_date", "currency", "total", "amount_due_now", "payment_stage", "deposit_percent", "other_account",
] as const;
export type Field = (typeof FIELDS)[number];

export type DocRole = "invoice" | "order" | "message" | "earlier_invoice" | "other";

export const CONCERNS = [
  "bank_change", "avoid_calling", "text_aimed_at_checker", "personal_account", "pressure", "document_altered", "other",
] as const;
export type ConcernType = (typeof CONCERNS)[number];

export interface LineItem { description: string; qty: number; unit_price: number; amount: number }

export interface SupplierRecord {
  name: string;
  aliases: string[];
  country: string;
  /** confirmed: the day of the phone call, empty when nobody has called. */
  accounts: { account: string; bank: string; payee: string; confirmed: string; swift?: string }[];
  phone: string;
  emails: string[];
  paid_invoices: string[];
}

/** Everything the decision can see. Entries are only ever added, never changed or removed. */
export type Entry =
  | { kind: "opened"; doc: string; role: DocRole }
  | { kind: "fact"; field: Field; value: string; role: DocRole; source: Source }
  | { kind: "absent"; field: Field; doc: string; why: string }
  /** unprinted: numbers that code did not find on the paper. */
  | { kind: "items"; doc: string; role: DocRole; items: LineItem[]; total: number; unprinted?: number[] }
  | { kind: "concern"; type: ConcernType; why: string; source: Source }
  | { kind: "hidden_text"; source: Source }
  | { kind: "stray_account"; value: string; source: Source }
  /** Written by code before the model starts. text: it can read the paper. invoice: a PDF that calls itself an invoice, or a paper it can't read. */
  | { kind: "scan"; doc: string; text: boolean; invoice: boolean; phones: string[]; emails?: string[]; covered?: boolean }
  | { kind: "book"; query: string; record: SupplierRecord | null }
  | { kind: "company"; query: string; status: "found" | "not_found" | "unavailable"; name?: string; name_zh?: string; reg_no?: string; incorporated?: string; register: "live" | "test" }
  | { kind: "bank"; query: string; status: "licensed" | "not_on_register" | "unavailable" | "not_hong_kong"; name?: string; alerts: number; register: "live" | "test" | "none" }
  /** last4: what the supplier read out, four digits or the whole number. compared: the caller also held it against the paper. */
  | { kind: "call"; phone: string; from_book: boolean; last4: string; by: string; at: string; compared?: boolean };

export type Severity = "hold" | "ask" | "note";
export type Verdict = "hold" | "ask" | "clear" | "incomplete";

export interface Finding {
  id: string;
  severity: Severity;
  params: Record<string, string>;
  evidence: Source[];
  /** Set when a person's call to a known number settled this finding. */
  settled?: string;
}

export interface Decision {
  verdict: Verdict; findings: Finding[]; todo: string[];
  /** Two different accounts end in the same four digits, so a call has to read out the whole number. */
  whole?: boolean;
}
