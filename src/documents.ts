// Reads files into text pages, checks quotes against them, and finds text a person can't see.
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { DocKind, DocMeta, Source } from "./engine/types.ts";
import { accountKey, emailDomain, squash, tails } from "./engine/normalise.ts";

export interface Doc extends DocMeta {
  mime: "application/pdf" | "image/jpeg" | "image/png" | "text/plain";
  data: Uint8Array;
  hidden: { page: number; text: string }[];
  /** A PDF with a picture in it. The picture may hold words that the text layer doesn't. */
  pictures?: boolean;
  /** The text code reads may not be what a person sees: something lies over it, or a picture could hold the bank details. */
  covered?: boolean;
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

async function readPdf(name: string, data: Uint8Array): Promise<Pick<Doc, "pages" | "hidden" | "pictures" | "covered">> {
  const task = getDocument({ data: data.slice(), verbosity: 0, useSystemFonts: false, isEvalSupported: false } as Parameters<typeof getDocument>[0]);
  let pdf;
  try { pdf = await task.promise; } catch { throw new Error(`${name} could not be opened as a PDF.`); }
  if (pdf.numPages > MAX_PAGES) throw new Error(`${name} has ${pdf.numPages} pages. The limit is ${MAX_PAGES}.`);
  const pages: string[] = [], hidden: Doc["hidden"] = []; let pictures = false, covered = false;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    let text = "";
    for (const it of (await page.getTextContent()).items) if ("str" in it) text += it.str + (it.hasEOL ? "\n" : " ");
    pages.push(text);
    const look = lookAt(await page.getOperatorList(), page.view as Box);
    pictures ||= look.pictures; covered ||= look.covered;
    if (look.unseen.replace(/\s/g, "").length >= 4) hidden.push({ page: p, text: tidy(look.unseen) });
  }
  await task.destroy();
  return { pages, hidden, pictures, covered };
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 300);

type Box = [number, number, number, number];
type Matrix = [number, number, number, number, number, number];
const ONE: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const place = (m: Matrix, [x0, y0, x1, y1]: Box): Box => {
  const x = [], y = [];
  for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] as const) { x.push(px * m[0] + py * m[2] + m[4]); y.push(px * m[1] + py * m[3] + m[5]); }
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
};

/**
 * Follows the page's drawing steps in order, the way a person's eye gets the result.
 * unseen: words in white on nothing darker, or too small to read.
 * covered: the text code reads may not be what a person sees, because a picture or a shape lies over a number,
 * a picture is big or long enough to hold bank details, or the text itself is invisible.
 */
function lookAt({ fnArray, argsArray }: { fnArray: number[]; argsArray: any[] }, view: Box): { unseen: string; covered: boolean; pictures: boolean } {
  let now = { at: ONE, pale: false, size: 0, mode: 0, lead: 0 }, line = ONE, pen = ONE, unseen = "", covered = false, pictures = false;
  const stack: (typeof now)[] = [], backs: Box[] = [], numbers: Box[] = [], sheet = (view[2] - view[0]) * (view[3] - view[1]);
  const hides = (b: Box) => numbers.some((n) => Math.min(b[2], n[2]) - Math.max(b[0], n[0]) > 8 && Math.min(b[3], n[3]) - Math.max(b[1], n[1]) > (n[3] - n[1]) * 0.4);
  const move = (x: number, y: number) => { line = pen = times([1, 0, 0, 1, x, y], line); };
  fnArray.forEach((fn, i) => {
    const a = argsArray[i];
    switch (fn) {
      case OPS.save: stack.push(now); now = { ...now }; break;
      case OPS.restore: case OPS.paintFormXObjectEnd: now = stack.pop() ?? now; break;
      case OPS.transform: now.at = times(a, now.at); break;
      case OPS.paintFormXObjectBegin: stack.push(now); now = { ...now, at: a?.[0] ? times([...a[0]] as Matrix, now.at) : now.at }; break;
      case OPS.setFillRGBColor: {
        const hex = typeof a[0] === "string" ? a[0] : "#" + [...a].slice(0, 3).map((v: number) => Math.round(v).toString(16).padStart(2, "0")).join("");
        now.pale = [1, 3, 5].every((k) => parseInt(hex.slice(k, k + 2), 16) >= 245); break;
      }
      case OPS.setFillColorN: now.pale = false; break;
      case OPS.shadingFill: backs.push(view); break;
      case OPS.constructPath: {
        if (![OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(a[0]) || !a[2]) break;
        const b = place(now.at, [...a[2]] as Box);
        if (hides(b)) covered = true;
        if (!now.pale) backs.push(b);
        break;
      }
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageXObjectRepeat: {
        const b = place(now.at, [0, 0, 1, 1]), w = b[2] - b[0], h = b[3] - b[1];
        pictures = true; backs.push(b);
        if (hides(b) || w * h > sheet * 0.03 || (w > 100 && w > h * 5)) covered = true;
        break;
      }
      case OPS.beginText: line = pen = ONE; break;
      case OPS.setTextMatrix: line = pen = [...(a.length === 1 ? a[0] : a)] as Matrix; break;
      case OPS.setTextRenderingMode: now.mode = a[0]; break;
      case OPS.setFont: now.size = a[1]; break;
      case OPS.setLeading: now.lead = a[0]; break;
      case OPS.moveText: move(a[0], a[1]); break;
      case OPS.setLeadingMoveText: now.lead = -a[1]; move(a[0], a[1]); break;
      case OPS.nextLine: move(0, now.lead > 0 ? -now.lead : now.lead); break;
      case OPS.showText: {
        let words = "", width = 0;
        for (const g of a[0] as any[]) if (typeof g === "number") width -= g / 1000 * now.size; else if (g) { words += g.unicode ?? ""; width += (g.width ?? 500) / 1000 * now.size; }
        const m = times(pen, now.at), b = place(m, [0, -0.2 * now.size, width, 0.8 * now.size]), tall = Math.hypot(m[2], m[3]) * Math.abs(now.size);
        pen = times([1, 0, 0, 1, width, 0], pen);
        if (!words.trim()) break;
        if (now.mode === 3 || now.mode === 7) covered = true;
        else if (tall < 4 || (now.pale && !backs.some((k) => k[0] <= b[0] + 2 && k[2] >= b[0] + 2 && k[1] <= (b[1] + b[3]) / 2 && k[3] >= (b[1] + b[3]) / 2))) unseen += words + " ";
        if (/\d/.test(words)) numbers.push(b);
      }
    }
  });
  return { unseen, covered, pictures };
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

/** Which of these numbers are not printed anywhere in the document? A paper code can't read gives none: a person is asked about it anyway. */
export function notPrinted(doc: DocMeta, values: number[]): number[] {
  const text = doc.pages.join("\n").normalize("NFKC");
  if (doc.kind === "image" || !text.trim()) return [];
  const near = (n: number) => n.toFixed(4), printed = new Set([...text.matchAll(/\d[\d,\u2009\u00a0']*(?:\.\d+)?/g)].map((m) => near(Number(m[0].replace(/[^\d.]/g, "")))));
  return [...new Set(values)].filter((v) => !printed.has(near(Math.abs(v))));
}

/** A number after a label, on the same line or under it. */
const LABEL = /(?:a\/c|\bacct?\b|account|iban|beneficiary\s+no|[賬账帳]\s*[戶户]?\s*[號号]|[戶户]\s*口)[^\d]{0,60}((?:[A-Z]{2}\d{2}[ -]?)?\d(?:[ .-]?\d){7,25})(?!\d|[,:]\d)/giu;
/** Numbers with the shape of a Hong Kong account or an IBAN count even without a label. */
const SHAPE = /(?<![\d-])(0\d{2}[ -]\d{3}[ -]\d{6,9}(?:-\d{3})?|[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){3,7}(?:[ -]?[A-Z0-9]{1,3})?)(?![\d-])/gu;
/** Three groups held apart by slashes, wide gaps or dashes with spaces around them. */
const LOOSE = /(?<![\d.,])(0\d{2}[ \t]{1,4}\d{3}[ \t]{1,4}\d{6,9}|\d{3}[ \t]{0,3}[-/][ \t]{0,3}\d{3}[ \t]{0,3}[-/][ \t]{0,3}\d{6,9})(?!\d|[.,]\d)/gu;
/** Nine digits or more in one run count whatever stands around them. */
const RUN = /(?<![\d.,/A-Z-])(\d(?:-?\d){8,25})(?!\d|[.,:]\d|[/-])/gu;
/** Long numbers that are something else: a phone with its country code, a date, a customs code or a registration number. */
const ELSE = /\+[1-9][\d ()-]{6,}\d|\b20\d{2}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?|(?:\btel\b|\bphone|\bmobile|\bfax|whatsapp|registration|\bhs\s*code|container|tracking|電話|电话|手機|手机|登記|登记|統一社會信用代碼|统一社会信用代码)(?:(?!a\/c|acct?\b|account|iban|[戶户帳账賬])[^\d\n]){0,25}\d[\d ()-]{5,}\d/giu;
/** Order, invoice and tax numbers and chat names: up to 11 digits, not starting with 0 as a Hong Kong bank code does. */
const NAMED = /(?:\bvat\b|\bgst\b|\btin\b|\btax\b|稅號|税号|\border|\binvoice|\bpo|\bp\.o\.|\bwechat|\bweixin|微信(?:[帳账賬][號号戶户])?|[訂订][單单]|[發发]票)(?:(?!a\/c|acct?\b|account|iban|[戶户帳账賬])[^\d\n]){0,12}(?<!\d)[1-9]\d{7,10}(?![\d-]|[ .]\d)/giu;
const ACCOUNT_BEFORE = /(?:a\/c|\bacct?\b|account|iban|[戶户帳账賬])[^\d\n]*$/iu;
const gone = (m: string) => m.replace(/\d/g, " ");
const blank = (s: string) => s.replace(ELSE, gone).replace(NAMED, (m, at: number, all: string) => (ACCOUNT_BEFORE.test(all.slice(Math.max(0, at - 60), at)) ? m : gone(m)));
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
    const text = blank(plain(raw)), taken: [number, number][] = [];
    for (const re of [SHAPE, LOOSE, LABEL, RUN]) for (const m of text.matchAll(re)) {
      // A piece of a number already found at this spot is no new number. The same digits elsewhere on the paper are.
      const value = m[1]!.trim(), from = m.index + m[0].lastIndexOf(m[1]!), to = from + m[1]!.length;
      if (taken.some(([a, b]) => a <= from && to <= b)) continue;
      taken.push([from, to]);
      if (!out.some((o) => accountKey(o.value) === accountKey(value))) out.push({ value, source: { doc: doc.id, page: i + 1, quote: value, verified: true } });
    }
  });
  return out;
}

const INVOICE = /invoice|payment\s+request|[發发]\s*票/iu;
/** A text file is an invoice when one of its lines is the heading of one. A chat that only talks about an invoice is not. */
const HEADING = /^[ \t]*(?:(?:tax|sales|commercial|pro[ -]?forma)[ \t]+)?invoice(?:[ \t]*(?:no\.?|number|#|:)?[ \t]*[\w\/-]*\d[\w\/-]*)?(?:[ \t]+\d{4}-\d{2}-\d{2})?[ \t]*$|^[ \t]*(?:形式)?[發发]票[ \t]*$/imu;
const EMAIL = /[\w.+-]+@[a-z0-9.-]+\.[a-z]{2,}/giu;
/** What code can tell about a paper before the model sees it: can it read the text, does it call itself an invoice, which phone numbers and email domains are printed on it, and may a picture hide something. */
export function scan(doc: DocMeta & { covered?: boolean }): { text: boolean; invoice: boolean; phones: string[]; emails?: string[]; covered?: boolean } {
  const all = plain(doc.pages.join("\n")), text = doc.kind !== "image" && all.replace(/\s/g, "").length >= 20;
  const emails = [...new Set((all.match(EMAIL) ?? []).map((e) => emailDomain(e)).filter((d): d is string => !!d))];
  return { text, invoice: doc.kind === "text" ? HEADING.test(all) : !text || INVOICE.test(all), phones: [...new Set(tails(all))], ...(emails.length ? { emails } : {}), ...(doc.covered ? { covered: true } : {}) };
}
