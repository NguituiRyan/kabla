"""Joins the rendered parts, sets the loudness, and writes the film (for YouTube), a small copy (for the email) and the sheets to check it with."""
import json, re, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]; WORK = ROOT / "video/work/film"; OUT = ROOT / "video/out"; TARGET, PEAK = -15.0, -1.5
def ff(*a, log=False):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-y", *map(str, a)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode: sys.exit(r.stderr[-1500:])
    return r.stderr
raw = WORK / "raw.wav"; ask = f"loudnorm=I={TARGET}:TP={PEAK}:LRA=11"
m = json.loads(re.findall(r"\{[^{}]+\}", ff("-i", raw, "-af", ask + ":print_format=json", "-f", "null", "-"))[-1])
ff("-i", raw, "-af", f"{ask}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true", "-ar", 48000, WORK / "sound.wav")
parts = sorted(WORK.glob("part-?????.mp4")); (WORK / "parts.txt").write_text("".join(f"file '{p.name}'\n" for p in parts))
ff("-f", "concat", "-safe", 0, "-i", WORK / "parts.txt", "-c", "copy", WORK / "picture.mp4")
sound = ["-c:a", "aac", "-b:a", "256k", "-ar", 48000, "-ac", 2]; tags = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
ff("-i", WORK / "picture.mp4", "-i", WORK / "sound.wav", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "medium", "-crf", 17, "-maxrate", "24M", "-bufsize", "48M", *tags, *sound, "-shortest", OUT / "kabla-demo.mp4")
print("film", round((OUT / "kabla-demo.mp4").stat().st_size / 1e6, 1), "MB")
if "--email" in sys.argv:  # 14 MB, so that the film and the slides fit in one email
    rate = f"{int(14e6 * 8 / 149.67 / 1000 - 100)}k"; small = ["-c:v", "libx264", "-preset", "medium", "-b:v", rate, "-vf", "scale=1280:-2:flags=lanczos", "-passlogfile", WORK / "pass"]
    ff("-i", OUT / "kabla-demo.mp4", *small, "-pass", 1, "-an", "-f", "null", "-"); ff("-i", OUT / "kabla-demo.mp4", *small, "-pass", 2, *tags, "-c:a", "aac", "-b:a", "96k", OUT / "kabla-demo-email.mp4")
    print("email copy", round((OUT / "kabla-demo-email.mp4").stat().st_size / 1e6, 1), "MB")
print("\n".join(l.strip() for l in ff("-i", OUT / "kabla-demo.mp4", "-map", "0:a", "-af", "ebur128=peak=true", "-f", "null", "-").splitlines()[-12:]))
