"""Builds renders/overview.png: 16 frames across the race video, 4 x 4, each labelled with its time.

usage: python contact_sheet.py VIDEO OUT_PNG
"""
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

video, out = sys.argv[1], sys.argv[2]
TIMES = [3.0, 9.0, 26.0, 41.4, 72.8, 94.6, 102.0, 118.4, 128.5, 142.3, 167.1, 178.0, 185.9, 205.0, 221.0, 233.5]
NOTES = ["start lights", "the start", "wide shot", "E2 race control", "E3 7 vs 11", "E4 yellow, S2", "16 vs 9",
         "E5 speed trap", "7 takes the lead", "E6 car 22 spins", "E7 drone", "T6-T8", "E8 fastest lap",
         "E9 team radio", "car 11 pit stop", "E10 winner"]
TW, TH, PAD, LAB = 640, 360, 8, 30
tmp = tempfile.mkdtemp()
sheet = Image.new("RGB", (4 * TW + 5 * PAD, 4 * (TH + LAB) + 5 * PAD), (14, 16, 20))
draw = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype("arialbd.ttf", 20)
except OSError:
    font = ImageFont.load_default()
for i, t in enumerate(TIMES):
    f = round(t * 30)
    png = os.path.join(tmp, f"{i:02d}.png")
    # input seek just before frame f: ffmpeg decodes from the previous keyframe and drops every frame
    # whose time is below the seek point, so the first frame out is exactly frame f (time f/30)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{f / 30 - 0.005:.4f}", "-i", video,
                    "-frames:v", "1", png], check=True)
    im = Image.open(png).convert("RGB").resize((TW, TH), Image.LANCZOS)
    x, y = PAD + (i % 4) * (TW + PAD), PAD + (i // 4) * (TH + LAB + PAD)
    sheet.paste(im, (x, y + LAB))
    m, s = divmod(t, 60)
    draw.text((x + 4, y + 5), f"{int(m)}:{s:05.2f}  frame {f}  {NOTES[i]}", fill=(235, 238, 242), font=font)
sheet.save(out)
print(out, sheet.size)
