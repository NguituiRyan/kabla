// The evidence log. Add only. Each line carries the hash of the line before it, so a later edit shows.
import { createHash } from "node:crypto";
import type { Entry } from "./engine/types.ts";

export interface LogLine { n: number; at: string; by: "agent" | "code" | "person"; entry: Entry; prev: string; hash: string }
const START = "0".repeat(64);
const digest = (l: Omit<LogLine, "hash">) => createHash("sha256").update(JSON.stringify([l.n, l.at, l.by, l.entry, l.prev])).digest("hex");

export class Ledger {
  readonly #lines: LogLine[] = [];
  constructor(lines: LogLine[] = []) {
    const bad = Ledger.firstBroken(lines);
    if (bad !== null) throw new Error(`The evidence log was changed at line ${bad}.`);
    this.#lines.push(...lines);
  }
  add(entry: Entry, by: LogLine["by"]): LogLine {
    const l = { n: this.#lines.length + 1, at: new Date().toISOString(), by, entry: structuredClone(entry), prev: this.#lines.at(-1)?.hash ?? START };
    const line = Object.freeze({ ...l, hash: digest(l) });
    this.#lines.push(line);
    return line;
  }
  get entries(): Entry[] { return this.#lines.map((l) => l.entry); }
  get lines(): readonly LogLine[] { return this.#lines; }
  static firstBroken(lines: readonly LogLine[]): number | null {
    let prev = START;
    for (const [i, l] of lines.entries()) {
      if (l.n !== i + 1 || l.prev !== prev || l.hash !== digest({ n: l.n, at: l.at, by: l.by, entry: l.entry, prev: l.prev })) return i + 1;
      prev = l.hash;
    }
    return null;
  }
}
