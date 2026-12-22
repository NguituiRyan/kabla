"""Turns the sample documents into pictures for the film, with the place of each marked line, and cuts one bold font file.

python video/film/prepare.py
"""
import json
from pathlib import Path
import fitz
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT, OUT = HERE.parents[1], HERE / "assets"
OUT.mkdir(exist_ok=True)
marks = {}


def page(name, pdf, finds, scale=3.4):
    doc = fitz.open(ROOT / "cases/samples" / pdf); p = doc[0]
    p.get_pixmap(matrix=fitz.Matrix(scale, scale)).save(OUT / f"{name}.png")
    w, h = p.rect.width, p.rect.height
    marks[name] = {"size": [w, h]}
    for key, words in finds.items():
        rects = [r for word in words for r in p.search_for(word)[:1]]
        r = rects[0]
        for other in rects[1:]:
            r |= other
        marks[name][key] = [r.x0 / w, r.y0 / h, r.x1 / w, r.y1 / h]


page("invoice", "new-account/invoice.pdf", {"name": ["Lantau Bright Lighting Limited"], "goods": ["LED panel light", "736.00"], "total": ["Total USD 5,926.00"],
     "account": ["Account No.", "012-866-150631"], "digits": ["0631"], "phone": ["+852 0100 2231"], "deposit": ["USD 1,777.80"]})
page("order", "new-account/purchase-order.pdf", {})
page("hidden", "hidden-order/invoice.pdf", {})
p = fitz.open(ROOT / "cases/samples/hidden-order/invoice.pdf")[0]
marks["hidden"]["spans"] = [{"text": s["text"], "color": s["color"], "size": s["size"], "box": [s["bbox"][0] / p.rect.width, s["bbox"][1] / p.rect.height, s["bbox"][2] / p.rect.width, s["bbox"][3] / p.rect.height]}
                            for b in p.get_text("dict")["blocks"] for l in b.get("lines", []) for s in l["spans"] if s["color"] > 0xF0F0F0 and s["text"].strip()]


def close(name, pdf, area, scale, blank=None):
    """A sharp close-up of part of a page. blank leaves out one marked place."""
    doc = fitz.open(ROOT / "cases/samples" / pdf); p = doc[0]; w, h = p.rect.width, p.rect.height
    if blank:
        a, b, c, d = blank; p.draw_rect(fitz.Rect(a * w - .3, b * h - 1, c * w + 2, d * h + 1), color=None, fill=(1, 1, 1))
    p.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=fitz.Rect(area[0] * w, area[1] * h, area[2] * w, area[3] * h)).save(OUT / f"{name}.png"); marks[name] = {"area": area}


INV = "new-account/invoice.pdf"
close("near-name", INV, [.07, .035, .50, .135], 11); close("near-goods", INV, [.08, .225, .925, .31], 7); close("near-total", INV, [.66, .31, .925, .365], 14)
close("near-account", INV, [.075, .40, .42, .50], 16, marks["invoice"]["digits"])
close("near-account-full", INV, [.075, .40, .42, .50], 16)
close("near-hidden", "hidden-order/invoice.pdf", [.075, .925, .32, .98], 20)


def cut(weight, width, file):
    font = TTFont(ROOT / "dist/vendor/archivo.woff2")
    font = instancer.instantiateVariableFont(font, {"wght": weight, "wdth": width}); font.flavor = None; font.save(OUT / file)


cut(800, 88, "archivo-800.ttf"); cut(600, 100, "archivo-600.ttf"); cut(450, 100, "archivo-450.ttf")

# The emails, printed on a sheet.
W, H, S = 595, 842, 3.4
im = Image.new("RGB", (int(W * S), int(H * S)), "white"); d = ImageDraw.Draw(im); f = ImageFont.truetype(str(OUT / "archivo-450.ttf"), 38); y = 170
for line in (ROOT / "cases/samples/new-account/emails.txt").read_text(encoding="utf-8").splitlines():
    words, row = line.split(" "), ""
    for word in words:
        if d.textlength(f"{row} {word}", font=f) > W * S - 340:
            d.text((170, y), row, font=f, fill="#17211d"); y += 54; row = word
        else:
            row = f"{row} {word}".strip()
    d.text((170, y), row, font=f, fill="#17211d"); y += 54
    if y > H * S - 200:
        break
im.save(OUT / "emails.png")
(OUT / "marks.json").write_text(json.dumps(marks, indent=1), encoding="utf-8")
print(json.dumps(marks, indent=0)[:2600])
