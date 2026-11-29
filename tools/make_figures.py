#!/usr/bin/env python3
"""Render the research-page figures (light + dark PNGs) from paper PDFs.

    python3 tools/make_figures.py                 # all figures in tools/figures.json
    python3 tools/make_figures.py tng_montage     # only the named outputs

Source PDFs live outside the repo (default: ../figure_sources next to the repo; override
with FIG_SRC=/path).  For each manifest entry this writes

    figures/<out>.png        the figure as published (white background)
    figures/<out>-dark.png   a dark-mode version for the black page

Options: "crop" [x0, y0, x1, y1] (page fractions), "trim": true (cut white margins),
"width" (px), "parts" (stitch crops).  Sources may be PDF or PNG/JPG.

Dark modes:
    "invert"  reprint on black paper (see to_dark): white paper becomes black, black ink
              becomes light grey, and coloured data keep their colour (very dark colours are
              lightened just enough to read on black).
    "keep"    leave the figure as it is (for photographs or figures that are already dark);
              the page shows it on a white card in dark mode.
"""
import json
import os
import sys

import fitz  # PyMuPDF
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT_DIR = os.path.join(REPO, "figures")
SRC_DIR = os.environ.get("FIG_SRC", os.path.join(os.path.dirname(REPO), "figure_sources"))

WIDTH = 2000        # default output width in px (sharp in the full-screen viewer)
L_MAX_DARK = 91.0   # lightest tone in dark mode (~#e8e8e8, the page's ink)
MAX_COLORS = 256    # palette size for plot PNGs (keeps files small)

# ---------- sRGB <-> CIE Lab (D65) ----------
_M = np.array([[0.4124564, 0.3575761, 0.1804375],
               [0.2126729, 0.7151522, 0.0721750],
               [0.0193339, 0.1191920, 0.9503041]])
_MI = np.linalg.inv(_M)
_WHITE = np.array([0.95047, 1.0, 1.08883])


def _lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _gam(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - 0.055)


def _f(t):
    d = 6 / 29
    return np.where(t > d ** 3, np.cbrt(t), t / (3 * d * d) + 4 / 29)


def _fi(t):
    d = 6 / 29
    return np.where(t > d, t ** 3, 3 * d * d * (t - 4 / 29))


def rgb_to_lab(rgb):
    xyz = _lin(rgb) @ _M.T / _WHITE
    fx, fy, fz = _f(xyz[..., 0]), _f(xyz[..., 1]), _f(xyz[..., 2])
    return np.stack([116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)], axis=-1)


def lab_to_rgb(lab):
    fy = (lab[..., 0] + 16) / 116
    fx = fy + lab[..., 1] / 500
    fz = fy - lab[..., 2] / 200
    xyz = np.stack([_fi(fx), _fi(fy), _fi(fz)], axis=-1) * _WHITE
    return _gam(xyz @ _MI.T)


L_MIN_INK = 62.0    # coloured inks darker than this are lifted so they read on black
CHROMA_GREY = 25.0  # inks below this Lab chroma count as black/grey ink
ALPHA_GAMMA = 0.85  # < 1 brightens partial coverage (faint points, light fills)


def to_dark(img):
    """Reprint the figure on black paper.

    Each pixel is read as an ink of colour `ink` laid over white paper with coverage
    `alpha` (c = 1 - alpha * (1 - ink), taking the darkest ink possible).  Black ink becomes
    the page's light grey; coloured inks keep their hue and saturation, and only very dark
    ones are lightened.  The ink is then laid over black paper: out = alpha * ink'.
    Anti-aliased edges, transparent fills and faint points keep their partial coverage.
    """
    c = np.asarray(img.convert("RGB"), dtype=np.float64) / 255.0
    alpha = 1.0 - c.min(axis=-1)
    a = np.maximum(alpha, 1e-6)[..., None]
    ink = np.clip(1.0 - (1.0 - c) / a, 0, 1)

    lab = rgb_to_lab(ink)
    chroma = np.hypot(lab[..., 1], lab[..., 2])
    grey = np.clip(1.0 - chroma / CHROMA_GREY, 0, 1)          # 1 = black ink, 0 = coloured
    lab[..., 0] = grey * L_MAX_DARK + (1 - grey) * np.maximum(lab[..., 0], L_MIN_INK)
    lab[..., 1:] *= (1 - grey)[..., None]
    ink2 = lab_to_rgb(lab)

    # a slight gamma on coverage keeps faint points and light fills visible on black
    out = (alpha ** ALPHA_GAMMA)[..., None] * ink2
    return Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")


# ---------- rendering ----------
def trim_white(img, pad=12, level=248):
    """Crop away blank white margins (keeps a small pad)."""
    a = np.asarray(img.convert("L"))
    rows = np.where((a < level).any(axis=1))[0]
    cols = np.where((a < level).any(axis=0))[0]
    if not len(rows) or not len(cols):
        return img
    return img.crop((max(cols[0] - pad, 0), max(rows[0] - pad, 0),
                     min(cols[-1] + pad + 1, img.width), min(rows[-1] + pad + 1, img.height)))


def render_one(src, page_no, crop, width):
    path = os.path.join(SRC_DIR, src)
    if src.lower().endswith((".png", ".jpg", ".jpeg")):  # raster sources: crop, then resize
        img = Image.open(path).convert("RGB")
        if crop:
            x0, y0, x1, y1 = crop
            img = img.crop((round(x0 * img.width), round(y0 * img.height),
                            round(x1 * img.width), round(y1 * img.height)))
        if img.width > width:
            img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
        return img
    doc = fitz.open(path)
    page = doc[page_no - 1]
    rect = page.rect
    if crop:  # fractions of the page: [x0, y0, x1, y1]
        x0, y0, x1, y1 = crop
        rect = fitz.Rect(rect.x0 + x0 * rect.width, rect.y0 + y0 * rect.height,
                         rect.x0 + x1 * rect.width, rect.y0 + y1 * rect.height)
    zoom = width / rect.width
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=rect, alpha=False)
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def render(entry):
    """One figure, or several crops stitched together.

    "parts": [{"src"?, "page"?, "crop"?}, ...] renders each crop at the same width and stacks
    them top to bottom ("stack": "vertical", the default) or side by side at a common height
    ("stack": "horizontal").  A part without "src" uses the entry's "src".
    """
    width = entry.get("width", WIDTH)
    if "parts" not in entry:
        img = render_one(entry["src"], entry.get("page", 1), entry.get("crop"), width)
        return trim_white(img) if entry.get("trim") else img
    horiz = entry.get("stack", "vertical") == "horizontal"
    gap = entry.get("gap", 24)
    ims = [render_one(p.get("src", entry.get("src")), p.get("page", 1), p.get("crop"), width)
           for p in entry["parts"]]
    if horiz:
        h = min(im.height for im in ims)
        ims = [im.resize((round(im.width * h / im.height), h), Image.LANCZOS) for im in ims]
        out = Image.new("RGB", (sum(im.width for im in ims) + gap * (len(ims) - 1), h), "white")
        x = 0
        for im in ims:
            out.paste(im, (x, 0))
            x += im.width + gap
    else:
        out = Image.new("RGB", (width, sum(im.height for im in ims) + gap * (len(ims) - 1)), "white")
        y = 0
        for im in ims:
            out.paste(im, (0, y))
            y += im.height + gap
    return out


def save(img, path, photo):
    if photo:
        img.save(path, optimize=True)  # full colour for photographs
    else:
        # PIL >= 9.1 has Image.Quantize / Image.Dither; older versions use module constants
        method = getattr(getattr(Image, "Quantize", Image), "MEDIANCUT")
        dither = getattr(getattr(Image, "Dither", Image), "NONE")
        img.quantize(colors=MAX_COLORS, method=method, dither=dither).save(path, optimize=True)
    return os.path.getsize(path) // 1024


def main(names):
    with open(os.path.join(HERE, "figures.json")) as fh:
        manifest = json.load(fh)
    os.makedirs(OUT_DIR, exist_ok=True)
    for e in manifest:
        if names and e["out"] not in names:
            continue
        photo = e.get("photo", False)
        img = render(e)
        kb = save(img, os.path.join(OUT_DIR, e["out"] + ".png"), photo)
        msg = f"{e['out']:28s} {img.width}x{img.height}  light {kb} kB"
        if e.get("dark", "invert") == "invert":
            kb = save(to_dark(img),os.path.join(OUT_DIR, e["out"] + "-dark.png"), photo)
            msg += f"  dark {kb} kB"
        else:
            msg += "  dark: keep"
        print(msg)
    sync_html()


def sync_html():
    """Rewrite width/height on every <img src="figures/X.png"> in tools/site.html to the PNG's
    real size, so the page reserves the right space and knows each figure's aspect ratio."""
    import re
    path = os.path.join(HERE, "site.html")   # the page source; tools/make_pages.py builds the pages from it
    html = open(path, encoding="utf-8").read()

    def fix(m):
        png = os.path.join(REPO, m.group(1))
        if not os.path.exists(png):
            return m.group(0)
        w, h = Image.open(png).size
        return f'src="{m.group(1)}" width="{w}" height="{h}"'

    new = re.sub(r'src="(figures/[^"]+\.png)" width="\d+" height="\d+"', fix, html)
    if new != html:
        open(path, "w", encoding="utf-8").write(new)
        print("index.html: image sizes updated")


if __name__ == "__main__":
    main(set(sys.argv[1:]))
