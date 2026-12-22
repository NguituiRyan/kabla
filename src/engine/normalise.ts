// Turning what documents say into values that can be compared.

const SUFFIX = new Set(["LIMITED", "LTD", "CO", "COMPANY", "INC", "INCORPORATED", "LLC", "CORP", "CORPORATION", "PLC", "THE"]);

export const hasHan = (s: string) => /\p{Script=Han}/u.test(s);

/** Company name without its legal ending, so "Co., Ltd." and "Company Limited" match. "(HK)" stays: it can be a different company. */
export function nameKey(raw: string): string {
  let s = raw.normalize("NFKC").toUpperCase();
  if (hasHan(s)) {
    s = s.replace(/[A-Z0-9.,&()'\-\s]+/g, "").replace(/(股份)?有限公司|公司/g, "");
    return s;
  }
  s = s.replace(/&/g, " AND ").replace(/['.]/g, "").replace(/[^A-Z0-9]+/g, " ").trim();
  s = s.replace(/\bHONG KONG\b/g, "HK");
  return s.split(" ").filter((w) => w && !SUFFIX.has(w)).join(" ");
}

export const accountKey = (raw: string) => raw.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** The same number, or the same with a three-digit Hong Kong bank code in front. "Exactly" tells the two apart: the code in front may name another bank. */
export function sameAccount(a: string, b: string): boolean {
  const x = accountKey(a), y = accountKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return short.length >= 9 && long.length - short.length === 3 && long.endsWith(short) && /^\d{3}/.test(long);
}
export const exactly = (a: string, b: string) => accountKey(a) === accountKey(b);

export const last4 = (account: string) => accountKey(account).slice(-4);
export const mask = (account: string) => "•••• " + last4(account);

/** The last eight digits at the end of every group of a printed number, so words, brackets or an extension after a phone number can't disguise it. */
export function tails(raw: string): string[] {
  return [...raw.normalize("NFKC").matchAll(/\d(?:[ \t().\/\u00a0\u2010-\u2015\u2212·-]{0,3}\d)*/g)].flatMap((m) => {
    let all = "";
    return (m[0].match(/\d+/g) ?? []).flatMap((g) => ((all += g).length >= 8 ? [all.slice(-8)] : []));
  });
}

export function swiftCountry(raw: string): string | null {
  const s = raw.toUpperCase().replace(/\s/g, "");
  const m = /^[A-Z]{4}([A-Z]{2})[A-Z0-9]{2}([A-Z0-9]{3})?$/.exec(s);
  return m ? m[1]! : null;
}

const COUNTRY: [RegExp, string][] = [
  [/HONG\s*KONG|HKSAR|\bHK\b|香港/i, "HK"],
  [/MACAU|MACAO|\bMO\b|澳門|澳门/i, "MO"],
  [/TAIWAN|\bTW\b|台灣|台湾/i, "TW"],
  [/CHINA|\bPRC\b|\bCN\b|SHENZHEN|GUANGZHOU|YIWU|NINGBO|DONGGUAN|FOSHAN|ZHONGSHAN|SHANGHAI|中國|中国|深圳|廣州|广州|義烏|义乌/i, "CN"],
  [/UNITED\s*KINGDOM|\bUK\b|\bGB\b|ENGLAND|LONDON/i, "GB"],
  [/KENYA|NAIROBI|MOMBASA|\bKE\b/i, "KE"],
  [/SINGAPORE|\bSG\b/i, "SG"],
  [/LITHUANIA|\bLT\b/i, "LT"],
  [/POLAND|\bPL\b/i, "PL"],
  [/UNITED\s*ARAB|\bUAE\b|DUBAI|\bAE\b/i, "AE"],
  [/MEXICO|\bMX\b/i, "MX"],
  [/UNITED\s*STATES|\bUSA?\b/i, "US"],
];
export function countryCode(raw: string): string | null {
  for (const [re, code] of COUNTRY) if (re.test(raw)) return code;
  return /^[A-Za-z]{2}$/.test(raw.trim()) ? raw.trim().toUpperCase() : null;
}

export function emailDomain(raw: string): string | null {
  const m = /@([a-z0-9.-]+\.[a-z]{2,})/i.exec(raw);
  return m ? m[1]!.toLowerCase().replace(/\.$/, "") : null;
}

export function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length]!;
}

/** "lookalike": made to be mistaken for the other. "different": simply another domain. */
export function compareDomains(a: string, b: string): "same" | "lookalike" | "different" {
  if (a === b || a.endsWith("." + b) || b.endsWith("." + a)) return "same";
  const stem = (d: string) => d.split(".")[0]!.replace(/-/g, "").replace(/0/g, "o").replace(/1/g, "l").replace(/rn/g, "m");
  const x = stem(a), y = stem(b);
  if (x === y) return "lookalike";
  if (Math.min(x.length, y.length) >= 6 && (editDistance(x, y) <= 2 || x.includes(y) || y.includes(x))) return "lookalike";
  return "different";
}

export function toNumber(raw: string | number): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const s = raw.normalize("NFKC").replace(/[^0-9.,-]/g, "").replace(/,/g, "");
  if (!s || !/\d/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function parseDate(raw: string): Date | null {
  let m = /(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/.exec(raw);
  if (m) return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  m = /(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(raw);
  if (m) return new Date(Date.UTC(+m[3]!, +m[2]! - 1, +m[1]!));
  const t = Date.parse(raw + " UTC");
  return Number.isNaN(t) ? null : new Date(t);
}

/** For matching a quote against a text layer: case, spacing, hyphens and middle dots don't matter (many PDFs lose their hyphens), letters and digits do. */
export const squash = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s\-\u00ad\u00b7\u2010-\u2015\u2212\u200b-\u200d\ufeff]+/g, "");
