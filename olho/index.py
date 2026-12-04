"""The index of a video: the whole video at ``FPS`` frames per second in ``W``x``H``, keeping only the frames that bring
something new (the change per region, in color, against the last kept frame, minus what that region has been changing
routinely), every cut, and the moment the screen settles. No AI; one index per video file, cached.

Measured on a 19-minute video with 125 labeled events: one frame per second shows 68% of them; this index, 97% for
the same price (its thumbnails are smaller).
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import cv2
import numpy as np

VERSION = 1
FPS, W, H = 15, 320, 180
MEASURE, REGIONS = (96, 54), (12, 9)
CUT, ALPHA = 36.0, 1 / 15           # mean difference that means the whole image changed; routine step per frame
FLOOR, ROUTINE, CEIL = 11.0, 2.5, 24.0
THRESHOLD, MIN_GAP, SETTLE_FRAMES, CALM, MAX_GAP = 1.0, .1, 5, .25, 3.0
MAP_CAP = 5.0                       # frames per second (on a 10 s average) that go in the map; the rest stay indexed
GPU_CODECS = ("h264", "hevc")       # on an NVIDIA card H.264 decodes 3x faster; AV1 is slower there and stays on CPU


def cache_root() -> Path:
    """Where indexes live: ``OLHO_CACHE``, else the user cache folder (``%LOCALAPPDATA%\\olho\\cache`` on Windows,
    ``~/Library/Caches/olho`` on macOS, ``$XDG_CACHE_HOME/olho`` or ``~/.cache/olho`` elsewhere)."""
    own = os.getenv("OLHO_CACHE", "").strip()
    if own:
        return Path(own).expanduser()
    if sys.platform == "win32":
        return Path(os.getenv("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "olho" / "cache"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Caches" / "olho"
    return Path(os.getenv("XDG_CACHE_HOME") or Path.home() / ".cache") / "olho"


def tool(name: str) -> str:
    """The path of ``ffmpeg`` or ``ffprobe``: ``OLHO_FFMPEG``/``OLHO_FFPROBE``, else the one on PATH."""
    found = os.getenv(f"OLHO_{name.upper()}", "").strip() or shutil.which(name)
    if not found:
        raise RuntimeError(f"{name} not found: install FFmpeg (https://ffmpeg.org/download.html) and put it on PATH, "
                           f"or set OLHO_{name.upper()} to its path")
    return found


def quiet() -> dict:
    """Subprocess options: on Windows, no console window and below-normal priority."""
    if sys.platform != "win32":
        return {}
    return {"creationflags": subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS}


def gpu_allowed() -> bool:
    return os.getenv("OLHO_GPU", "1").strip().lower() not in {"0", "false", "no", "off"}


def probe(video) -> dict:
    """Duration, codec, size and frames per second."""
    r = subprocess.run([tool("ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=codec_name,width,height,avg_frame_rate:format=duration", "-of", "json", str(video)],
                       capture_output=True, text=True, check=True, **quiet())
    data = json.loads(r.stdout)
    s = (data.get("streams") or [{}])[0]
    num, _, den = str(s.get("avg_frame_rate") or "0/1").partition("/")
    return {"dur": float((data.get("format") or {}).get("duration") or 0), "codec": s.get("codec_name") or "",
            "w": int(s.get("width") or 0), "h": int(s.get("height") or 0),
            "fps": float(num) / float(den) if float(den or 0) else 0.0}


def folder_for(video, cache: Path | None = None) -> Path:
    """The video's folder in the cache: its name plus a digest of its path, size and date (a remade video gets a new
    folder)."""
    v = Path(video).resolve()
    s = v.stat()
    digest = hashlib.sha1(f"{v}|{s.st_size}|{int(s.st_mtime)}".encode()).hexdigest()[:8]
    base = re.sub(r"[^\w-]+", "_", f"{v.parent.name}_{v.stem}")[-60:].strip("_-")
    folder = (Path(cache) if cache else cache_root()) / f"{base}_{digest}"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def _regions(m: np.ndarray) -> np.ndarray:
    c, r = REGIONS
    return m.reshape(r, MEASURE[1] // r, c, MEASURE[0] // c).mean(axis=(1, 3))


def changes(seq, fps: int = FPS):
    """``(seconds, image, kind, novelty)`` for each frame of ``seq`` (BGR) that is kept: ``cut`` (the first one and a
    whole new image), ``new`` (something changed), ``settle`` (the screen stopped) or ``pulse`` (``MAX_GAP`` s of
    nothing)."""
    prev = ref = None
    t_ref, calm, unsettled = -9.0, 0, True
    routine = np.zeros((REGIONS[1], REGIONS[0]), np.float32)
    for k, img in enumerate(seq):
        t = k / fps
        g = cv2.resize(img, MEASURE, interpolation=cv2.INTER_AREA).astype(np.int16)
        kind, nov = None, 0.0
        if prev is None:
            kind, nov = "cut", 99.0
        else:
            step = _regions(np.abs(g - prev).max(axis=2).astype(np.float32))
            if float(step.mean()) >= CUT:
                if t - t_ref >= MIN_GAP - 1e-6:
                    kind, nov = "cut", float(step.mean())
                routine[:] = .5
                calm, unsettled = 0, True
            else:
                diff = _regions(np.abs(g - ref).max(axis=2).astype(np.float32))
                nov = float((np.clip(diff - (FLOOR + ROUTINE * routine), 0, CEIL) / CEIL).sum())
                now = float(np.clip(step - (2.0 + ROUTINE * routine), 0, 10).sum() / 10)
                routine += ALPHA * (step - routine)
                calm, unsettled = (0, True) if now > CALM else (calm + 1, unsettled)
                if nov >= THRESHOLD and t - t_ref >= MIN_GAP - 1e-6:
                    kind = "new"
                elif calm == SETTLE_FRAMES and unsettled:
                    kind, unsettled = "settle", False
                elif t - t_ref >= MAX_GAP:
                    kind = "pulse"
        if kind:
            yield t, img, kind, nov
            ref, t_ref = g, t
        prev = g


def ffmpeg_command(video, info: dict, gpu: bool = True) -> list[str]:
    base = [tool("ffmpeg"), "-v", "error", "-nostdin"]
    out = ["-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    if gpu and info.get("codec") in GPU_CODECS:
        return base + ["-hwaccel", "cuda", "-hwaccel_output_format", "cuda", "-i", str(video), "-an", "-vf",
                       f"fps={FPS},scale_cuda={W}:{H}:interp_algo=lanczos,hwdownload,format=nv12"] + out
    return base + ["-threads", "4", "-i", str(video), "-an", "-vf", f"fps={FPS},scale={W}:{H}:flags=area"] + out


def _decode(video, info: dict, gpu: bool, count: list):
    size = W * H * 3
    with subprocess.Popen(ffmpeg_command(video, info, gpu), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          bufsize=size * 8, **quiet()) as p:
        while True:
            b = p.stdout.read(size)
            if len(b) < size:
                return
            count[0] += 1
            yield np.frombuffer(b, np.uint8).reshape(H, W, 3)


def build(video, folder, gpu: bool | None = None) -> dict:
    """Read the whole video and write ``index.json`` plus the kept frames (JPEG, one after the other) in
    ``frames.bin``."""
    folder = Path(folder)
    gpu = gpu_allowed() if gpu is None else gpu
    info, count, began = probe(video), [0], time.monotonic()
    frames, pos = [], 0
    with (folder / "frames.bin").open("wb") as out:
        for t, img, kind, nov in changes(_decode(video, info, gpu, count)):
            ok, jpg = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 88])
            out.write(jpg.tobytes())
            frames.append({"t": round(t, 3), "kind": kind, "nov": round(nov, 2), "pos": pos, "size": len(jpg)})
            pos += len(jpg)
    if count[0] < 10 and gpu and info.get("codec") in GPU_CODECS:
        return build(video, folder, gpu=False)          # the GPU refused (no CUDA): decode on the CPU
    d = {"version": VERSION, "video": str(video), "dur": info["dur"], "decoded": count[0],
         "seconds": round(time.monotonic() - began, 1), "frames": frames}
    (folder / "index.json").write_text(json.dumps(d), encoding="utf-8")
    return d


def open_index(video, cache: Path | None = None) -> dict:
    """The video's index (built now if missing or of another version), with the frames in memory and its ``folder``."""
    folder = folder_for(video, cache)
    path = folder / "index.json"
    d = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    if d.get("version") != VERSION:
        d = build(video, folder)
    d["bin"], d["folder"] = (folder / "frames.bin").read_bytes(), folder
    return d


def frame_image(d: dict, f: dict) -> np.ndarray:
    return cv2.imdecode(np.frombuffer(d["bin"], np.uint8, f["size"], f["pos"]), cv2.IMREAD_COLOR)


def select(d: dict, start: float = 0.0, end: float = 1e12, cap: float = MAP_CAP) -> list[dict]:
    """The frames of ``[start, end)``; where there are more than ``cap`` per second (on a 10 s average), the cuts, the
    settles and the biggest changes stay, in order."""
    out: list[dict] = []
    block: list[dict] = []
    t0 = None

    def flush():
        limit = int(cap * 10)
        if len(block) <= limit:
            out.extend(block)
            return
        fixed = [f for f in block if f["kind"] in ("cut", "settle")][:limit]
        rest = sorted((f for f in block if f["kind"] not in ("cut", "settle")), key=lambda f: -f["nov"])
        out.extend(sorted(fixed + rest[:limit - len(fixed)], key=lambda f: f["t"]))

    for f in d["frames"]:
        if not start <= f["t"] < end:
            continue
        if t0 is None or f["t"] - t0 >= 10:
            flush()
            block, t0 = [], f["t"]
        block.append(f)
    flush()
    return out
