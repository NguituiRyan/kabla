"""Voice the narration with the local Kokoro voice (af_heart): python video/narrate.py [s3 s5 ...]

{shown|said} in a text file is shown one way in the captions and read another way by the voice.
"""
import os, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TEXTS, WORK = HERE / "narration", HERE / "work"
WORK.mkdir(exist_ok=True)
for scene in sys.argv[1:] or [f"s{i}" for i in range(1, 9)]:
    said = re.sub(r"\{([^|]*)\|([^}]*)\}", r"\2", (TEXTS / f"{scene}.txt").read_text(encoding="utf-8")).strip()
    text = WORK / f"{scene}.said.txt"
    text.write_text(said, encoding="utf-8")
    subprocess.run(f'npx hyperframes tts --text-file "{text}" --voice af_heart -o "{WORK / (scene + ".wav")}"', shell=True, check=True, env=dict(os.environ), stdout=subprocess.DEVNULL)
    print(scene, "voiced", flush=True)
