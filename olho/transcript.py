"""The speech of the video, with the time of each word: the model does not hear, so speech goes as text with the
sheets. It comes from a transcript given by hand (``--transcript``: ``.srt``, ``.vtt``, YouTube ``.json3`` or a JSON
word list such as Whisper's), else from subtitles next to the video that start with its name.
"""
from __future__ import annotations

import html
import json
import re
from pathlib import Path

from olho.sheets import mmss

_TIME = re.compile(r"(?:(\d+):)?(\d+):(\d+(?:[.,]\d+)?) --> (?:(\d+):)?(\d+):(\d+(?:[.,]\d+)?)")
_MARK = re.compile(r"<(\d+):(\d+):([\d.]+)>")
_TAG = re.compile(r"<[^>]+>")


def _secs(h, m, s) -> float:
    return int(h or 0) * 3600 + int(m) * 60 + float(str(s).replace(",", "."))


def _spread(t0: float, t1: float, text: str) -> list[tuple[float, str]]:
    body = html.unescape(_TAG.sub("", text)).split()
    return [(t0 + (t1 - t0) * j / max(1, len(body)), w) for j, w in enumerate(body)]


def from_vtt(text: str) -> list[tuple[float, str]]:
    """WebVTT, including YouTube's automatic subtitles that time each word (lines with ``<c>``), and SRT."""
    out: list[tuple[float, str]] = []
    per_word = "<c>" in text
    for block in re.split(r"\n\s*\n", text.replace("\r\n", "\n")):
        m = _TIME.search(block)
        if not m:
            continue
        t0, t1 = _secs(m[1], m[2], m[3]), _secs(m[4], m[5], m[6])
        if per_word:
            for line in block.splitlines():
                if "<c>" not in line:
                    continue
                t = t0
                for piece in re.split(r"(<\d+:\d+:[\d.]+>)", line):
                    mark = _MARK.match(piece)
                    if mark:
                        t = _secs(mark[1], mark[2], mark[3])
                        continue
                    clean = html.unescape(_TAG.sub("", piece)).strip()
                    if clean:
                        out.append((t, clean))
        else:
            out += _spread(t0, t1, block[m.end():])
    return out


from_srt = from_vtt


def from_json3(data: dict) -> list[tuple[float, str]]:
    """YouTube's ``.json3`` subtitles (yt-dlp ``--sub-format json3``)."""
    out = []
    for event in data.get("events") or []:
        for s in event.get("segs") or []:
            text = (s.get("utf8") or "").strip()
            if text and not text.startswith("["):
                out.append(((event.get("tStartMs", 0) + s.get("tOffsetMs", 0)) / 1000, text))
    return out


def _word(x: dict) -> tuple[float, str]:
    return float(x["start"]), str(x.get("text", x.get("word", ""))).strip()


def from_json(data) -> list[tuple[float, str]]:
    """A word list (``[{"start", "text" or "word"}]`` or ``{"words": [...]}``) or Whisper's output
    (``{"segments": [...]}``, with or without words)."""
    if isinstance(data, dict) and "events" in data:
        return from_json3(data)
    if isinstance(data, dict) and "segments" in data:
        out: list[tuple[float, str]] = []
        for seg in data["segments"]:
            if seg.get("words"):
                out += [_word(w) for w in seg["words"]]
            else:
                out += _spread(float(seg["start"]), float(seg.get("end", seg["start"])), str(seg.get("text", "")))
        return [w for w in out if w[1]]
    words = data["words"] if isinstance(data, dict) else data
    return [w for w in (_word(x) for x in words) if w[1]]


def read(path) -> list[tuple[float, str]]:
    """``[(seconds, word)]`` from one transcript file, by its extension."""
    path = Path(path)
    text = path.read_text(encoding="utf-8", errors="replace")
    if path.suffix.lower() in (".json", ".json3"):
        return from_json(json.loads(text))
    return from_vtt(text)


def words(video, given=None) -> list[tuple[float, str]]:
    """``[(seconds, word)]`` of the video's speech; empty when there is no source."""
    if given:
        return read(given)
    v = Path(video)
    for pattern in ("*.json3", "*.vtt", "*.srt"):
        found = sorted((p for p in v.parent.glob(pattern) if p.name.startswith(v.stem + ".") or p.stem == v.stem),
                       key=lambda p: ("orig" not in p.name, len(p.name)))
        for path in found:
            out = read(path)
            if out:
                return out
    return []


def speech(words: list[tuple[float, str]], start: float = 0.0, end: float = 1e12, per: int = 14) -> str:
    """The speech of ``[start, end)`` in lines of ``per`` words, each with the time it starts."""
    lines, current, t0 = [], [], None
    for t, w in words:
        if not start <= t < end:
            continue
        t0 = t if t0 is None else t0
        current.append(w)
        if len(current) >= per:
            lines.append(f"{mmss(t0)} {' '.join(current)}")
            current, t0 = [], None
    if current:
        lines.append(f"{mmss(t0)} {' '.join(current)}")
    return "\n".join(lines) or "(no transcribed speech)"
