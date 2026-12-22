// Shows a document and marks the exact words a finding rests on.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs"; // the build points this at vendor/pdf.mjs
import { squash } from "../src/engine/normalise.ts";
pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.mjs", import.meta.url).href;

export interface Paper { id: string; name: string; kind: "pdf" | "image" | "text"; bytes: Uint8Array }
const open = new Map<Paper, Promise<any>>();

/** Draws the paper into the box, every page of it, with marks over the given quotes. */
export async function show(box: HTMLElement, paper: Paper, quotes: string[]): Promise<void> {
  const sheets: HTMLElement[] = [], sheet = () => { const d = document.createElement("div"); d.className = `sheet ${paper.kind}`; sheets.push(d); return d; };
  if (paper.kind === "text") {
    const text = new TextDecoder().decode(paper.bytes), into = sheet();
    let at = 0;
    for (const [from, to] of ranges([...text], quotes)) { into.append(text.slice(at, from)); const m = document.createElement("mark"); m.textContent = text.slice(from, to); into.append(m); at = to; }
    into.append(text.slice(at));
  } else if (paper.kind === "image") {
    const img = new Image();
    img.alt = paper.name;
    img.src = URL.createObjectURL(new Blob([paper.bytes as BlobPart]));
    sheet().append(img);
  } else {
    if (!open.has(paper)) open.set(paper, pdfjs.getDocument({ data: paper.bytes.slice(), verbosity: 0 }).promise);
    const pdf = await open.get(paper)!;
    let left = quotes; // each quote is marked on the first page that has it
    for (let n = 1; n <= pdf.numPages; n++) left = await drawPage(await pdf.getPage(n), sheet(), left);
  }
  box.replaceChildren(...sheets);
  const first = box.querySelector("mark, .mark");
  if (first && box.scrollHeight > box.clientHeight) box.scrollTop += first.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
}

/** Draws one page and returns the quotes that are not on it. */
async function drawPage(page: any, sheet: HTMLElement, quotes: string[]): Promise<string[]> {
  const view = page.getViewport({ scale: 2 }), canvas = document.createElement("canvas");
  canvas.width = view.width; canvas.height = view.height;
  await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: view }).promise;
  sheet.append(canvas);
  const items = (await page.getTextContent()).items.filter((i: any) => i.str) as { str: string; transform: number[]; width: number; height: number }[];
  const chars: string[] = [], owner: [number, number][] = [];
  items.forEach((it, i) => [...it.str].forEach((ch, k) => { chars.push(ch); owner.push([i, k]); }));
  const flat = squash(chars.join("")), here = quotes.filter((q) => squash(q) && flat.includes(squash(q)));
  for (const [from, to] of ranges(chars, here)) {
    const parts = new Map<number, [number, number]>();
    for (let c = from; c < to; c++) { const [i, k] = owner[c]!, p = parts.get(i); parts.set(i, p ? [p[0], k + 1] : [k, k + 1]); }
    for (const [i, [a, b]] of parts) {
      const it = items[i]!, n = [...it.str].length, h = Math.max(it.height, 5), x = it.transform[4]! + (it.width * a) / n;
      const w = (it.width * (b - a)) / n + (b === n ? h * 0.4 : 0); // the reported width misses lost hyphens
      const [x0, y0] = view.convertToViewportPoint(x, it.transform[5]! + h), [x1, y1] = view.convertToViewportPoint(x + w, it.transform[5]! - h * 0.25);
      const m = document.createElement("i");
      m.className = "mark";
      Object.assign(m.style, { left: pct(x0 / view.width), top: pct(y0 / view.height), width: pct((x1 - x0) / view.width), height: pct((y1 - y0) / view.height) });
      sheet.append(m);
    }
  }
  return quotes.filter((q) => !here.includes(q));
}
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** Finds quotes in a run of characters, ignoring case, spaces and hyphens. */
function ranges(chars: string[], quotes: string[]): [number, number][] {
  let flat = ""; const map: number[] = [];
  chars.forEach((ch, i) => { for (const c of squash(ch)) { flat += c; map.push(i); } });
  const out: [number, number][] = [];
  for (const q of quotes.map(squash).filter(Boolean)) { const at = flat.indexOf(q); if (at >= 0) out.push([map[at]!, map[at + q.length - 1]! + 1]); }
  out.sort((a, b) => a[0] - b[0]);
  return out.filter((r, i) => !i || r[0] >= out[i - 1]![1]);
}
