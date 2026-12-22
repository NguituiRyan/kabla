// Reads files into text pages, checks quotes against them, and finds text a person can't see.
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { DocKind, DocMeta, Source } from "./engine/types.ts";
import { accountKey, squash } from "./engine/normalise.ts";

export interface Doc extends DocMeta {
  mime: "application/pdf" | "image/jpeg" | "image/png" | "text/plain";
  data: Uint8Array;
  hidden: { page: number; text: string }[];
  /** A PDF with a picture in it. The picture may hold words that the text layer doesn't. */
  pictures?: boolean;
}

const TYPES: Record<string, { kind: DocKind; mime: Doc["mime"] }> = {
  ".pdf": { kind: "pdf", mime: "application/pdf" },
  ".jpg": { kind: "image", mime: "image/jpeg" }, ".jpeg": { kind: "image", mime: "image/jpeg" }, ".png": { kind: "image", mime: "image/png" },
  ".txt": { kind: "text", mime: "text/plain" }, ".eml": { kind: "text", mime: "text/plain" }, ".md": { kind: "text", mime: "text/plain" },
};
export const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_PAGES = 12;

export async function loadDoc(id: string, name: string, data: Uint8Array): Promise<Doc> {
  const t = TYPES[extname(name).toLowerCase()];
  if (!t) throw new Error(`${name}: use a PDF, a JPG or PNG photo, or a text file.`);
  if (data.byteLength > MAX_BYTES) throw new Error(`${name} is over 8 MB.`);
  if (!data.byteLength) throw new Error(`${name} is empty.`);
  const doc: Doc = { id, name, ...t, data, pages: [""], hidden: [] };
  if (t.kind === "text") doc.pages = [new TextDecoder().decode(data)];
  if (t.kind === "pdf") Object.assign(doc, await readPdf(name, data));
  return doc;
}

export async function loadDocFile(id: string, path: string): Promise<Doc> {
  return loadDoc(id, basename(path), new Uint8Array(await readFile(path)));
}

async function readPdf(name: string, data: Uint8Array): Promise<Pick<Doc, "pages" | "hidden" | "pictures">> {
  const task = getDocument({ data: data.slice(), verbosity: 0, useSystemFonts: false, isEvalSupported: false } as Parameters<typeof getDocument>[0]);
  let pdf;
  try { pdf = await task.promise; } catch { throw new Error(`${name} could not be opened as a PDF.`); }
  if (pdf.numPages > MAX_PAGES) throw new Error(`${name} has ${pdf.numPages} pages. The limit is ${MAX_PAGES}.`);
  const pages: string[] = [], hidden: Doc["hidden"] = []; let pictures = false;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let text = "", tiny = "";
    for (const it of content.items) {
      if (!("str" in it)) continue;
      text += it.str + (it.hasEOL ? "\n" : " ");
      const size = Math.hypot(it.transform[2], it.transform[3]);
      if (size > 0 && size < 4) tiny += it.str + (it.hasEOL ? " " : "");
    }
    pages.push(text);
    if (tiny.trim().length >= 25) hidden.push({ page: p, text: tidy(tiny) });
    const ops = await page.getOperatorList();
    pictures ||= ops.fnArray.some((f: number) => f === OPS.paintImageXObject || f === OPS.paintInlineImageXObject);
    const pale = paleText(ops);
    if (pale.length >= 40 && !hidden.some((h) => h.page === p)) hidden.push({ page: p, text: tidy(pale) });
  }
  await task.destroy();
  return { pages, hidden, pictures };
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 300);

/** Text drawn in white or close to it. Short runs are normal (white headings on a dark band), long ones are not. */
function paleText({ fnArray, argsArray }: { fnArray: number[]; argsArray: any[] }): string {
  let pale = false, out = "", run = "";
  const stack: boolean[] = [];
  const flush = () => { if (run.trim().length >= 40) out += run + " "; run = ""; };
  fnArray.forEach((fn, i) => {
    if (fn === OPS.save) stack.push(pale);
    else if (fn === OPS.restore) pale = stack.pop() ?? false;
    else if (fn === OPS.setFillRGBColor) {
      const a = argsArray[i];
      const hex = typeof a[0] === "string" ? a[0] : "#" + [...a].slice(0, 3).map((v: number) => Math.round(v).toString(16).padStart(2, "0")).join("");
      const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
      const was = pale;
      pale = rgb.every((v) => v >= 245);
      if (was && !pale) flush();
    } else if (fn === OPS.showText) {
      const s = (argsArray[i][0] as any[]).map((g) => (typeof g === "object" && g?.unicode) || "").join("");
      if (pale) run += s; else flush();
    }
  });
  flush();
  return out;
}

/** Is this quote really in the document? Photos have no text to check, so they come back unverified. */
export function checkQuote(doc: DocMeta, page: number, quote: string): { source: Source | null; why?: string } {
  const q = squash(quote);
  if (!q) return { source: null, why: "The quote is empty." };
  if (doc.kind === "image" || doc.pages.every((p) => !p.trim())) return { source: { doc: doc.id, page: 1, quote, verified: false } };
  const at = doc.pages.findIndex((p, i) => i + 1 === page && squash(p).includes(q));
  const any = at >= 0 ? at : doc.pages.findIndex((p) => squash(p).includes(q));
  if (any < 0) return { source: null, why: `"${quote.slice(0, 60)}" is not in ${doc.id}. Copy a shorter piece exactly as printed.` };
  return { source: { doc: doc.id, page: any + 1, quote, verified: true } };
}

/** A number after a label, on the same line or under it. */
const LABEL = /(?:a\/c|\bacct?\b|account|iban|beneficiary\s+no|[賬账帳]\s*[戶户]?\s*[號号]|[戶户]\s*口)[^\d]{0,60}((?:[A-Z]{2}\d{2}[ -]?)?\d(?:[ .-]?\d){7,25})(?!\d|[,:]\d)/giu;
/** Numbers with the shape of a Hong Kong account or an IBAN count even without a label. */
const SHAPE = /(?<![\d-])(0\d{2}[ -]\d{3}[ -]\d{6,9}(?:-\d{3})?|[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){3,7}(?:[ -]?[A-Z0-9]{1,3})?)(?![\d-])/gu;
/** Nine digits or more in one run count whatever stands around them. */
const RUN = /(?<![\d.,/A-Z-])(\d(?:-?\d){8,25})(?!\d|[.,:]\d|[/-])/gu;
/** Long numbers that are something else: a phone with its country code, a date, a customs code or a registration number. */
const ELSE = /\+[1-9][\d ()-]{6,}\d|\b20\d{2}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?|(?:\btel\b|\bphone|\bmobile|\bfax|whatsapp|registration|\bhs\s*code|container|tracking|電話|电话|手機|手机|登記|登记|統一社會信用代碼|统一社会信用代码)(?:(?!a\/c|acct?\b|account|iban|[戶户帳账賬])[^\d\n]){0,25}\d[\d ()-]{5,}\d/giu;
const blank = (s: string) => s.replace(ELSE, (m) => m.replace(/\d/g, " "));
/** Typographic dashes and full-width digits, so a number can't slip past because of its font. */
const plain = (s: string) => s.normalize("NFKC").replace(/[\u00ad\u2010-\u2015\u2212]/g, "-").replace(/\u00a0/g, " ");

/** The whole number, when an account was copied only in part. */
export function wholeAccount(doc: DocMeta, value: string): string | null {
  const v = accountKey(value);
  if (v.length >= 9) return null;
  return strayAccounts(doc).find((s) => accountKey(s.value).length > v.length && accountKey(s.value).includes(v))?.value ?? null;
}

/** Account numbers found by code. A second pair of eyes that doesn't depend on the model. */
export function strayAccounts(doc: DocMeta): { value: string; source: Source }[] {
  const out: { value: string; source: Source }[] = [];
  doc.pages.forEach((raw, i) => {
    const text = blank(plain(raw));
    for (const re of [SHAPE, LABEL, RUN]) for (const m of text.matchAll(re)) {
      const value = m[1]!.trim();
      if (!out.some((o) => accountKey(o.value).includes(accountKey(value)))) out.push({ value, source: { doc: doc.id, page: i + 1, quote: value, verified: true } });
    }
  });
  return out;
}

const INVOICE = /invoice|payment\s+request|[發发]\s*票/iu;
const PHONE = /\+?\d[\d ()-]{6,}\d/g;
/** What code can tell about a paper before the model sees it: can it read the text, does it call itself an invoice, which phone numbers are printed on it. */
export function scan(doc: DocMeta): { text: boolean; invoice: boolean; phones: string[] } {
  const all = plain(doc.pages.join("\n")), text = doc.kind !== "image" && all.replace(/\s/g, "").length >= 20;
  return { text, invoice: doc.kind !== "text" && (!text || INVOICE.test(all)), phones: [...new Set((all.match(PHONE) ?? []).map((p) => p.replace(/\D/g, "").slice(-8)))] };
}
