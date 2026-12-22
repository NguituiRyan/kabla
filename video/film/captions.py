"""Captions from the narration text and the moment each word is said: assets/captions.json and the .srt."""
import json, re
from pathlib import Path
HERE = Path(__file__).resolve().parent; NAR = HERE.parent / "narration"
SCENES = json.loads(re.search(r"SCENES = (\[\[.*?\]\]);", (HERE / "film.js").read_text(encoding="utf-8")).group(1))
words = json.loads((HERE / "assets/words.json").read_text(encoding="utf-8"))
LIMIT = 62


def split(text):
    """Caption lines: whole sentences where they fit, else cut at a comma or a space near the middle."""
    out = []
    for sentence in re.split(r"(?<=[.!?:])\s+", text.strip()):
        parts = [sentence]
        while max(len(p) for p in parts) > LIMIT:
            i = next(i for i, p in enumerate(parts) if len(p) > LIMIT); p = parts[i]
            cuts = [m.end() for m in re.finditer(r"\s", p)]; commas = [m.end() for m in re.finditer(r",\s", p) if 16 < m.end() < len(p) - 12]
            cut = min(commas or cuts, key=lambda c: abs(c - len(p) / 2)); parts[i:i + 1] = [p[:cut].strip(), p[cut:].strip()]
        out += parts
    return out


at, lines = 0.0, []
for s, lead, tail in SCENES:
    raw = (NAR / f"{s}.txt").read_text(encoding="utf-8"); shown = re.sub(r"\{([^|]*)\|[^}]*\}", r"\1", raw); said = words[s]["words"]; start = at + lead
    parts = split(shown)
    # Place each caption by its share of the letters said, then pull it to the nearest word that starts there.
    size = lambda x: len(re.sub(r"[^a-z0-9]", "", x.lower())); total = sum(size(p) for p in parts); heard = sum(size(w[0]) for w in said); done = 0
    begin = []
    for p in parts:
        want, seen = done / total * heard, 0; best = min(range(len(said)), key=lambda i: abs(sum(size(w[0]) for w in said[:i]) - want)); first = re.sub(r"[^a-z0-9$]", "", p.split()[0].lower())
        near = [i for i in range(max(0, best - 4), min(len(said), best + 5)) if re.sub(r"[^a-z0-9$]", "", said[i][0].lower()) == first]; begin.append(min(near, key=lambda i: abs(i - best)) if near else best); done += size(p)
    for i, p in enumerate(parts):
        a = start + max(0, said[begin[i]][1] + 0.05); b = start + (said[begin[i + 1]][1] + 0.03 if i + 1 < len(parts) else words[s]["speech"] + 0.25); lines.append({"a": round(a, 2), "b": round(b, 2), "text": p})
    at += round((lead + words[s]["speech"] + tail) * 30) / 30
(HERE / "assets/captions.json").write_text(json.dumps(lines, ensure_ascii=False), encoding="utf-8")
clock = lambda s: f"{int(s // 3600):02}:{int(s // 60) % 60:02}:{int(s) % 60:02},{round(s % 1 * 1000) % 1000:03}"
(HERE.parent / "out").mkdir(exist_ok=True); (HERE.parent / "out/kabla-demo.srt").write_text("\n".join(f"{i}\n{clock(l['a'])} --> {clock(l['b'])}\n{l['text']}\n" for i, l in enumerate(lines, 1)), encoding="utf-8")
print(len(lines), "captions, film", round(at, 2), "s"); [print(f"{l['a']:7.2f} {l['b'] - l['a']:5.2f}  {l['text']}") for l in lines]
