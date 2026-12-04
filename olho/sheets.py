"""The contact sheets the model sees: the kept frames as thumbnails in reading order, with the timestamp on top of
each one (red = cut, green = the screen settled).

Measured: the whole-video map in 112x63 (22 x 16 per sheet) catches what one frame per second misses; a close-up
window goes in 320x180; for chunked lists, 160x90 with 208 per sheet got the most right, and images cost by area
(160x90 is about 21 tokens).
"""
from __future__ import annotations

import subprocess
from pathlib import Path

import cv2
from PIL import Image, ImageDraw, ImageFont

from olho import index

COLORS = {"cut": (255, 120, 110), "settle": (120, 255, 160)}
TIME_COLOR = (255, 230, 70)
MAP = {"tile": (112, 63), "cols": 22, "rows": 16, "band": 12, "font": 10}
WINDOW_MAX = 63                     # frames in a close-up window sheet (8 x 8, at 320x180)


def mmss(t: float, decimals: int = 1) -> str:
    """``m:ss.d`` (``h:mm:ss.d`` past one hour)."""
    h, r = divmod(round(float(t), decimals), 3600)
    width = 3 + decimals if decimals else 2
    return (f"{int(h)}:{int(r // 60):02d}" if h else f"{int(r // 60)}") + f":{r % 60:0{width}.{decimals}f}"


def seconds(text) -> float:
    """Seconds from ``m:ss.d``, ``h:mm:ss``, ``12.5s`` or a number. Raises ``ValueError`` on what is not a time."""
    text = str(text).strip().rstrip("s").replace(",", ".")
    return sum(float(p) * 60 ** i for i, p in enumerate(reversed(text.split(":"))))


def font(size: int):
    for name in ("arialbd.ttf", "arial.ttf", "DejaVuSans-Bold.ttf", "DejaVuSans.ttf", "Arial Bold.ttf",
                 "/System/Library/Fonts/Supplemental/Arial Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size)
    except TypeError:                               # Pillow < 10.1 has no sized default font
        return ImageFont.load_default()


def grid(items, path, tile, cols: int, band: int, font_size: int, decimals: int = 1) -> tuple[Path, tuple[int, int]]:
    """``items`` = ``[(t, BGR image, kind)]`` in reading order; writes the sheet and returns ``(path, (w, h))``."""
    w, h = tile
    rows = -(-len(items) // cols)
    img = Image.new("RGB", (min(cols, len(items)) * w, rows * (h + band)), (14, 14, 14))
    pen, letters = ImageDraw.Draw(img), font(font_size)
    for k, (t, f, kind) in enumerate(items):
        x, y = (k % cols) * w, (k // cols) * (h + band)
        if (f.shape[1], f.shape[0]) != (w, h):
            f = cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA)
        pen.text((x + 3, y), mmss(t, decimals), font=letters, fill=COLORS.get(kind, TIME_COLOR))
        img.paste(Image.fromarray(cv2.cvtColor(f, cv2.COLOR_BGR2RGB)), (x, y + band))
        pen.rectangle([x, y, x + w - 1, y + h + band - 1], outline=(60, 60, 60))
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, quality=88)
    return path, img.size


def sheets(d: dict, frames: list[dict], folder, name: str, tile=MAP["tile"], cols: int = MAP["cols"],
           rows: int = MAP["rows"], band: int = MAP["band"], font_size: int = MAP["font"]) -> list[tuple]:
    """The index ``frames`` on sheets of ``cols`` x ``rows``: ``[(path, (w, h))]``."""
    per = cols * rows
    return [grid([(f["t"], index.frame_image(d, f), f["kind"]) for f in frames[p:p + per]],
                 Path(folder) / f"{name}_{p // per:03d}.jpg", tile, cols, band, font_size)
            for p in range(0, len(frames), per)]


def map_sheets(d: dict) -> list[tuple]:
    """The map of the whole video: what ``index.select`` keeps, as thumbnails."""
    return sheets(d, index.select(d), d["folder"] / "map", "map")


def window(d: dict, start: float, end: float, path) -> tuple[Path, tuple[int, int], int]:
    """The dense sheet of ``[start, end]``: the state the window opens on and every changed frame in it, at
    320x180."""
    fs = [f for f in d["frames"] if f["t"] < start][-1:] + [f for f in d["frames"] if start <= f["t"] <= end]
    if len(fs) > WINDOW_MAX:
        fs = [fs[int(k * len(fs) / WINDOW_MAX)] for k in range(WINDOW_MAX)]
    return (*grid([(f["t"], index.frame_image(d, f), f["kind"]) for f in fs], path, (320, 180), 8, 20, 15, 2),
            len(fs))


def full_frame(video, t: float, path, width: int = 1280) -> tuple[Path, tuple[int, int]]:
    """One big frame of the video, to read small text."""
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([index.tool("ffmpeg"), "-v", "error", "-nostdin", "-y", "-ss", f"{max(0.0, t):.3f}", "-i",
                    str(video), "-frames:v", "1", "-vf", f"scale={width}:-2", "-q:v", "3", str(path)], check=True,
                   **index.quiet())
    with Image.open(path) as im:
        return Path(path), im.size


def tokens(sizes) -> int:
    """Image tokens: one per 28 x 28 pixels."""
    return sum(-(-w // 28) * -(-h // 28) for w, h in sizes)
