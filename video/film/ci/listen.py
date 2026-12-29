"""Listens to the finished mix with an open speech-to-text model: are the words clear, and does each caption start with its first word?"""
import json, re
import numpy as np, soundfile as sf
from scipy.signal import resample_poly
from pathlib import Path
from faster_whisper import WhisperModel
V = Path(__file__).resolve().parents[2]; F = V / "work/film"; a, rate = sf.read(F / "raw.wav", always_2d=True); ear = resample_poly(a.mean(1), 16000, rate).astype(np.float32)
said = [w for s in WhisperModel("small.en", compute_type="int8").transcribe(ear, word_timestamps=True, language="en", condition_on_previous_text=False)[0] for w in s.words]
plain = lambda w: re.sub(r"[^a-z0-9$]", "", w.lower()); caps = json.loads((V / "film/assets/captions.json").read_text(encoding="utf-8")); off = []
for c in caps:
    heard = [w for w in said if c["a"] - 0.5 <= (w.start + w.end) / 2 < c["b"] + 0.4]; first = plain(c["text"].split()[0]); hit = [w for w in heard if plain(w.word) == first]; near = min(hit, key=lambda w: abs(w.start - c["a"])) if hit else None
    gap = near.start - c["a"] if near else None; off.append(abs(gap)) if near else None
    print(f"{c['a']:7.2f} {'  ?  ' if gap is None else f'{gap:+5.2f}'} {'LOOK' if gap is None or abs(gap) > 0.35 else 'ok  '} {c['text']}  | heard: {''.join(w.word for w in heard).strip()}")
print(f"{len(off)} of {len(caps)} captions matched to a heard word, largest gap {max(off):.2f} s")
