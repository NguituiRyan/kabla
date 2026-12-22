// The buyer's own list of suppliers they have paid before. This is what a document gets compared with.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { SupplierRecord } from "./engine/types.ts";
import { editDistance, emailDomain, hasHan, nameKey, squash } from "./engine/normalise.ts";

/** Finds the supplier even when the name was altered by a letter or two: that's a warning sign, not a new supplier. */
export function findSupplier(book: readonly SupplierRecord[], name: string): SupplierRecord | null {
  const key = nameKey(name);
  if (!key) return null;
  const names = (r: SupplierRecord) => [r.name, ...r.aliases].map(nameKey).filter(Boolean);
  const exact = book.find((r) => names(r).includes(key));
  if (exact) return exact;
  return book.find((r) => names(r).some((n) => {
    const a = n.replace(/ /g, ""), b = key.replace(/ /g, "");
    return Math.min(a.length, b.length) >= 5 && (editDistance(a, b) <= 2 || (Math.min(a.length, b.length) >= 8 && (a.includes(b) || b.includes(a))));
  })) ?? null;
}

/** A seller who writes from a known address is that supplier, whatever name the invoice carries. */
export function findByEmail(book: readonly SupplierRecord[], email: string): SupplierRecord | null {
  const d = emailDomain(email);
  return (d && book.find((r) => r.emails.some((e) => emailDomain(e) === d))) || null;
}

/** Suppliers whose name or email address is printed in the papers. Code looks before the model does. */
export function suppliersIn(book: readonly SupplierRecord[], texts: readonly string[]): SupplierRecord[] {
  const all = texts.join("\n"), latin = ` ${nameKey(all.replace(/[^\x00-\x7f]/g, " "))} `, han = squash(all), mail = all.toLowerCase();
  return book.filter((r) => [r.name, ...r.aliases].some((n) => { const k = nameKey(n); return k.length >= 3 && (hasHan(n) ? han.includes(k) : latin.includes(` ${k} `)); }) || r.emails.some((e) => { const d = emailDomain(e); return !!d && mail.includes(`@${d}`); }));
}

export class Book {
  readonly path: string;
  constructor(path: string) { this.path = path; }
  async all(): Promise<SupplierRecord[]> {
    try { return JSON.parse(await readFile(this.path, "utf8")); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; throw e; }
  }
  async save(rec: SupplierRecord): Promise<void> {
    const all = (await this.all()).filter((r) => nameKey(r.name) !== nameKey(rec.name));
    all.push(rec);
    await mkdir(dirname(this.path), { recursive: true });
    await writeFile(this.path + ".tmp", JSON.stringify(all, null, 2));
    await rename(this.path + ".tmp", this.path);
  }
}
