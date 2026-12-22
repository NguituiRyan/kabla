"""python video/film/sheet.py out.png columns picture ... : a contact sheet."""
import sys
from PIL import Image
out, cols, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]; w = 1980 // cols - 6; h = w * 9 // 16
s = Image.new("RGB", (cols * (w + 6), -(-len(files) // cols) * (h + 6)), "#777")
for i, f in enumerate(files): s.paste(Image.open(f).convert("RGB").resize((w, h), Image.LANCZOS), (i % cols * (w + 6), i // cols * (h + 6)))
s.save(out)
