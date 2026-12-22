// Hong Kong's public registers. Both answer without a key.
//   Companies Registry open data: live local companies
//   HKMA open API: licensed banks, and fake bank sites reported to the public
// Sample cases use invented companies, so they are answered from a small test register that is always labelled "test".
import { nameKey, accountKey } from "./engine/normalise.ts";
import type { Entry } from "./engine/types.ts";

type Company = Extract<Entry, { kind: "company" }>;
type Bank = Extract<Entry, { kind: "bank" }>;

export interface TestRegister {
  companies: { name: string; name_zh?: string; reg_no: string; incorporated: string }[];
  banks: { name: string; swift: string }[];
}
export interface Registers {
  company(q: { reg_no?: string; name?: string }): Promise<Company & { near?: string[] }>;
  bank(name: string): Promise<Bank & { near?: string[] }>;
}

const CR = "https://data.cr.gov.hk/cr/api/api/v1/api_builder/json/local/search";
const HKMA = "https://api.hkma.gov.hk/public/bank-svf-info/";
/** A company we know is on the register. If it doesn't come back either, the register is down, not empty. */
const CONTROL = "30606191";

const TRADE_NAMES: Record<string, string> = {
  HSBC: "HONGKONG AND SHANGHAI BANKING CORPORATION LIMITED (THE)", HASE: "HANG SENG BANK, LIMITED", BOCHK: "BANK OF CHINA (HONG KONG) LIMITED",
  "SPD BANK": "SHANGHAI PUDONG DEVELOPMENT BANK CO., LTD.", BEA: "BANK OF EAST ASIA, LIMITED (THE)", ICBC: "INDUSTRIAL AND COMMERCIAL BANK OF CHINA LIMITED",
};
export const bankKey = (s: string) => nameKey(s.replace(/\bbranch\b|香港分行|分行/gi, " ")).split(" ").filter((w) => w !== "HK").join(" ");

export function makeRegisters(opts: { test?: TestRegister; fetch?: typeof fetch; timeoutMs?: number } = {}): Registers {
  const f = opts.fetch ?? fetch, ms = opts.timeoutMs ?? 15_000;
  const get = (url: string) => f(url, { signal: AbortSignal.timeout(ms), headers: { accept: "application/json" } });

  const seen = new Map<string, Promise<any[] | null>>();
  /** Asks once more if the register is slow, and remembers the answer for this run. */
  const cr = (key: "Brn" | "Comp_name", value: string): Promise<any[] | null> => {
    const id = `${key} ${value}`;
    if (!seen.has(id)) { const p = askCr(key, value).catch(() => askCr(key, value)); p.catch(() => seen.delete(id)); seen.set(id, p); }
    return seen.get(id)!;
  };
  async function askCr(key: "Brn" | "Comp_name", value: string): Promise<any[] | null> {
    const u = new URL(CR);
    u.searchParams.set("query[0][key1]", key);
    u.searchParams.set("query[0][key2]", key === "Brn" ? "equal" : "begins_with");
    u.searchParams.set("query[0][key3]", value);
    const r = await get(u.href);
    if (r.status === 400) return null; // how this service says "no match"
    if (!r.ok) throw new Error(`register answered ${r.status}`);
    return (await r.json()) as any[];
  }

  let banks: Promise<string[]> | undefined, alerts: Promise<string[]> | undefined;
  const list = async (path: string, field: string) => {
    const r = await get(`${HKMA}${path}?lang=en&pagesize=1000`);
    if (!r.ok) throw new Error(`HKMA answered ${r.status}`);
    const j = (await r.json()) as any;
    if (!j?.header?.success) throw new Error("HKMA returned an error");
    return (j.result.records as any[]).map((x) => ({ v: String(x[field] ?? ""), type: String(x.type ?? ""), date: String(x.issue_date ?? "") }));
  };

  return {
    async company({ reg_no, name }) {
      const query = reg_no?.trim() || name?.trim() || "";
      const brn = reg_no ? accountKey(reg_no).slice(0, 8) : "";
      const t = opts.test?.companies.find((c) => (brn ? c.reg_no === brn : [c.name, c.name_zh ?? ""].some((n) => n && nameKey(n) === nameKey(name ?? ""))));
      if (t) return { kind: "company", query, status: "found", name: t.name, name_zh: t.name_zh, reg_no: t.reg_no, incorporated: t.incorporated, register: "test" };
      try {
        const words = (name ?? "").toUpperCase().replace(/[.,]/g, "").replace(/\s+(CO\s+)?(LIMITED|LTD)\s*$/, "").trim();
        const rows = brn ? await cr("Brn", brn) : await cr("Comp_name", words);
        if (rows?.length) {
          const hit = brn ? rows[0] : rows.find((r) => [r.English_Company_Name, r.Chinese_Company_Name].some((n) => n && nameKey(n) === nameKey(name ?? "")));
          if (hit) return { kind: "company", query, status: "found", name: hit.English_Company_Name ?? "", name_zh: hit.Chinese_Company_Name ?? undefined, reg_no: hit.Brn, incorporated: hit.Date_of_Incorporation, register: "live" };
          return { kind: "company", query, status: "not_found", register: "live", near: rows.slice(0, 5).map((r) => r.English_Company_Name).filter(Boolean) };
        }
        const control = await cr("Brn", CONTROL).catch(() => null);
        return { kind: "company", query, status: control?.length ? "not_found" : "unavailable", register: "live" };
      } catch {
        return { kind: "company", query, status: "unavailable", register: "live" };
      }
    },
    async bank(name) {
      const key = bankKey(TRADE_NAMES[name.trim().toUpperCase()] ?? name);
      const t = opts.test?.banks.find((b) => bankKey(b.name) === key);
      if (t) return { kind: "bank", query: name, status: "licensed", name: t.name, alerts: 0, register: "test" };
      try {
        banks ??= list("register-ais-lros", "name").then((r) => r.filter((x) => /Licen[cs]e|Deposit/i.test(x.type)).map((x) => x.v));
        const all = await banks;
        // An empty or cut-off list must not read as "this bank is not licensed".
        if (all.length < 100) { banks = undefined; return { kind: "bank", query: name, status: "unavailable", alerts: 0, register: "live" }; }
        const hit = all.find((b) => bankKey(b) === key);
        if (!hit) {
          const words = new Set(key.split(" ").filter((w) => w.length > 3 && w !== "BANK"));
          return { kind: "bank", query: name, status: "not_on_register", alerts: 0, register: "live", near: all.filter((b) => bankKey(b).split(" ").some((w) => words.has(w))).slice(0, 5) };
        }
        const year = Date.now() - 365 * 864e5;
        alerts ??= list("fraudulent-bank-scams", "alleged_name").then((r) => r.filter((x) => Date.parse(x.date) > year).map((x) => bankKey(x.v))).catch(() => []);
        return { kind: "bank", query: name, status: "licensed", name: hit, alerts: (await alerts).filter((a) => a === key).length, register: "live" };
      } catch {
        banks = undefined;
        return { kind: "bank", query: name, status: "unavailable", alerts: 0, register: "live" };
      }
    },
  };
}
