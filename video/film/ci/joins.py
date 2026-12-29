"""Looks for faults where the parts meet: the picture must not jump more at a join than in the frames around it. Also counts frames and finds black ones."""
import subprocess, sys
import numpy as np
w, h = 240, 136; raw = subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.uint8).reshape(-1, h, w); d = np.array([np.abs(x[i].astype(np.int16) - x[i - 1]).mean() for i in range(1, len(x))])
print(len(x), "frames"); bad = 0
for f in range(300, len(x), 300):
    near = np.concatenate([d[f - 5 : f - 1], d[f : f + 4]]); jump = d[f - 1]; odd = jump > 2.5 * near.max() + 0.6; bad += odd; print(f"join at {f / 30:6.1f} s: {jump:5.2f}, around it {near.max():5.2f}", "LOOK" if odd else "ok")
dark = [i for i in range(len(x)) if x[i].mean() < 4]; same = int((d < 0.02).sum())
print("joins to look at:", int(bad)); print("dark frames:", len(dark), dark[:3], dark[-3:]); print("frames equal to the one before:", same); print("cuts:", [round((i + 1) / 30, 2) for i in np.where(d > 22)[0]])
