"""The soundtrack: the Kokoro narration, a music bed and effects. Everything but the voice is made here from sines and noise.
Writes video/work/film/raw.wav (48 kHz stereo). Every effect sits on something that happens in the picture.
`python sound.py 80 90` mixes only that piece, into piece.wav. The buffers are 32-bit and the filters run in blocks, so the whole mix stays under 500 MB."""
import json, re, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy import signal
HERE = Path(__file__).resolve().parent; WORK = HERE.parent / "work"; SR = 48000; R = np.random.default_rng(11)
SCENES = json.loads(re.search(r"SCENES = (\[\[.*?\]\]);", (HERE / "film.js").read_text(encoding="utf-8")).group(1)); WORDS = json.loads((HERE / "assets/words.json").read_text(encoding="utf-8"))
start, stop, at = {}, {}, 0.0
for s, lead, tail in SCENES: start[s] = at + lead; at += round((lead + WORDS[s]["speech"] + tail) * 30) / 30; stop[s] = at
TOTAL = at; PIECE = [float(x) for x in sys.argv[1:3]]; OFF = int(PIECE[0] * SR) if PIECE else 0; N = (int(PIECE[1] * SR) if PIECE else int(TOTAL * SR) + SR // 10) - OFF; BLOCK = 10 * SR
blank = lambda: np.zeros((N, 2), np.float32); blocks = lambda: ((i, min(N, i + BLOCK)) for i in range(0, N, BLOCK))
plain = lambda w: re.sub(r"[^a-z0-9$]", "", w.lower())
def say(s, word, nth=1): return start[s] + [w for w in WORDS[s]["words"] if plain(w[0]) == word][nth - 1][1] + 0.12

T = lambda d: np.arange(int(d * SR)) / SR
def band(x, lo=None, hi=None, order=2):
    if lo and hi: return signal.sosfilt(signal.butter(order, [lo, hi], "band", fs=SR, output="sos"), x)
    return signal.sosfilt(signal.butter(order, lo or hi, "high" if lo else "low", fs=SR, output="sos"), x)
noise = lambda d: R.standard_normal(int(d * SR))
def edge(x, a=0.004, b=0.02):
    n, m = max(1, int(a * SR)), max(1, int(b * SR)); x = x.copy(); x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m); return x
fx, send_fx = blank(), blank()
def put(buf, x, t, gain=1.0, pan=0.0, wet=0.0, send=None):
    i = int(t * SR) - OFF; x = x[max(0, -i):]; i = max(0, i); x = x[:max(0, N - i)]; l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    st = np.stack([x * l, x * r], 1) * gain * 1.41; st = st.astype(np.float32); buf[i:i + len(x)] += st
    if wet and send is not None: send[i:i + len(x)] += st * wet

# ---- effects
def thud(f=52, d=0.5, click=0.25): t = T(d); return edge(np.sin(2 * np.pi * (f * t + f * 1.6 * (1 - np.exp(-t * 26)) / 26)) * np.exp(-t * 9) + click * band(noise(d), 300, 2600) * np.exp(-t * 70) * 0.5, 0.002)
def knock(f=190, d=0.22): t = T(d); return edge((np.sin(2 * np.pi * f * t) * np.exp(-t * 34) + 0.5 * np.sin(2 * np.pi * f * 2.71 * t) * np.exp(-t * 55)) + 0.18 * band(noise(d), 900, 5000) * np.exp(-t * 120), 0.001)
def tick(f=2100, d=0.07): t = T(d); return edge(0.6 * np.sin(2 * np.pi * f * t) * np.exp(-t * 110) + 0.5 * band(noise(d), 1500, 7000) * np.exp(-t * 200), 0.0005)
def clank(d=0.28): t = T(d); return edge(sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * k) for f, a, k in [(620, .5, 22), (1430, .35, 26), (2390, .25, 34), (3710, .15, 48)]) + 0.35 * band(noise(d), 1200, 6000) * np.exp(-t * 130), 0.0006)
def coin(d=0.7, f=1.0): t = T(d); return edge(sum(a * np.sin(2 * np.pi * h * f * t + p) * np.exp(-t * k) for h, a, k, p in [(3120, .5, 9, 0), (4870, .4, 12, 1), (7310, .28, 17, 2), (9640, .14, 24, 3)]) + 0.2 * band(noise(d), 4000, 12000) * np.exp(-t * 160), 0.0005)
def whoosh(d=0.7, lo=260, hi=2400, peak=0.6):
    x, t = noise(d), np.linspace(0, 1, int(d * SR)); out = np.zeros_like(x); B = [lo * (hi / lo) ** (i / 5) for i in range(6)]
    for i in range(5): c = i / 4; out += band(x, B[i], B[i + 1]) * np.exp(-((t / peak * (0.5 if t is None else 1) - (0.35 + 0.65 * c)) / 0.33) ** 2)
    return edge(out * np.where(t < peak, (t / peak) ** 1.6, ((1 - t) / (1 - peak)) ** 1.8), 0.01, 0.03)
def paper(d=0.35): t = np.linspace(0, 1, int(d * SR)); fl = band(np.abs(noise(d)), None, 38); fl = fl / fl.max(); return edge(band(noise(d), 1400, 9000) * np.clip(fl, 0, 1) ** 1.4 * np.sin(np.pi * t) ** 0.7, 0.004)
def pen(d=0.45): t = np.linspace(0, 1, int(d * SR)); return edge(band(noise(d), 2200, 7800) * (0.55 + 0.45 * np.sin(2 * np.pi * 7 * t)) * np.sin(np.pi * t) ** 0.4, 0.01)
def mouse(): x = np.zeros(int(0.12 * SR)); a, b = tick(1700, 0.04), tick(2300, 0.03); x[:len(a)] += a; i = int(0.07 * SR); x[i:i + len(b)] += 0.6 * b; return x
def key(): return edge(0.7 * tick(900 + 500 * R.random(), 0.06) + 0.4 * knock(240, 0.06)[: int(0.06 * SR)], 0.0005)
def bell(d=0.95): t = T(d); trem = 0.5 + 0.5 * signal.square(2 * np.pi * 21 * t, 0.5); trem = band(trem, None, 160); return edge(sum(a * np.sin(2 * np.pi * f * t) for f, a in [(1180, .5), (1490, .45), (2960, .2), (4120, .1)]) * trem * np.minimum(1, (d - t) * 6), 0.004)
def riser(d=1.4): t = np.linspace(0, 1, int(d * SR)); return edge(band(noise(d), 500, 6000) * t ** 3 + 0.35 * np.sin(2 * np.pi * np.cumsum(90 + 260 * t ** 2) / SR) * t ** 2, 0.02, 0.012)
def FX(x, t, g=0.2, pan=0.0, wet=0.15): put(fx, x, t, g, pan, wet, send_fx)

CUT = .9; FX(thud(40, .8, .2), 0.0, .3, 0, .3)
for i in range(16): FX(tick(1500 + 500 * R.random(), .05), .02 + .6 * (i / 15) ** .85, .06 + .03 * i / 15, -.1, .05)
FX(clank(), .66, .17, 0); FX(whoosh(.9, 200, 1500), CUT - .15, .15, -.2); FX(paper(.6), CUT + .35, .16, -.1); FX(thud(70, .3, .4), CUT + 1.12, .14)
for w, late in [("name", .05), ("goods", 0), ("goods", .2), ("goods", .4), ("total", .05)]: FX(pen(.26), say("s1", w) + late, .07, .25); FX(tick(1250, .05), say("s1", w) + late + .24, .05, .25)
bank, ch = say("s1", "bank"), say("s1", "changed"); FX(whoosh(.7), bank - .6, .1)
for i in range(26): k = i / 25; FX(tick(1500 + 500 * R.random(), .05), bank + (ch + .02 - bank) * (k ** .85), .055 + .03 * k, -.15, .05)
FX(clank(), ch + .04, .16, -.1); FX(pen(.36), ch + .06, .06, -.1); pay = say("s1", "pay")
for i in range(9): FX(coin(.5, .92 + .16 * R.random()), pay + .32 + i * .185, .05, -.2); FX(knock(120, .15), pay + .36 + i * .185, .06, -.2)
FX(whoosh(.9, 120, 700, .4), say("s1", "thief") - .1, .16); FX(thud(38, 1.1, 0), say("s1", "thief") + .05, .34, 0, .3)
on, bil, hk = say("s1b", "$3"), say("s1b", "billion"), say("s1b", "hong"); FX(thud(44, .9, .3), stop["s1"] + .02, .3, 0, .3); FX(whoosh(1.0), on - .85, .13, -.3)
for i in range(4): FX(thud(58, .4, .6), on - .26 + i * .055 + .26, .16, -.3 + i * .1)
for i in range(7): FX(knock(170 + 14 * i, .2), bil - .12 + i * .055 + .26, .1, .1 + i * .07)
for i in range(70): FX(coin(.35, .85 + .4 * R.random()), on + .25 + R.random() * 1.75, .012 + .012 * R.random(), R.random() * 1.6 - .8, .25)
FX(whoosh(.8), hk - .45, .1, .3)
for i in range(5): FX(knock(230 + 40 * i, .18), hk + .12 + i * .09, .07, [-.5, .6, -.6, -.45, -.3][i])
FX(whoosh(1.0, 160, 1600), say("s1b", "was") + .3, .12)
hit = say("s2", "cabla") - .12; FX(whoosh(.5), hit - .3, .1)
for i in range(5): FX(thud(62, .45, .6), hit + i * .07 + .3, .19 if i == 0 else .12, -.3 + i * .14)
bump = say("s2", "before", 2) + .05; FX(edge(band(noise(1.9), 90, 420) * np.linspace(.2, 1, int(1.9 * SR)), .3, .02), bump - 1.92, .07, -.6, .05); FX(clank(), bump, .17, -.35); FX(coin(.8, .8), bump, .08, -.35); FX(coin(1.0, .7), bump + .85, .07, -.45)
for w in ["order", "invoice", "emails"]: FX(whoosh(.75, 400, 3200), say("s2", w) - .2, .1, -.3, .1); FX(paper(.4), say("s2", w) - .1, .09, -.3)
L0 = stop["s2"] - .35 - json.loads((HERE / "assets/app/live/set.json").read_text(encoding="utf-8"))["shots"][-2]["t"]
for c in json.loads((HERE / "assets/app/live/set.json").read_text(encoding="utf-8"))["clicks"]:
    if start["s2"] < L0 + c["t"] < stop["s2"]: FX(mouse(), L0 + c["t"], .11, .05, .02)
for w, p in [("book", -.2), ("company", 0), ("banks", .2)]: FX(whoosh(.8), say("s2", w) - .75, .1, p)
FX(paper(.4), say("s2", "book") - .1, .08); FX(paper(.3), say("s2", "company") - .3, .1); FX(knock(200, .2), say("s2", "company") + .18, .1); FX(thud(66, .4, .2), say("s2", "banks") - .1, .11); FX(whoosh(.9), say("s2", "these") - .05, .1)
slam = say("s3", "not") + .03; FX(whoosh(.45, 200, 1800, .92), slam - .44, .2); FX(thud(42, .9, .9), slam, .62, 0, .35); FX(knock(110, .3), slam, .4, 0, .3); FX(paper(.3), slam + .03, .12)
a0, b0 = say("s3", "0631") - .18, say("s3", "double") - .15; FX(whoosh(.8), say("s3", "for"), .09)
for i in range(4): FX(knock(150, .25), a0 + i * .26 + .16, .15, -.4 + i * .1); FX(knock(210, .25), b0 + i * .17 + .16, .14, .2 + i * .1)
FX(whoosh(.9), b0 - .7, .1, .2); FX(clank(), b0 + 1.12, .13)
FX(mouse(), say("s3", "press") + .42, .14, .1, .02); FX(whoosh(.6), say("s3", "press") + .5, .09, -.2); FX(pen(.4), say("s3", "press") + 1.05, .05, -.2)
FX(bell(.85), stop["s3"] + .1, .05, .05, .3); FX(bell(.85), stop["s3"] + 1.15, .05, .05, .3)
use, nev, let = say("s4", "use"), say("s4", "never"), say("s4", "let"); FX(whoosh(.75), use - .15, .1, -.3); FX(pen(.6), use + .35, .055, -.2); FX(whoosh(.75), nev - .1, .1, .3); FX(pen(.28), nev + .62, .09, .25); FX(pen(.28), nev + .92, .09, .3)
FX(whoosh(.9), let - .35, .09, -.2); FX(clank(.2), let - .2, .14, -.1); FX(knock(300, .15), let - .12, .1, -.1)
call = say("s4", "8836") - .3; FX(mouse(), call + .25, .11, .05, .02)
for d in [.55, .85, 1.15, 1.45]: FX(key(), call + d, .16, .05, .03)
for d in [1.62, 1.7, 1.79]: FX(key(), call + d, .1, .1, .03)
FX(mouse(), call + 2.35, .12, 0, .02); FX(thud(60, .4, .4), call + 2.8, .16); dep = say("s4", "deposit"); FX(whoosh(.8), dep - .65, .1)
for i in range(4): FX(tick(1700, .06), dep + .03 + i * .24, .12, -.45 + i * .3); FX(edge(np.sin(2 * np.pi * 120 * T(.4)) * np.exp(-T(.4) * 7), .01), dep + .1 + i * .24, .03, -.45 + i * .3)
FX(coin(.9, .85), say("s4", "shop"), .09, 0, .3); FX(knock(260, .12), say("s4", "shop"), .06)
but, whi = say("s5", "but"), say("s5", "white"); FX(whoosh(1.0), but - .1, .1, .1); FX(coin(.9, .55), whi + .02, .045, -.1, .4); FX(riser(1.3), say("s5", "telling") - .1, .06, 0, .3)
cab = say("s5", "cabla"); FX(thud(48, .7, .5), cab - .04, .26, 0, .3); FX(mouse(), cab + 1.3, .12, .1, .02); FX(whoosh(.6), cab + 1.32, .09, -.2); FX(whoosh(.6), say("s5", "holds") - .05, .09, .2); FX(thud(46, .6, .6), say("s5", "holds") + .42, .26)
for t in [say("s6", "talk") - .05, say("s6", "into") + .02, say("s6", "into") + .77]: FX(paper(.25), t - .05, .1, -.4); FX(clank(), t + .3, .16, 0); FX(knock(160, .2), t + .3, .12)
FX(whoosh(.7), say("s6", "because") + .15, .11, -.6)
ev, dec = say("s6", "gathers"), say("s6", "decides"); land = [ev - .38 + i * .56 for i in range(3)]
for q in land: FX(paper(.25), q - .36, .1, -.5); FX(knock(260, .12), q, .08, -.4)
for i, q in enumerate([land[0] + .04, land[0] + .22, land[1] + .04, land[1] + .22, land[2] + .06, dec + .12]): FX(clank(.2), q + .08, .13 + .014 * i, .05)
FX(thud(50, .5, .4), dec + .2, .24)
for i in range(2): FX(knock(210, .15), say("s6", "only") - .08 + i * .12, .08, .4)
for w, p in [("book", .45), ("call", .5)]: FX(whoosh(.45), say("s6", w) - .48, .06, p); FX(clank(.22), say("s6", w) + .0, .13, p)
clr = say("s6", "clear"); FX(clank(.25), clr + .2, .15, .4)
for i in range(9): FX(tick(1900, .05), clr + .34 + .75 * (i / 8) ** .8, .08, .05)
and_ = say("s6", "and"); FX(whoosh(.8), and_ - .4, .1)
for i in range(6): FX(coin(.4, .62 + .05 * i), and_ + .05 + i * .07, .022, -.6 + i * .24, .3)
FX(whoosh(1.0, 160, 1500), say("s6", "pays") - .85, .12, .2); FX(thud(40, 1.0, .2), say("s6", "pays") + .1, .26, .1, .35)
for i in range(58): FX(paper(.12), stop["s6"] - .1 + i * .031, .03, -.5, .05); FX(paper(.12), stop["s6"] + .65 + i * .031, .03, .5, .05)
flag, end = say("s7", "flagged"), say("s7", "ones")
for i in range(80): FX(knock(130 + 60 * R.random(), .1), flag + (i / 79) * (end - flag - .1), .05, -.7 + 1.4 * i / 79, .06)
one, two = say("s7", "one"), say("s7", "two"); FX(whoosh(.5), one - .3, .1)
for i in range(2): FX(thud(56, .45, .6), two - .35 + i * .07 + .28, .18, .4)
FX(clank(), two + .15, .12); fast = say("s7", "faster") - .25; FX(whoosh(1.0, 300, 1800, .9), fast, .07, .1); FX(tick(1500, .08), fast + 3 / 17, .13, -.1); FX(tick(1100, .08), fast + 16 / 17, .15, .2)
claim = say("s7", "claim") - .05; FX(whoosh(.5, 200, 1200, .8), claim, .08)
for i in range(3): FX(thud(60, .4, .6), claim + .42 + i * .07, .09, [-.3, 0, .3][i])
drop = say("s7", "the") + .02; FX(whoosh(.4, 180, 1500, .9), drop - .08, .14); FX(thud(38, 1.1, .6), drop + .3, .42, 0, .35); FX(knock(120, .3), drop + .3, .2, 0, .3); first, last = say("s7", "random") - .1, say("s7", "times") + .35
for i in range(1500): FX(knock(170 + 320 * R.random(), .05), first + (last - first) * i / 1500 + .01 * R.random(), .012 + .012 * R.random(), -.8 + .7 * R.random(), .08)
for i in range(6): FX(whoosh(.8, 180, 1200), first - .3 + i * (last - first) / 6, .05, -.7)
FX(thud(46, .9, .7), say("s7", "never") + .35, .36, .4, .35)
FX(whoosh(.6), stop["s7"] - .15, .09, -.4); FX(knock(240, .15), stop["s7"] + .2, .1, -.3); zh = say("s8", "traditional") - .15; FX(whoosh(.6), zh - .02, .09, .4); FX(knock(260, .15), zh + .6, .1, .3)
c0, third = say("s8", "a", 2) - .12, say("s8", "third") - .15; FX(thud(80, .35, .5), c0 + .3, .15); FX(coin(1.0, .6), c0 + .3, .08); FX(clank(.2), third - .05, .15); FX(whoosh(.5), third, .07, .2)
FX(knock(110, .3), say("s8", "it", 2) - .05, .14); FX(whoosh(1.6, 160, 1300, .8), say("s8", "that") - .1, .09, -.3); pin = say("s8", "nairobi") - .22; FX(thud(58, .5, .7), pin + .26, .26, -.1, .25)
for w in ["demo", "code", "every"]: FX(whoosh(.35, 400, 2600, .85), say("s8", w) - .32, .07); FX(knock(150, .22), say("s8", w) + .1, .15)
for w, n in [("check", 2), ("before", 1), ("you", 1), ("pay", 1)]: FX(thud(56, .5, .7), say("s8", w, n) + .04, .22 if w != "before" else .3)
seal = say("s8", "pay") + .62; FX(whoosh(.35, 200, 1800, .92), seal - .3, .13, .3); FX(thud(42, 1.2, .9), seal, .5, .2, .4); FX(knock(110, .3), seal, .25, .2, .3)

def room(target, x, d, cut, gain):
    """Adds the echo of x to target, block by block."""
    n = int(d * SR); t = np.arange(n) / SR
    for c in (0, 1):
        ir = band(band(np.random.default_rng(50 + c).standard_normal(n) * np.exp(-t * 6.2 / d), 180), None, cut); ir[: int(.012 * SR)] = 0; ir = (gain * ir / np.sqrt((ir ** 2).sum())).astype(np.float32)
        for a, b in blocks(): y = signal.fftconvolve(x[a:b, c], ir); e = min(N, a + len(y)); target[a:e, c] += y[: e - a]
room(fx, send_fx, 1.5, 6500, .6); del send_fx
bed, send_bed = blank(), blank()

# ---- music: 96 beats a minute, four beats to a bar, one chord a bar
BEAT = 60 / 96; BAR = 4 * BEAT; hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def pluck(m, d=1.9, bright=1.0): t = T(d); f = hz(m); return edge(sum((bright ** (h - 1)) / h ** 1.5 * np.sin(2 * np.pi * f * h * (1 + .0004 * h * h) * t) * np.exp(-t * (1.9 + 1.15 * h) * (f / 330) ** .35) for h in range(1, 8)) + .03 * band(noise(d), 700, 3000) * np.exp(-t * 90), .003, .08)
def pad(notes, d, cut=900): t = T(d + 1.2); x = sum(signal.sawtooth(2 * np.pi * hz(m) * c * t + 6.28 * R.random()) for m in notes for c in (.9965, 1.0, 1.0038)); x = band(band(x, None, cut), None, cut * 1.6) / (len(notes) * 3); env = np.minimum(1, t / .7) * np.minimum(1, (d + 1.2 - t) / 1.2); return x * env
def sub(m, d): t = T(d); f = hz(m); return edge((np.sin(2 * np.pi * f * t) + .22 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 1.1), .012, .06)
def kick(): t = T(.34); return edge(np.sin(2 * np.pi * (46 * t + 5.2 * (1 - np.exp(-t * 34)))) * np.exp(-t * 11), .002)
def shaker(): return edge(band(noise(.09), 5200, 12000) * np.exp(-T(.09) * 48), .006)
CH = {"Dm": (38, [57, 62, 65, 69, 72]), "Bb": (34, [58, 62, 65, 69, 74]), "F": (41, [57, 60, 65, 69, 72]), "C": (36, [55, 60, 64, 67, 72]), "Gm": (43, [58, 62, 67, 70, 74]), "A": (33, [57, 61, 64, 69, 73]), "Am": (33, [57, 60, 64, 67, 72])}
def section(t):
    """Chords, and how much of each part plays, by scene."""
    if t < stop["s1"]: return ["Dm", "Dm", "Bb", "A"], dict(arp=.55, pad=.8, sub=.9, kick=0, shake=.5, bright=.55)
    if t < stop["s1b"]: return ["Dm", "Bb", "Gm", "A"], dict(arp=.4, pad=1, sub=1, kick=.6, shake=.4, bright=.5)
    if t < stop["s2"]: return ["F", "C", "Dm", "Bb"], dict(arp=1, pad=.8, sub=.9, kick=.75, shake=.8, bright=.8)
    if t < stop["s3"]: return ["Dm", "Bb", "Gm", "A"], dict(arp=.7, pad=.9, sub=1, kick=.6, shake=.6, bright=.6)
    if t < stop["s4"]: return ["Bb", "F", "Gm", "C"], dict(arp=.8, pad=1, sub=.8, kick=.35, shake=.5, bright=.65)
    if t < stop["s5"]: return ["Dm", "Dm", "Bb", "A"], dict(arp=.45, pad=1, sub=1, kick=0, shake=.35, bright=.45)
    if t < stop["s6"]: return ["Dm", "F", "C", "Gm"], dict(arp=.9, pad=.8, sub=1, kick=.8, shake=.9, bright=.7)
    if t < stop["s7"]: return ["Dm", "Bb", "F", "C"], dict(arp=1, pad=.9, sub=1, kick=.95, shake=1, bright=.8)
    return ["F", "C", "Dm", "Bb"], dict(arp=1, pad=1, sub=.9, kick=.75, shake=.8, bright=.9)
last_hit = seal; PAT = [0, 2, 4, 1, 3, 2, 4, 3]; k, bars = 0, int(np.ceil(TOTAL / BAR)); wait = (slam - .4, slam + BAR * .55)
for b in range(bars):
    t0 = b * BAR; prog, mix = section(t0 + .1)
    if t0 > last_hit - BAR * .5: break
    root, ch_ = CH[prog[b % 4]]; put(bed, pad(ch_[:4], BAR, 700 + 700 * mix["bright"]), t0, .17 * mix["pad"], 0, .5, send_bed)
    for q in (0, 2.5): put(bed, sub(root, BEAT * (2.4 if q == 0 else 1.4)), t0 + q * BEAT, .2 * mix["sub"] * (1 if q == 0 else .7))
    for i in range(8):
        t1 = t0 + i * BEAT / 2
        if wait[0] < t1 < wait[1]: continue
        if R.random() < .55 + .45 * mix["arp"]: put(bed, pluck(ch_[PAT[(i + b) % 8]] + (12 if i in (3, 6) and mix["bright"] > .6 else 0), 1.8, .55 + .4 * mix["bright"]), t1 + .006 * R.random(), .115 * mix["arp"] * (1 if i % 2 == 0 else .72), [-.35, .3, -.15, .4, -.4, .2, .1, -.25][i], .35, send_bed)
        put(bed, shaker(), t1 + BEAT / 4, .03 * mix["shake"] * (1.3 if i % 2 else .8), .35, .1, send_bed)
    for q in (0, 2):
        if mix["kick"] and not wait[0] < t0 + q * BEAT < wait[1]: put(bed, kick(), t0 + q * BEAT, .23 * mix["kick"])
for m, g, p in [(29, .3, 0), (41, .22, 0), (57, .13, -.3), (60, .13, .3), (65, .13, -.15), (69, .12, .2), (72, .1, .35), (77, .09, -.35)]: put(bed, sub(m, 4.4) if m < 50 else pluck(m, 4.6, .85), last_hit + .01, g, p, .6, send_bed)
put(bed, pad([53, 57, 60, 65], TOTAL - last_hit - 1.0, 900), last_hit, .17, 0, .6, send_bed)

room(bed, send_bed, 2.4, 5200, .55); del send_bed

def run(x, lo=None, hi=None):
    """The same filter as band(), over a long track in blocks. Gives each block as it is done."""
    sos = signal.butter(2, [lo, hi] if lo and hi else lo or hi, "band" if lo and hi else "high" if lo else "low", fs=SR, output="sos"); z = np.zeros((len(sos), 2))
    for a, b in blocks(): y, z = signal.sosfilt(sos, x[a:b], zi=z); yield a, b, y
voice = np.zeros(N, np.float32)
for s, *_ in SCENES:
    i = int(start[s] * SR) - OFF; x, sr = sf.read(WORK / f"{s}.wav", dtype="float32"); x = signal.resample_poly(x if x.ndim == 1 else x.mean(1), SR // sr, 1); x = x[max(0, -i):]; i = max(0, i); x = x[: max(0, N - i)]; voice[i:i + len(x)] += x
for a, b, y in run(voice, 75): voice[a:b] = y
loud = [voice[a:b][np.abs(voice[a:b]) > .012].astype(float) for a, b in blocks()]; voice *= .11 / np.sqrt(max(1e-9, sum((q ** 2).sum() for q in loud)) / max(1, sum(len(q) for q in loud))); del loud
# The bed and the effects step back while the voice speaks. The voice is watched a thousand times a second, which is plenty for a curve this slow.
STEP = SR // 1000; on_air = (np.abs(voice[: N // STEP * STEP]).reshape(-1, STEP) > .012).mean(1); duck = np.clip(1.5 * signal.sosfiltfilt(signal.butter(2, 3.2, "low", fs=1000, output="sos"), on_air), 0, 1)
envelope = lambda a, b: np.interp((np.arange(a, b) + .5) / STEP - .5, np.arange(len(duck)), duck)
for c in (0, 1):
    for a, b, mid in run(bed[:, c], 900, 4200): env = envelope(a, b); bed[a:b, c] = (bed[a:b, c] - .45 * env * mid) * (1 - .56 * env); fx[a:b, c] *= 1 - .3 * env
LEVEL = dict(bed=.56, fx=1.0); tally = {}; bed *= LEVEL["bed"]; fx *= LEVEL["fx"]; peak = 0
def count(name, x): s, n = tally.get(name, (0, 0)); tally[name] = s + float((x.astype(float) ** 2).sum()), n + x.size
for a, b in blocks():
    env = envelope(a, b); talk, still = env > .8, env < .1; count("voice", voice[a:b][talk]); count("bed under it", bed[a:b][talk]); count("effects under it", fx[a:b][talk]); count("bed alone", bed[a:b][still])
    fade = np.minimum(1, (TOTAL - (np.arange(a, b) + OFF) / SR) / 1.6).clip(0, 1)[:, None] ** 1.4; bed[a:b] = voice[a:b, None] + (bed[a:b] + fx[a:b]) * fade; peak = max(peak, float(np.abs(bed[a:b]).max()))
print(", ".join(f"{k} {10 * np.log10(s / max(1, n) + 1e-18):.1f} dB" for k, (s, n) in tally.items()), f"peak {20 * np.log10(peak):.1f}, {N / SR:.2f} s")
out = WORK / "film" / ("piece.wav" if PIECE else "raw.wav"); bed /= max(1, peak * 1.02); sf.write(out, bed, SR, subtype="FLOAT"); print("wrote", out.name)
