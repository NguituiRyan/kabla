"""When every word is said, per scene, from the speech-to-text pass over the narration: writes assets/words.json."""
import json, re, wave
from pathlib import Path
HERE = Path(__file__).resolve().parent; WORK = HERE.parent / "work"
SCENES = ["s1", "s1b", "s2", "s3", "s4", "s5", "s6", "s7", "s8"]
said = json.loads((WORK / "asr/transcript.json").read_text(encoding="utf-8"))
at, out = 0.0, {}
for s in SCENES:
    with wave.open(str(WORK / f"{s}.wav")) as w: speech = w.getnframes() / w.getframerate()
    total = round((speech + 0.95) * 30) / 30
    out[s] = {"speech": round(speech, 3), "words": [[w["text"], round(w["start"] - at - 0.35, 2), round(w["end"] - at - 0.35, 2)] for w in said if at <= (w["start"] + w["end"]) / 2 < at + total]}
    at += total
(HERE / "assets/words.json").write_text(json.dumps(out), encoding="utf-8")
for s in SCENES: print(s, out[s]["speech"], " ".join(f"{w[0]}@{w[1]}" for w in out[s]["words"]))
