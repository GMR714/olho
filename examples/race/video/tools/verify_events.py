"""Checks a rendered race video against events.json, frame by frame.

For every event it pulls the frame before the event, its first and last frames and the frame
after, measures a colour signature that only that event has (in the area where it is drawn) and
writes a strip of those four frames for a human look.

usage: python verify_events.py VIDEO EVENTS_JSON OUT_DIR
Needs ffmpeg on PATH and Pillow.
"""
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw

video, events_path, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out_dir, exist_ok=True)
ev = json.load(open(events_path, encoding="utf-8"))
events = {e["id"]: e for e in ev["events"]}

probe = subprocess.run(
    ["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries",
     "stream=width,height,nb_read_frames,r_frame_rate", "-of", "json", video],
    capture_output=True, text=True, check=True)
st = json.loads(probe.stdout)["streams"][0]
W, H = int(st["width"]), int(st["height"])
print(f"{video}: {W}x{H}, {st['nb_read_frames']} frames, {st['r_frame_rate']} fps")
S = W / 1920.0  # regions below are in 1080p pixels


def frames_needed():
    need = set()
    for e in ev["events"]:
        a, b = e["start_frame"], e["end_frame"]
        need |= {a - 1, a, b, b + 1}
        for k in ("tower_swap_frame", "lights_out_frame"):
            if k in e:
                need |= {e[k] - 1, e[k]}
        if e["id"] == "E1":
            for l in e["lights_on"]:
                need |= {l["frame"] - 1, l["frame"]}
        if e["id"] == "E10":
            c = e["winner_card"]
            need |= {c["start_frame"] - 1, c["start_frame"]}
    return sorted(f for f in need if 0 <= f < ev["frames"])


need = frames_needed()
paths = {}
missing = [f for f in need if not os.path.exists(os.path.join(out_dir, f"f{f:05d}.png"))]
if missing:
    expr = "+".join(f"eq(n\\,{f})" for f in missing)
    tmp = os.path.join(out_dir, "tmp_%04d.png")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vf", f"select='{expr}'", "-vsync", "0", tmp], check=True)
    for i, f in enumerate(missing):
        os.replace(os.path.join(out_dir, f"tmp_{i + 1:04d}.png"), os.path.join(out_dir, f"f{f:05d}.png"))
for f in need:
    paths[f] = os.path.join(out_dir, f"f{f:05d}.png")
img_cache = {}


def img(f):
    if f not in img_cache:
        img_cache[f] = Image.open(paths[f]).convert("RGB")
    return img_cache[f]


def count(f, box, pred):
    """Pixels in box (1080p coords) whose colour satisfies pred."""
    x0, y0, x1, y1 = [int(round(v * S)) for v in box]
    im = img(f).crop((x0, y0, x1, y1))
    px = im.getdata()
    n = sum(1 for p in px if pred(*p))
    return n / max(1, len(px))


def near(c, tol):
    return lambda r, g, b: abs(r - c[0]) <= tol and abs(g - c[1]) <= tol and abs(b - c[2]) <= tol


red_lamp = lambda r, g, b: r > 200 and g < 110 and b < 110
purple = lambda r, g, b: 70 <= r <= 150 and g < 80 and b > 170
yellow = lambda r, g, b: r > 220 and 180 < g < 235 and b < 80
white = lambda r, g, b: r > 225 and g > 225 and b > 225
dark = lambda r, g, b: r < 40 and g < 45 and b < 50
green_bar = near((29, 154, 73), 40)
blue_bar = near((31, 91, 216), 45)
orange = near((255, 106, 19), 45)
light_panel = lambda r, g, b: r > 225 and g > 228 and b > 230

# signature per event: (box in 1080p px, predicate, threshold share)
SIG = {
    "E2": ((470, 62, 660, 116), white, 0.35),          # the white RACE CONTROL tag
    "E4": ((1525, 745, 1865, 779), yellow, 0.5),       # the yellow chip above the map
    "E5": ((461, 904, 467, 970), green_bar, 0.6),      # car 4's green bar at the banner's left edge
    "E8": ((470, 905, 900, 970), purple, 0.5),         # purple banner
    "E9": ((461, 904, 467, 970), blue_bar, 0.6),       # car 11's blue bar
}
LAMPS = [(715 + k * 114, 115, 745 + k * 114, 145) for k in range(5)]
FLAG = (860, 52, 1060, 202)
CARD = (526, 865, 536, 967)  # orange stripe of the winner card

report = []


def line(s):
    print(s)
    report.append(s)


def verdict(name, before, first, last, after, ok):
    line(f"{name:5} before={before:.2f} first={first:.2f} last={last:.2f} after={after:.2f}  {'OK' if ok else 'CHECK'}")


for eid, (box, pred, th) in SIG.items():
    e = events[eid]
    a, b = e["start_frame"], e["end_frame"]
    v = [count(f, box, pred) for f in (a - 1, a, b, b + 1)]
    verdict(eid, *v, v[0] < th and v[1] >= th and v[2] >= th and v[3] < th)

e1 = events["E1"]
for k, l in enumerate(e1["lights_on"]):
    f = l["frame"]
    on_b, on_a = count(f - 1, LAMPS[k], red_lamp), count(f, LAMPS[k], red_lamp)
    line(f"E1 lamp{k + 1} frame {f - 1}={on_b:.2f} frame {f}={on_a:.2f}  {'OK' if on_b < 0.2 and on_a > 0.5 else 'CHECK'}")
out = e1["lights_out_frame"]
lit_before = [count(out - 1, bx, red_lamp) for bx in LAMPS]
lit_after = [count(out, bx, red_lamp) for bx in LAMPS]
line(f"E1 lights-out: frame {out - 1} lit={[round(x, 2) for x in lit_before]} frame {out} lit={[round(x, 2) for x in lit_after]}  "
     f"{'OK' if min(lit_before) > 0.5 and max(lit_after) < 0.2 else 'CHECK'}")

e10 = events["E10"]
fl = e10["chequered_flag"]
fa, fb = fl["start_frame"], fl["end_frame"]
chk = lambda f: count(f, FLAG, white) + count(f, FLAG, dark)
line(f"E10 flag frame {fa - 1}={chk(fa - 1):.2f} frame {fa}={chk(fa):.2f} last {fb}={chk(fb):.2f}  "
     f"{'OK' if chk(fa) - chk(fa - 1) > 0.2 else 'CHECK'}")
wc = e10["winner_card"]
ca = wc["start_frame"]
line(f"E10 card frame {ca - 1}={count(ca - 1, CARD, orange):.2f} frame {ca}={count(ca, CARD, orange):.2f}  "
     f"{'OK' if count(ca - 1, CARD, orange) < 0.3 and count(ca, CARD, orange) > 0.6 else 'CHECK'}")

# contact strips: before, first, last, after (half size), labelled with frame numbers
for e in ev["events"]:
    a, b = e["start_frame"], e["end_frame"]
    fs = [f for f in (a - 1, a, b, b + 1) if f in paths]
    tw, th = int(W / 2), int(H / 2)
    strip = Image.new("RGB", (tw * len(fs), th + 28), (20, 20, 20))
    d = ImageDraw.Draw(strip)
    for i, f in enumerate(fs):
        strip.paste(img(f).resize((tw, th)), (i * tw, 28))
        d.text((i * tw + 8, 6), f"{e['id']} frame {f}  t={f / 30:.3f}s", fill=(255, 255, 255))
    strip.save(os.path.join(out_dir, f"strip_{e['id']}.jpg"), quality=88)
open(os.path.join(out_dir, "report.txt"), "w", encoding="utf-8").write("\n".join(report) + "\n")
