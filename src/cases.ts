// Loads the prepared cases (samples, development set, test set).
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SupplierRecord, Verdict } from "./engine/types.ts";
import { loadDocFile, type Doc } from "./documents.ts";
import type { TestRegister } from "./registers.ts";

export const CASES = join(import.meta.dirname, "..", "cases");
export interface Case {
  id: string; title: string; buyer: string; supplier: string; fault: string; docs: string[]; book: SupplierRecord[];
  /** What the invoice prints, used only to do the comparison run's look-ups for it. */
  printed: { supplier: string; reg_no: string; bank: string; hong_kong: boolean; bank_hong_kong: boolean };
  /** must: every group needs at least one of its finding ids. */
  truth: { verdict: Verdict; accept?: Verdict[]; must: string[][] };
  dir: string;
}
export async function listCases(set: string): Promise<Case[]> {
  const ids = (await readdir(join(CASES, set))).sort();
  return Promise.all(ids.map(async (id) => ({ ...JSON.parse(await readFile(join(CASES, set, id, "case.json"), "utf8")), dir: join(CASES, set, id) })));
}
export const loadDocs = (c: Case): Promise<Doc[]> => Promise.all(c.docs.map((f, i) => loadDocFile(`d${i + 1}`, join(c.dir, f))));
export const testRegister = async (): Promise<TestRegister> => JSON.parse(await readFile(join(CASES, "test-register.json"), "utf8"));
