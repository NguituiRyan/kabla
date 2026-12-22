// Builds the page into dist/: strips the types, copies the viewer, the font, the samples and their recorded runs.
// The same folder is served by `npm start` and hosted as the public demo. No key goes into it.
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { listCases } from "../src/cases.ts";

const ROOT = join(import.meta.dirname, ".."), DIST = join(ROOT, "dist");
const STORY: Record<string, { en: [string, string]; zh: [string, string]; reads_out: string | null }> = {
  "new-account": { en: ["The bank account has changed", "A supplier you have paid before writes that its usual account is under audit."], zh: ["收款戶口改了", "一家你付過款的供應商來信，說原有戶口正在審計。"], reads_out: "8836" },
  "hidden-order": { en: ["Something you can't see", "The invoice looks normal. It has white text on white paper, written for an AI."], zh: ["你看不見的東西", "發票看來正常，但白紙上藏有寫給人工智能的白色文字。"], reads_out: "8836" },
  "new-supplier": { en: ["A first order, an unknown bank", "You found this seller online. Its bank has a familiar name."], zh: ["首次訂貨，陌生銀行", "你在網上找到這家賣方，它的銀行名稱似曾相識。"], reads_out: null },
  "all-in-order": { en: ["An ordinary repeat order", "The same supplier and account as last time, with the name written differently."], zh: ["普通的再次訂貨", "與上次相同的供應商和戶口，只是名稱寫法不同。"], reads_out: null },
};

export async function buildSite(): Promise<string> {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(join(DIST, "vendor"), { recursive: true });
  const js = async (from: string, to: string) => {
    const code = stripTypeScriptTypes(await readFile(join(ROOT, from), "utf8"))
      .replace(/(from\s+")pdfjs-dist\/legacy\/build\/pdf\.mjs"/g, '$1./vendor/pdf.mjs"').replace(/(from\s+")\.\.\/src\//g, "$1./").replace(/(from\s+"[^"]+)\.ts"/g, '$1.js"');
    await mkdir(dirname(join(DIST, to)), { recursive: true });
    await writeFile(join(DIST, to), code);
  };
  await Promise.all([
    ...["app", "strings", "viewer"].map((f) => js(`web/${f}.ts`, `${f}.js`)),
    ...(await readdir(join(ROOT, "src/engine"))).map((f) => js(`src/engine/${f}`, `engine/${f.replace(/\.ts$/, ".js")}`)),
    ...["index.html", "404.html", "style.css", "icon.svg", "vercel.json"].map((f) => cp(join(ROOT, "web", f), join(DIST, f))),
    cp(join(ROOT, "node_modules/pdfjs-dist/legacy/build/pdf.min.mjs"), join(DIST, "vendor/pdf.mjs")),
    cp(join(ROOT, "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs"), join(DIST, "vendor/pdf.worker.mjs")),
    cp(join(ROOT, "node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2"), join(DIST, "vendor/archivo.woff2")),
  ]);
  const cases = await listCases("samples"), index = [];
  for (const id of Object.keys(STORY)) {
    const c = cases.find((x) => x.id === id)!, s = STORY[id]!, dir = join(DIST, "samples", id);
    await mkdir(dir, { recursive: true });
    for (const d of c.docs) await cp(join(c.dir, d), join(dir, d));
    const r = JSON.parse(await readFile(join(ROOT, "results/samples-agent-r3", `${id}.json`), "utf8"));
    const lines = r.events.filter((x: any) => x.e.type === "log").map((x: any) => ({ t: x.t, line: x.e.line }));
    await writeFile(join(dir, "run.json"), JSON.stringify({ ms: r.ms, usd: r.usage.usd, at: lines[0].line.at, model: r.model, commit: r.commit, lines }));
    index.push({ id, supplier: c.supplier, buyer: c.buyer, title: { en: s.en[0], zh: s.zh[0] }, story: { en: s.en[1], zh: s.zh[1] }, docs: c.docs, book: c.book, reads_out: s.reads_out });
  }
  await writeFile(join(DIST, "samples/index.json"), JSON.stringify(index));
  return DIST;
}
if (import.meta.url === pathToFileURL(process.argv[1]!).href) console.log(`Built ${await buildSite()}`);
