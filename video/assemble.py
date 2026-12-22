"""Join the recorded scenes and the narration: python video/assemble.py

The page fills the top 1920x960. Captions sit in a band under it, so they never cover the page.
Footage plays at its real speed.
"""
import json, re, subprocess, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK, OUT = HERE / "work", HERE / "out"
SCENES = ["s1", "s1b", "s2", "s3", "s4", "s5", "s6", "s7", "s8"]
LEAD, TAIL, FPS, BAND = 0.35, 0.6, 30, "0x0d352c"
STYLE = """[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV
Style: Band,Segoe UI Semibold,42,&H00FFFFFF,&H00000000,&H00000000,0,1,0,0,2,60,60,34

[Events]
Format: Start, End, Style, Text
"""


def run(*args, **kw):
    return subprocess.run([str(a) for a in args], check=True, capture_output=True, text=True, **kw)


def length(path):
    return float(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path).stdout)


def pictures(scene, total):
    """The recorded frames as an exact 30 frames a second: for each moment, the newest frame up to then."""
    folder = WORK / "frames" / scene
    data = json.loads((folder / "frames.json").read_text())
    frames, start, i = data["frames"], data["end"] - total, 0
    for n in range(round(total * FPS)):
        while i + 1 < len(frames) and frames[i + 1]["t"] <= start + n / FPS:
            i += 1
        yield (folder / frames[i]["file"]).read_bytes()


def build(scene):
    """One scene with its captions. The recorder keeps every scene to the length of its speech."""
    speech = length(WORK / f"{scene}.wav")
    total = round((speech + LEAD + TAIL) * FPS) / FPS
    parts, now, lines = pieces((HERE / "narration" / f"{scene}.txt").read_text(encoding="utf-8")), LEAD, []
    weight = sum(w for _, w in parts)
    for text, w in parts:
        lines.append((now, now + speech * w / weight - 0.04, text)); now += speech * w / weight
    (WORK / f"{scene}.ass").write_text(STYLE + "".join(f"Dialogue: {clock(a, 1)},{clock(b, 1)},Band,{t}\n" for a, b, t in lines), encoding="utf-8")
    out = WORK / f"{scene}.mp4"
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
        "-vf", f"scale=1920:960,pad=1920:1080:0:0:color={BAND},ass=work/{scene}.ass,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-threads", "3", str(out)], stdin=subprocess.PIPE, cwd=HERE)
    last = None
    for last in pictures(scene, total):
        ff.stdin.write(last)
    ff.stdin.close()
    if ff.wait():
        raise SystemExit(f"{scene} failed")
    print(f"{scene}: speech {speech:.1f}s, scene {total:.1f}s", flush=True)
    return out, total, lines


def pieces(text, limit=78):
    """(shown, weight) for each caption. The weight is how much there is to say, plus a pause after a sentence."""
    out = []
    for sentence in re.split(r"(?<=[.!?:])\s+(?=[^|}]*(?:\{|$))|(?<=[.!?:])\s+", text.strip()):
        while sentence:
            shown = re.sub(r"\{([^|]*)\|[^}]*\}", r"\1", sentence)
            part = sentence
            if len(shown) > limit:
                cut = max((m.end() for m in re.finditer(r",\s", sentence) if 24 < m.end() <= limit and sentence[: m.end()].count("{") == sentence[: m.end()].count("}")), default=0)
                if not cut:
                    cut = max(m.end() for m in re.finditer(r"\s", sentence) if m.end() <= limit and sentence[: m.end()].count("{") == sentence[: m.end()].count("}"))
                part = sentence[:cut]
            sentence = sentence[len(part):]
            said = re.sub(r"\{[^|]*\|([^}]*)\}", r"\1", part)
            out.append((re.sub(r"\{([^|]*)\|[^}]*\}", r"\1", part).strip(), len(said) + (9 if re.search(r"[.!?:]\s*$", part) else 3 if re.search(r",\s*$", part) else 0)))
    return out


def clock(s, ass):
    n = round(s * (100 if ass else 1000)); unit = 100 if ass else 1000
    h, m, sec, rest = n // (3600 * unit), n // (60 * unit) % 60, n // unit % 60, n % unit
    return f"{h}:{m:02}:{sec:02}.{rest:02}" if ass else f"{h:02}:{m:02}:{sec:02},{rest:03}"


def main():
    OUT.mkdir(exist_ok=True)
    with ThreadPoolExecutor(2) as pool:
        built = list(pool.map(build, SCENES))
    lines, at, sound = [], 0.0, []
    for scene, (_, total, spoken) in zip(SCENES, built):
        lines += [(at + a, at + b, t) for a, b, t in spoken]
        with wave.open(str(WORK / f"{scene}.wav")) as w:
            rate, size, body = w.getframerate(), w.getsampwidth() * w.getnchannels(), w.readframes(w.getnframes())
        before = b"\0" * (round(LEAD * rate) * size)
        sound.append((before + body).ljust(round(total * rate) * size, b"\0"))
        at += total
    with wave.open(str(WORK / f"{SCENES[0]}.wav")) as w, wave.open(str(WORK / "all.wav"), "wb") as out:
        out.setparams(w.getparams()); out.writeframes(b"".join(sound))
    (OUT / "kabla-demo.srt").write_text("\n".join(f"{i}\n{clock(a, 0)} --> {clock(b, 0)}\n{t}\n" for i, (a, b, t) in enumerate(lines, 1)), encoding="utf-8")
    joined, film = WORK / "joined.txt", OUT / "kabla-demo.mp4"
    joined.write_text("".join(f"file '{p.as_posix()}'\n" for p, _, _ in built))
    run("ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", joined, "-i", WORK / "all.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", "-ac", "2", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", film)
    print(f"kabla-demo.mp4: {length(film):.1f}s, {film.stat().st_size / 1e6:.1f} MB, {len(lines)} captions, longest {max(len(t) for _, _, t in lines)}")


main()
