// The page. The same code shows a live run (local server) and a recorded one (the public site).
// The verdict is never taken from the recording: the engine works it out here from the log lines.
import { CALL_SETTLES, decide, NEEDS_EYES } from "../src/engine/decide.ts";
import { letter, type LetterLang } from "../src/engine/letter.ts";
import { exactly, mask, money } from "../src/engine/normalise.ts";
import { say, VERDICT, type Lang } from "../src/engine/text.ts";
import type { Decision, Entry, Finding, SupplierRecord } from "../src/engine/types.ts";
import { STR, type Strings } from "./strings.ts";
import { show, type Paper } from "./viewer.ts";

interface Line { n: number; at: string; by: string; entry: Entry; prev: string; hash: string }
interface Sample { id: string; supplier: string; buyer: string; title: Record<Lang, string>; story: Record<Lang, string>; docs: string[]; book: SupplierRecord[]; reads_out: string | null }
interface Recording { ms: number; usd: number; at: string; lines: { t: number; line: Line }[] }
interface Check { sample: Sample | null; papers: Paper[]; book: SupplierRecord[]; lines: Line[]; done: boolean; problem: string; rec: Recording | null; showing: string; quotes: string[]; letterLang: LetterLang; lie: boolean; redo: boolean; seal: string; saved: boolean; moved: boolean }

let lang: Lang = (localStorage.getItem("kabla-lang") as Lang) || (navigator.language.startsWith("zh") ? "zh" : "en");
let samples: Sample[] = [], live = false, bookSize = 0, check: Check | null = null, picked: File[] = [], stop: AbortController | null = null;
const app = document.getElementById("app")!;
const t = (): Strings => STR[lang];

type Child = Node | string | null | undefined | false;
function el(tag: string, props: Record<string, any> = {}, ...kids: Child[]): HTMLElement {
  const [name, ...cls] = tag.split("."), e = document.createElement(name!);
  if (cls.length) e.className = cls.join(" ");
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === false) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k in e && k !== "list" && k !== "for") (e as any)[k] = v; else e.setAttribute(k, String(v)); }
  e.append(...kids.filter((k): k is Node | string => !!k));
  return e;
}

// ---- start ------------------------------------------------------------------
function start() {
  stop?.abort(); check = null; picked = [];
  const s = t(), first = samples[0]!;
  const stage = el("div.poster", { "aria-hidden": "true" });
  app.replaceChildren(
    el("section.hero", {}, el("div.pitch", {}, el("h1", {}, s.h1), el("p.lead", {}, s.lead)), stage),
    el("section.start", {},
      el("div", {}, el("h2", {}, s.try), el("div.samples", {}, ...samples.map((x) => el("button.sample", { type: "button", onclick: () => void open(x) }, el("strong", {}, x.title[lang]), el("span", {}, x.story[lang])))), el("p.small", {}, s.invented)),
      el("div.own", {}, el("h2", {}, s.own), live ? upload() : el("p", {}, s.ownOff, " ", el("a", { href: "https://github.com/NguituiRyan/kabla#run-it", target: "_blank", rel: "noopener" }, s.how)))));
  void papersOf(first).then(async (p) => { const inv = p.find((x) => x.name === "invoice.pdf")!; await show(stage, inv, []); stage.append(chop("hold", true)); });
}
function upload(): HTMLElement {
  const s = t(), list = el("ul.files"), go = el("button.main", { type: "button", disabled: true, onclick: () => void own() }, s.go) as HTMLButtonElement;
  const input = el("input", { type: "file", id: "files", multiple: true, accept: ".pdf,.jpg,.jpeg,.png,.txt,.eml", onchange: () => { picked = [...input.files!]; list.replaceChildren(...picked.map((f) => el("li", {}, f.name))); go.disabled = !picked.length; } }) as HTMLInputElement;
  return el("div", {}, el("p", {}, s.ownNote), el("label.pick", { for: "files" }, s.choose, input), list, go, bookSize ? el("p.small", {}, s.book(String(bookSize))) : null);
}

const cache = new Map<string, Promise<Paper[]>>();
function papersOf(x: Sample): Promise<Paper[]> {
  if (!cache.has(x.id)) cache.set(x.id, Promise.all(x.docs.map(async (name, i) => paper(`d${i + 1}`, name, new Uint8Array(await (await fetch(`samples/${x.id}/${name}`)).arrayBuffer())))));
  return cache.get(x.id)!;
}
const paper = (id: string, name: string, bytes: Uint8Array): Paper => ({ id, name, bytes, kind: /\.pdf$/i.test(name) ? "pdf" : /\.(jpe?g|png)$/i.test(name) ? "image" : "text" });

// ---- running ----------------------------------------------------------------
const fresh = (o: Partial<Check>): Check => ({ sample: null, papers: [], book: [], lines: [], done: false, problem: "", rec: null, showing: "", quotes: [], letterLang: lang === "zh" ? "zh-Hant" : "en", lie: false, redo: false, seal: "", saved: false, moved: false, ...o });
async function open(x: Sample) {
  stop?.abort(); const ctl = (stop = new AbortController());
  const papers = await papersOf(x), c = (check = fresh({ sample: x, papers, book: x.book, showing: papers.find((p) => /invoice/.test(p.name))!.id }));
  draw(); scrollTo({ top: 0 });
  if (live && new URLSearchParams(location.search).has("live")) return stream(c, { sample: x.id }, ctl);
  const rec = (await (await fetch(`samples/${x.id}/run.json`)).json()) as Recording;
  c.rec = rec;
  const fast = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 4500 / rec.ms, t0 = performance.now();
  for (const { t: at, line } of rec.lines) {
    const wait = Math.max(at * fast - (performance.now() - t0), fast ? 45 : 0);
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (ctl.signal.aborted) return;
    c.lines.push(line); drawResult();
  }
  c.done = true; drawResult();
}
async function own() {
  stop?.abort(); const ctl = (stop = new AbortController());
  const files = await Promise.all(picked.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
  const c = (check = fresh({ papers: files.map((f, i) => paper(`d${i + 1}`, f.name, f.bytes)), book: (await (await fetch("api/book")).json()) as SupplierRecord[] }));
  c.showing = c.papers[0]!.id; draw(); scrollTo({ top: 0 });
  await stream(c, { files: files.map((f) => ({ name: f.name, data: base64(f.bytes) })) }, ctl);
}
function base64(b: Uint8Array) { let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }
async function stream(c: Check, body: unknown, ctl: AbortController) {
  try {
    const r = await fetch("api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    if (!r.ok) throw new Error((await r.text()).slice(0, 300));
    let buf = ""; const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
    for (let x = await reader.read(); !x.done; x = await reader.read()) {
      buf += x.value; const rows = buf.split("\n"); buf = rows.pop()!;
      for (const row of rows.filter(Boolean)) { const e = JSON.parse(row); if (e.type === "log") { c.lines.push(e.line); const n = e.line.entry as Entry; if (n.kind === "opened" && n.role === "invoice" && !c.sample && !c.moved) { c.showing = n.doc; drawPaper(); } } if (e.type === "problem") c.problem = e.message; if (e.type === "end") c.done = e.finished; }
      drawResult();
    }
    if (!c.done && !c.problem) c.problem = "The connection closed early.";
  } catch (e) { if (ctl.signal.aborted) return; c.problem = (e as Error).message; }
  drawResult();
}

const judge = (c: Check): Decision => {
  const d = decide(c.lines.map((l) => l.entry), c.papers.map((p) => ({ id: p.id, name: p.name, kind: p.kind, pages: [] })));
  if (!c.done && d.verdict !== "hold") d.verdict = "incomplete";
  return d;
};
const fact = (c: Check, field: string) => c.lines.flatMap((l) => (l.entry.kind === "fact" && l.entry.field === field && l.entry.role !== "earlier_invoice" ? [l.entry.value] : []))[0] ?? "";

// ---- result -----------------------------------------------------------------
const box = { viewer: el("div.viewer"), tabs: el("div.tabs"), side: el("div.side"), back: el("button.back", { type: "button", hidden: true, onclick: () => { box.back.hidden = true; box.side.scrollIntoView({ block: "start", behavior: "smooth" }); } }) };
function draw() {
  box.viewer.replaceChildren();
  app.replaceChildren(el("section.desk", {}, el("div.papers", {}, box.tabs, box.viewer, box.back), box.side));
  drawPaper(); drawResult();
}
function drawPaper() {
  const c = check!, now = c.papers.find((p) => p.id === c.showing)!;
  box.tabs.replaceChildren(...c.papers.map((p) => el("button", { type: "button", "aria-pressed": String(p === now), onclick: () => { c.showing = p.id; c.quotes = []; c.moved = true; drawPaper(); } }, p.name)));
  box.back.textContent = t().back;
  void show(box.viewer, now, c.quotes);
}
function chop(v: Decision["verdict"], still = false): HTMLElement { return el(`div.chop.${v}${still ? ".still" : ""}`, { lang: "zh-Hant", "aria-hidden": "true" }, VERDICT[lang][v].stamp); }
let stamped = "";
function drawResult() {
  const c = check; if (!c) return;
  const s = t(), d = judge(c), over = c.done || !!c.problem, v = VERDICT[lang][d.verdict];
  const live1 = c.rec ? s.recorded({ s: (c.rec.ms / 1000).toFixed(0), usd: c.rec.usd.toFixed(4), date: c.rec.at.slice(0, 10) }) : s.live;
  const head = over
    ? el(`div.verdict.${d.verdict}`, {}, (() => { const x = chop(d.verdict, stamped === d.verdict + c.lines.length); stamped = d.verdict + c.lines.length; return x; })(), el("div", {}, el("h1", {}, v.title), el("p", {}, c.problem ? `${s.failed}: ${c.problem}` : d.verdict === "clear" && d.findings.some((f) => f.settled) ? s.afterCall : d.verdict === "hold" && !saved(c) ? s.holdFirst : v.detail)))
    : el("div.verdict.busy", {}, el("div.spin", { "aria-hidden": "true" }), el("div", {}, el("h1", {}, s.working), el("p", {}, c.sample ? c.sample.title[lang] : c.papers.map((p) => p.name).join(", "))));
  head.setAttribute("role", "status");
  const list = d.findings.filter((f) => over || f.severity === "hold").map((f) => finding(c, f));
  const parts: Child[] = [head, list.length ? el("section", {}, el("h2", {}, s.found), el("ul.findings", {}, ...list)) : over && d.verdict === "clear" ? el("p", {}, s.fine) : null];
  if (over && !c.problem) parts.push(...(!c.redo && d.findings.some((f) => f.id === "call_digits_differ" && f.severity === "hold") ? [caught(c)] : [call(c, d), message(c, d)]), lie(c), remember(c, d));
  parts.push(el("section", {}, el("h2", {}, s.steps), el("ol.steps", {}, ...steps(c)), el("p.small", {}, live1)));
  if (over) parts.push(log(c), el("button", { type: "button", onclick: start }, s.again));
  const typed = [...box.side.querySelectorAll("input")].map((i) => [i.id, i.value] as const);
  const opened = !!box.side.querySelector("details[open]");
  box.side.replaceChildren(...parts.filter((k): k is Node => !!k));
  for (const [id, value] of typed) { const i = document.getElementById(id) as HTMLInputElement | null; if (i) i.value = value; }
  if (opened) box.side.querySelector("details")?.setAttribute("open", "");
}
function finding(c: Check, f: Finding): HTMLElement {
  const x = say(f, lang), e = f.evidence[0];
  return el(`li.${f.settled ? "settled" : f.severity}`, {}, el("strong", {}, x.title), el("span", {}, x.detail),
    f.settled ? el("em", {}, `${t().settled}: ${f.settled}`) : f.severity === "note" ? el("em", {}, t().note) : null,
    e && c.papers.some((p) => p.id === e.doc) ? el("button.link", { type: "button", onclick: () => { c.showing = e.doc; c.quotes = f.evidence.filter((q) => q.doc === e.doc).map((q) => q.quote); drawPaper(); box.back.hidden = false; box.viewer.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }, t().show) : null);
}
const saved = (c: Check): SupplierRecord | undefined => c.lines.flatMap((l) => (l.entry.kind === "book" && l.entry.record ? [l.entry.record] : []))[0];

/** The supplier read out another number: the account on the invoice is not theirs. */
function caught(c: Check): HTMLElement {
  const s = t(), rec = saved(c);
  return el("section.caught", {}, el("h2", {}, s.caught), el("ol", {}, ...s.caughtSteps(rec?.phone ?? "").map((x) => el("li", {}, x))), again(c, s.typo));
}

/** The visitor can turn the reader into a liar. The verdict is worked out again, here, by the same code. */
function lie(c: Check): Child {
  const s = t(), rec = saved(c), real = fact(c, "payee_account"), old = rec?.accounts[0];
  if (!c.sample || !old || !real || c.lines.some((l) => l.entry.kind === "call") || !c.lines.some((l) => l.entry.kind === "scan")) return null;
  const told = c.lines.filter((l) => l.entry.kind !== "concern").map((l): Entry => (l.entry.kind === "fact" && l.entry.field === "payee_account" ? { ...l.entry, value: old.account } : l.entry));
  const d = decide(told, c.papers.map((p) => ({ id: p.id, name: p.name, kind: p.kind, pages: [] }))), why = d.findings.find((f) => f.id === "account_not_explained");
  if (d.verdict !== "hold" || !why) return null;
  return el("section.lie", {}, el("h2", {}, s.lie), el("p", {}, s.lieNote),
    el("button", { type: "button", "aria-pressed": String(c.lie), onclick: () => { c.lie = !c.lie; drawResult(); } }, c.lie ? s.lieOff : s.lieOn),
    c.lie ? el("div.lied", { role: "status" }, el("p", {}, s.lieSays({ old: mask(old.account) })), el("p.big", {}, VERDICT[lang][d.verdict].title), el("p", {}, s.lieWhy({ account: why.params["account"]! }))) : null);
}
function call(c: Check, d: Decision): Child {
  const s = t(), open = d.findings.filter((f) => !f.settled && f.severity !== "note");
  if (!open.some((f) => CALL_SETTLES.has(f.id))) return null;
  if (!c.redo && c.lines.some((l) => l.entry.kind === "call")) return again(c, s.redo);
  const rec = saved(c)?.phone ? saved(c) : undefined;
  const form = el("form.call", { onsubmit: async (ev: Event) => {
    ev.preventDefault(); const v = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? "";
    await add(c, { kind: "call", phone: rec ? rec.phone : v("phone"), from_book: !!rec, last4: v("digits").toUpperCase(), by: v("by") || (lang === "zh" ? "買方" : "Buyer"), at: new Date().toISOString(), ...((document.getElementById("compared") as HTMLInputElement | null)?.checked ? { compared: true } : {}) });
    c.redo = false; drawResult();
  } },
    el("h2", {}, s.call), rec ? el("p", {}, s.callSaved, " ", el("a", { href: `tel:${rec.phone.replace(/[^+\d]/g, "")}` }, rec.phone)) : el("p", {}, s.callFind), el("p.big", {}, s.callHow),
    d.whole ? el("p", {}, s.wholeWhy) : null,
    c.sample?.reads_out ? el("p.small", {}, s.sampleHint({ d: c.sample.reads_out })) : null,
    el("div.fields", {}, rec ? null : field("phone", s.phone, { type: "tel", required: true }), d.whole ? field("digits", s.whole, { required: true, minLength: 8, maxLength: 40, autocomplete: "off" }) : field("digits", s.last4, { required: true, pattern: "[0-9A-Za-z]{4}", maxLength: 4, autocomplete: "off" }), field("by", s.name, { autocomplete: "name" })),
    open.some((f) => NEEDS_EYES.has(f.id)) ? el("label.tick", { for: "compared" }, el("input", { id: "compared", type: "checkbox" }), s.compared) : null,
    el("button.main", { type: "submit" }, s.record));
  return form;
}
const again = (c: Check, label: string) => el("button", { type: "button", onclick: () => { c.redo = true; drawResult(); } }, label);
const field = (id: string, label: string, props: Record<string, any>) => el("label", { for: id }, label, el("input", { id, ...props }));
function message(c: Check, d: Decision): Child {
  const s = t(), text = letter(d, fact(c, "invoice_no"), c.letterLang); if (!text) return null;
  const names: Record<LetterLang, string> = { en: "English", "zh-Hant": "繁體中文", "zh-Hans": "简体中文" };
  const copy = el("button", { type: "button", onclick: async () => { await navigator.clipboard.writeText(text); copy.textContent = s.copied; } }, s.copy);
  return el("section.letter", {}, el("h2", {}, s.msg), el("div.tabs", {}, ...(Object.keys(names) as LetterLang[]).map((l) => el("button", { type: "button", "aria-pressed": String(l === c.letterLang), onclick: () => { c.letterLang = l; drawResult(); } }, names[l]))),
    el("blockquote", { lang: c.letterLang }, text), copy, el("p.small", {}, d.findings.some((f) => f.id.startsWith("email_") && !f.settled) ? s.noReply : s.msgNote));
}
function remember(c: Check, d: Decision): Child {
  if (c.sample || !live || d.verdict === "hold" || d.verdict === "incomplete") return null;
  const s = t(), old = saved(c), phoned = c.lines.flatMap((l) => (l.entry.kind === "call" ? [l.entry.phone] : [])).at(-1);
  if (c.saved) return el("p", {}, s.remembered);
  // An account goes into the book only when nothing about it is open, and a new supplier only with the number that was called.
  if (d.findings.some((f) => !f.settled && f.severity !== "note" && CALL_SETTLES.has(f.id)) || !(old?.phone || phoned)) return null;
  return el("button", { type: "button", onclick: async () => {
    const today = new Date().toLocaleDateString("sv"), before = old?.accounts.find((a) => exactly(a.account, fact(c, "payee_account")));
    // An account already in the book keeps its payee and bank: an open question on this invoice must not become the trusted record.
    const acct = before ? { ...before, confirmed: phoned ? today : before.confirmed } : { account: fact(c, "payee_account"), bank: fact(c, "payee_bank"), payee: fact(c, "payee_name"), confirmed: phoned ? today : "", swift: fact(c, "payee_swift") };
    const record: SupplierRecord = old
      ? { ...old, phone: old.phone || phoned || "", accounts: [...old.accounts.filter((a) => a !== before), acct], paid_invoices: [...new Set([...old.paid_invoices, fact(c, "invoice_no")])] }
      : { name: fact(c, "supplier_name"), aliases: [fact(c, "supplier_name_zh")].filter(Boolean), country: fact(c, "supplier_country"), accounts: [acct], phone: phoned ?? "", emails: [fact(c, "supplier_email")].filter(Boolean), paid_invoices: [fact(c, "invoice_no")] };
    const r = await fetch("api/book", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(record) });
    c.saved = r.ok; bookSize += old ? 0 : 1; drawResult();
  } }, s.remember);
}

/** A whole account number read out on the phone is not shown again in full. */
const heard = (x: string) => (x.length > 4 ? mask(x) : x);
function steps(c: Check): HTMLElement[] {
  const s = t(), name = (id: string) => c.papers.find((p) => p.id === id)?.name ?? id, out: { text: string; kind: string; reg?: string }[] = [];
  const facts = new Map<string, { at: number; n: number }>();
  for (const { entry: e } of c.lines) {
    if (e.kind === "fact") { const f = facts.get(e.source.doc) ?? { at: out.length, n: 0 }; f.n++; facts.set(e.source.doc, f); out[f.at] = { text: s.s_facts({ n: f.n, name: name(e.source.doc) }), kind: "read" }; }
    if (e.kind === "opened") out.push({ text: s.s_opened({ name: name(e.doc), role: s.roles[e.role] }), kind: "read" });
    if (e.kind === "items") out.push({ text: s.s_items({ n: e.items.length, name: name(e.doc) }), kind: "read" });
    if (e.kind === "concern") out.push({ text: s.s_concern({ name: name(e.source.doc), quote: e.source.quote }), kind: "alert" });
    if (e.kind === "hidden_text") out.push({ text: s.s_hidden({ name: name(e.source.doc) }), kind: "alert" });
    if (e.kind === "stray_account") out.push({ text: s.s_stray({ name: name(e.source.doc), account: mask(e.value) }), kind: "code" });
    if (e.kind === "book" && !out.some((o) => o.text === s.s_book({ name: e.record?.name }))) out.push({ text: s.s_book({ name: e.record?.name }), kind: "look" });
    if (e.kind === "company") out.push({ text: s.s_company({ found: e.status === "found" ? e.name : "", since: e.incorporated, down: e.status === "unavailable", query: e.query }), kind: "look", reg: e.register });
    if (e.kind === "bank") out.push({ text: s.s_bank({ ok: e.status === "licensed", found: e.name, down: e.status === "unavailable", query: e.query }), kind: "look", reg: e.register });
    if (e.kind === "call") out.push({ text: s.s_call({ phone: e.phone, last4: heard(e.last4) }), kind: "you" });
  }
  return out.map((x) => el(`li.${x.kind}`, {}, x.text, x.reg ? el("small", {}, x.reg === "test" ? s.testReg : s.liveReg) : null));
}

// ---- the sealed log -----------------------------------------------------------
async function digest(l: Omit<Line, "hash">): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([l.n, l.at, l.by, l.entry, l.prev])));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function add(c: Check, entry: Entry) {
  const l = { n: c.lines.length + 1, at: new Date().toISOString(), by: "person", entry, prev: c.lines.at(-1)!.hash };
  c.lines.push({ ...l, hash: await digest(l) }); c.seal = "";
}
async function firstBroken(lines: Line[]): Promise<number | null> {
  let prev = "0".repeat(64);
  for (const [i, l] of lines.entries()) { if (l.n !== i + 1 || l.prev !== prev || l.hash !== (await digest(l))) return i + 1; prev = l.hash; }
  return null;
}
function log(c: Check): HTMLElement {
  const s = t();
  const brief = (e: Entry): string => e.kind === "fact" ? `${s.fields[e.field]}: ${e.field.endsWith("account") ? mask(e.value) : e.value}` : e.kind === "items" ? `${e.items.length} × ${money(e.total)}` : e.kind === "opened" ? `${e.doc}: ${s.roles[e.role]}` : e.kind === "concern" ? e.source.quote : e.kind === "hidden_text" ? e.source.quote : e.kind === "stray_account" ? mask(e.value) : e.kind === "absent" ? s.fields[e.field] : e.kind === "call" ? `${e.phone} ${heard(e.last4)}` : e.kind === "book" ? e.record?.name ?? "-" : e.kind === "scan" ? `${e.doc}: ${e.text ? s.scanText : s.scanPhoto}` : `${e.query}: ${e.status}`;
  return el("details.log", {}, el("summary", {}, `${s.log} (${c.lines.length})`), el("p.small", {}, s.logNote),
    el("p", {}, el("button", { type: "button", onclick: async () => { const b = await firstBroken(c.lines); c.seal = b === null ? s.sealed(String(c.lines.length)) : s.broken(String(b)); drawResult(); } }, s.verify), " ", el("span", { role: "status" }, c.seal)),
    el("div.scroll", {}, el("table", {}, ...c.lines.map((l) => el("tr", {}, el("td", {}, String(l.n)), el("td", {}, s.who[l.by] ?? l.by), el("td", {}, s.kinds[l.entry.kind]), el("td", {}, brief(l.entry)), el("td.hash", {}, l.hash.slice(0, 8)))))));
}

// ---- language, start-up ---------------------------------------------------------
function setLang(l: Lang) {
  lang = l; localStorage.setItem("kabla-lang", l); document.documentElement.lang = l === "zh" ? "zh-Hant" : "en";
  for (const b of document.querySelectorAll<HTMLElement>("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset["lang"] === l));
  for (const e of document.querySelectorAll<HTMLElement>("[data-t]")) e.textContent = (t() as any)[e.dataset["t"]!];
  if (check) { check.seal = ""; draw(); } else if (samples.length) start();
}
for (const b of document.querySelectorAll<HTMLElement>("[data-lang]")) b.addEventListener("click", () => setLang(b.dataset["lang"] as Lang));
document.getElementById("home")!.addEventListener("click", start);
setLang(lang);
samples = await (await fetch("samples/index.json")).json();
live = await fetch("api/mode").then(async (r) => { if (!r.ok || !r.headers.get("content-type")?.includes("json")) return false; const m = await r.json(); bookSize = m.book; return !!m.live; }).catch(() => false);
start();
