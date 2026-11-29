#!/usr/bin/env python3
"""Make dark-mode copies of the CGM animation, recoloured exactly like the figures.

    python3 tools/make_dark_video.py            # both videos and the poster
    python3 tools/make_dark_video.py --frame 30 # just one frame at t = 30 s, for a look

to_dark() in make_figures.py is a per-pixel colour map (white paper -> black, black ink ->
the page's light grey, coloured inks keep their hue).  Here it is tabulated as a 3D lookup
table (.cube) and ffmpeg's lut3d filter applies it to every frame.  Writes, next to the
originals in cgm-animation/:

    cgm_animation_dark.mp4, cgm_animation_1080p_dark.mp4, cgm_animation_poster_dark.png

FFMPEG=/path/to/ffmpeg overrides the ffmpeg used (default: first one on PATH, then the
astro533 conda env).
"""
import os
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from make_figures import to_dark  # noqa: E402

ANIM = os.path.join(os.path.dirname(HERE), "cgm-animation")
N = 65  # LUT points per channel
FFMPEG = (os.environ.get("FFMPEG") or shutil.which("ffmpeg")
          or os.path.expanduser("~/anaconda3/envs/astro533/bin/ffmpeg"))


def write_cube(path):
    """Tabulate to_dark on an N^3 grid of colours (red varies fastest, as .cube expects)."""
    v = np.linspace(0, 1, N)
    b, g, r = np.meshgrid(v, v, v, indexing="ij")
    rgb = np.stack([r, g, b], axis=-1).reshape(N * N, N, 3)
    img = Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), "RGB")
    out = np.asarray(to_dark(img), dtype=np.float64).reshape(-1, 3) / 255.0
    with open(path, "w") as fh:
        fh.write(f'TITLE "to_dark"\nLUT_3D_SIZE {N}\n')
        for row in out:
            fh.write(f"{row[0]:.6f} {row[1]:.6f} {row[2]:.6f}\n")


def run(args):
    print(" ".join(args[:1] + ["..."] + args[-1:]))
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y"] + args, check=True)


def main():
    cube = os.path.join(HERE, "to_dark.cube")
    write_cube(cube)
    lut = f"lut3d=file={cube}:interp=tetrahedral"
    if "--frame" in sys.argv:
        t = sys.argv[sys.argv.index("--frame") + 1]
        src = os.path.join(ANIM, "cgm_animation_1080p.mp4")
        run(["-ss", t, "-i", src, "-frames:v", "1", "-vf", lut, os.path.join(HERE, "frame_dark.png")])
        run(["-ss", t, "-i", src, "-frames:v", "1", os.path.join(HERE, "frame_light.png")])
        return
    poster = Image.open(os.path.join(ANIM, "cgm_animation_poster.png")).convert("RGB")
    to_dark(poster).save(os.path.join(ANIM, "cgm_animation_poster_dark.png"), optimize=True)
    for name, crf in (("cgm_animation_1080p", 23), ("cgm_animation", 23)):
        run(["-i", os.path.join(ANIM, name + ".mp4"), "-vf", lut, "-c:v", "libx264", "-preset", "slow",
             "-crf", str(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
             os.path.join(ANIM, name + "_dark.mp4")])
    os.remove(cube)


if __name__ == "__main__":
    main()
