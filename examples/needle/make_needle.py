"""Make the needle-in-a-haystack test video: 4 minutes of slides, and a notification that is on screen for 0.27 s.

    python examples/needle/make_needle.py needle.mp4

Sixteen slides of 15 s, each with a title and three bullets that come in one by one, a progress bar and a mouse cursor
that drifts. At 2:37.63 a red notification with a deploy key shows up in the corner for 8 frames (0.27 s), between two
whole seconds, so a tool that looks at one frame per second (at .0 or at .5) never sees it.

Needs only Pillow and FFmpeg on PATH. The answer: 2:37.63, "Deploy key: K7-ZEBRA-42".
"""
from __future__ import annotations

import math
import subprocess
import sys

from PIL import Image, ImageDraw

from olho.sheets import font

W, H, FPS, SLIDE, SLIDES = 1280, 720, 30, 15.0, 16
NEEDLE_AT, NEEDLE_FRAMES, KEY = 157.63, 8, "Deploy key: K7-ZEBRA-42"
TOPICS = ["Roadmap", "Hiring", "Revenue", "Churn", "Support", "Infra costs", "Security", "Mobile app", "Search",
          "Onboarding", "Pricing", "Partners", "Docs", "Community", "Risks", "Next quarter"]
COLORS = [(24, 38, 66), (34, 52, 44), (58, 34, 52), (30, 44, 60)]


def slide(n: int, bullets: int) -> Image.Image:
    img = Image.new("RGB", (W, H), COLORS[n % len(COLORS)])
    d = ImageDraw.Draw(img)
    d.text((80, 70), f"{n + 1}. {TOPICS[n]}", font=font(56), fill=(240, 240, 240))
    d.line((80, 150, 600, 150), fill=(120, 170, 255), width=4)
    for b in range(bullets):
        d.text((110, 210 + b * 90), f"- {TOPICS[n]} point {b + 1}: {('steady', 'up 4%', 'on track')[b]}",
               font=font(36), fill=(215, 220, 230))
    return img


def main(out: str) -> None:
    states = {(n, b): slide(n, b) for n in range(SLIDES) for b in range(4)}
    total = int(SLIDES * SLIDE * FPS)
    first = round(NEEDLE_AT * FPS)
    ffmpeg = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                               "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast",
                               "-crf", "20", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    for i in range(total):
        t = i / FPS
        n = int(t // SLIDE)
        frame = states[(n, min(3, int((t % SLIDE) // 3.5)))].copy()
        d = ImageDraw.Draw(frame)
        d.rectangle((0, H - 10, int(W * t / (SLIDES * SLIDE)), H), fill=(120, 170, 255))
        x, y = 640 + 380 * math.sin(t / 7), 420 + 160 * math.sin(t / 5)
        d.polygon([(x, y), (x, y + 26), (x + 7, y + 19), (x + 18, y + 19)], fill=(255, 255, 255), outline=(0, 0, 0))
        if first <= i < first + NEEDLE_FRAMES:
            d.rounded_rectangle((900, 24, 1256, 84), radius=10, fill=(200, 30, 40))
            d.text((916, 40), KEY, font=font(24), fill=(255, 255, 255))
        ffmpeg.stdin.write(frame.tobytes())
    ffmpeg.stdin.close()
    if ffmpeg.wait():
        raise SystemExit("ffmpeg failed")
    print(f"{out}: {SLIDES * SLIDE:.0f} s; the notification is on screen from {NEEDLE_AT:.2f} s for "
          f"{NEEDLE_FRAMES} frames")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "needle.mp4")
