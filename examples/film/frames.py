"""A sheet of every frame in a range, each with its frame number and time: the way the key in events.json was checked.

    python examples/film/frames.py tears_busy.mp4 2:27.70 2:27.95 laser.jpg
    python examples/film/frames.py tears_busy.mp4 2:16.90 2:17.50 insert.jpg --cols 5 --width 470

Frames are picked by number (frame n is on screen from n/24 s), so no seek can land one frame off.
Needs FFmpeg on PATH; numpy and Pillow come with olho.
"""
import argparse
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def seconds(text: str) -> float:
    if ":" in text:
        m, s = text.split(":")
        return int(m) * 60 + float(s)
    return float(text)


def font(size: int):
    for name in ("consola.ttf", "DejaVuSansMono.ttf", "Menlo.ttc", "LiberationMono-Regular.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def main(argv=None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("video")
    p.add_argument("start", help="m:ss.ff or seconds")
    p.add_argument("end", help="m:ss.ff or seconds")
    p.add_argument("out")
    p.add_argument("--cols", type=int, default=8)
    p.add_argument("--width", type=int, default=300)
    p.add_argument("--fps", type=float, default=24.0)
    a = p.parse_args(argv)
    f0, f1 = round(seconds(a.start) * a.fps), round(seconds(a.end) * a.fps)
    size = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                           "-of", "csv=p=0", a.video], capture_output=True, text=True, check=True).stdout
    w0, h0 = (int(x) for x in size.strip().split(","))
    w, h = a.width, int(round(h0 * a.width / w0 / 2) * 2)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", a.video, "-an", "-vf",
                          f"select='between(n\\,{f0}\\,{f1 - 1})',scale={w}:{h}", "-vsync", "0",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    n = len(raw) // (w * h * 3)
    frames = np.frombuffer(raw[: n * w * h * 3], np.uint8).reshape(n, h, w, 3)
    label = 18
    rows = (n + a.cols - 1) // a.cols
    sheet = Image.new("RGB", (a.cols * w, rows * (h + label)), (16, 16, 16))
    draw, f = ImageDraw.Draw(sheet), font(14)
    for i in range(n):
        x, y = (i % a.cols) * w, (i // a.cols) * (h + label)
        t = (f0 + i) / a.fps
        sheet.paste(Image.fromarray(frames[i]), (x, y + label))
        draw.text((x + 3, y + 1), f"f{f0 + i}  {int(t // 60)}:{t % 60:06.3f}", fill=(255, 230, 0), font=f)
    sheet.save(a.out, quality=88)
    print(f"{n} frames ({f0}..{f0 + n - 1}) -> {a.out}")


if __name__ == "__main__":
    main()
