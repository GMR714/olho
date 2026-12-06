"""Watching a whole video with Claude: ask, find, write the diary and check a list.

Measured on a 25-minute video with 17 questions: the model opening frame by frame (92 turns) took 373 s and US$0.82;
the whole-video map in one call and the requested windows in a second one, 29 s and US$0.31, the same 17 right. The
images go inside the request, with no tool turn per image.
"""
from __future__ import annotations

import bisect
import json
import re
import subprocess
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
from PIL import Image, ImageDraw

from olho import backends, index, sheets, transcript
from olho.sheets import mmss, seconds

OPUS, SONNET = backends.OPUS, backends.SONNET
MAX_WINDOW, MAX_WINDOWS, MAX_ZOOM = 8.0, 16, 6
SNAP = 0.06         # a time read off the map has one decimal: the kept frame it names is at most 0.05 s away

SYSTEM_ASK = ("You watch videos through contact sheets of frames and answer only with the requested JSON. Look carefully "
              "before you state anything.")
SYSTEM = SYSTEM_ASK + " Write every text field in {lang}."
HOW_MAP = ("The sheets are a MAP of the WHOLE video in thumbnails: every frame where something new happened, in "
           "reading order (left to right, top to bottom), with the time on top of each. Between two neighbors the "
           "screen stayed as in the first one. Time in red = the whole image changed (a cut); in green = the screen "
           "settled in that state. Small text and detail cannot be read here: ask for a window.")
HOW_CHUNK = ("The sheets show the excerpt: every frame where something new happened, in reading order, with the time "
             "m:ss.d on top of each. Between two neighbors the screen stayed as in the first one. Time in red = the "
             "whole image changed (a cut); in green = the screen settled in that state.")
TEXT = {"type": "string"}


def _obj(**fields) -> dict:
    return {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}


def _list(item) -> dict:
    return {"type": "array", "items": item}


S_ASK = _obj(question_copy=TEXT, language=TEXT,
             answers=_list(_obj(question=TEXT, answer=TEXT, times=_list(TEXT), seen=TEXT,
                                confidence={"type": "string", "enum": ["high", "medium", "low"]})),
             windows=_list(_obj(why=TEXT, start=TEXT, end=TEXT)), zoom=_list(TEXT))
S_LINES = _obj(lines=_list(_obj(t=TEXT, d=TEXT)))
VERDICT = {"type": "string", "enum": ["yes", "unsure", "no"]}
S_CHECK = _obj(items=_list(_obj(n={"type": "integer"}, v=VERDICT, sev={"type": "integer"}, t=TEXT, note=TEXT)))
S_PRESENCE = _obj(items=_list(_obj(n={"type": "integer"}, v=VERDICT, t=TEXT, note=TEXT)))

P_DIARY = """Write the diary of the excerpt: one line per VISUAL event, in order, covering the whole excerpt without
skipping anything. Each line:
- t: the instant it starts, m:ss.d, read from the frame where it appears;
- d: up to 22 words: what comes in, goes out, moves, transforms or reacts, how (from which side, with what movement or
  transition), who does what to whom, exact texts and numbers on screen (and the sequence, if a number changes), and
  the intent when the speech explains it (a joke, a proof, a comparison).
Do not describe what stayed still and do not repeat the speech. Put what is a single movement in one line. Proper
names only if they are legible, said in the speech or unmistakable."""
P_FIND = """List ALL occurrences, in the excerpt, of the following: {what}
Each line: t = the instant (m:ss.d) read from the frame where it starts; d = what it is, in up to 22 words. Do not make
anything up: only what can be seen. If there is none, return an empty list."""
P_CHECK = """Each strip of the image is an item flagged by another reviewer about a video (the number and the time are
on the strip), with consecutive close-up frames around the instant, in order, each with its time. Below are the text
of each item and what the speech says there. Check EACH one against the frames:
- yes: it can be seen, and a viewer would notice it as a defect;
- no: it cannot be seen, or it is an evident intent of the edit (the speech compares two versions; a photo comes in
  place of someone who left; a half-body crop at the bottom edge; a loose object the speech mentions);
- unsure: the frames are not enough.
sev: 1 a detail, 2 it bothers, 3 it gets in the way of understanding. t: the time (m:ss.cc) of the first frame of the
strip where the defect appears; "" when it does not appear. note: up to 15 words with what can be seen. Be strict: the
reviewer makes mistakes.

{items}"""
# a list that is not of defects (the moves of a fight, the entrances of a character): "no" must mean "it is not on
# screen", not "it is not a defect"
P_PRESENCE = """Each strip of the image is an item of a list made by another reviewer about a video (the number and the
time are on the strip), with consecutive close-up frames around the instant, in order, each with its time. Below are
the text of each item and what the speech says there. Check EACH one against the frames:
- yes: it is on screen as the text says;
- no: it is not, or what can be seen is something else;
- unsure: the frames are not enough.
t: the time (m:ss.cc) of the first frame of the strip where it appears; "" when it does not appear. note: up to 15
words with what can be seen. Be strict: the reviewer makes mistakes.

{items}"""


def _system(lang: str | None, default: str) -> str:
    return SYSTEM.format(lang=lang or default)


def _caller(call, backend: str):
    return call or backends.pick(backend)


def _add(total, cost):
    """Costs add up while all are known; one unknown (a backend that does not report it) makes the total unknown."""
    return None if total is None or cost is None else total + cost


def money(cost) -> str:
    return "cost unknown" if cost is None else f"US${cost:.3f}"


def _labels(prefix: str, fs: list[tuple]) -> list:
    return [x for i, f in enumerate(fs) for x in (f"{prefix} {i + 1} of {len(fs)}:", f)]


def snap(d: dict, t: float) -> float:
    """The kept frame a time read off a sheet names: the map rounds 1:34.533 to "1:34.5", and a frame decoded at
    94.500 can be from before a banner that came in at 94.533. The nearest kept frame within ``SNAP`` s, else ``t``;
    between two as near (94.467 and 94.533 both read "1:34.5"), the later one, where the new thing has come in."""
    times = [f["t"] for f in d["frames"]]
    k = bisect.bisect_left(times, t)
    near = [times[j] for j in (k - 1, k) if 0 <= j < len(times)]
    best = min(near, key=lambda x: (round(abs(x - t), 6), -x), default=None)
    return best if best is not None and abs(best - t) <= SNAP else t


def ask(video, question: str, model: str | None = None, effort: str = "low", rounds: int = 4, use_diary: bool = True,
        *,
        call=None, backend: str = "auto", cache: Path | None = None, transcript_file=None, lang: str | None = None,
        log=print) -> dict:
    """Round 1 sees the map of the whole video (or the diary, once it has been written), answers provisionally and
    asks for the windows that decide it; the next rounds see those windows up close (and full-size frames) and
    correct. It stops when the model asks for nothing more."""
    call = _caller(call, backend)
    model = model or backends.default_model(call, strong=False)
    d = index.open_index(video, cache)
    # two questions in the same second (agents in parallel) must not write over each other's sheets
    folder = Path(tempfile.mkdtemp(prefix=f"ask_{time.strftime('%Y%m%d_%H%M%S')}_", dir=d["folder"]))
    system = (f"{SYSTEM_ASK}\n\nThe video is {mmss(d['dur'], 0)} long.\n\n"
              f"SPEECH with timestamps:\n{transcript.speech(transcript.words(video, transcript_file))}")
    diary_file = d["folder"] / "diary.json"
    if use_diary and diary_file.is_file():
        lines = json.loads(diary_file.read_text(encoding="utf-8"))["lines"]
        system += ("\n\nVISUAL DIARY of the whole video (by another model; it may get small text and detail wrong):\n"
                   + "\n".join(f"{mmss(x['t'])} {x['d']}" for x in lines))
        blocks, map_tokens = [], 0
    else:
        fs = sheets.map_sheets(d)
        blocks, map_tokens = _labels("Map sheet", fs) + [HOW_MAP], sheets.tokens(f[1] for f in fs)
    # the speech and the text on screen pulled the answers (and the question itself) into their language, even when
    # told not to; copying the question first and naming its language kept them in the language of the question
    rule = ("question_copy = the QUESTION(S) above, copied verbatim, without translating. language = "
            + (f"{lang}. Write question, answer and seen in {lang}" if lang else
               "the language of question_copy, named in English. Write question, answer and seen in that language")
            + "; text copied from the screen stays as it is.")
    cost = secs = 0.0
    seen, answer, record, shown, map_blocks = 0, None, [], [], blocks
    for rnd in range(1, rounds + 1):
        if rnd == 1:
            prompt = (f"QUESTION(S):\n{question}\n{rule}\n\nRound 1. Answer provisionally and ask for the WINDOWS you want to "
                      f"see up close (at most {MAX_WINDOWS}, each up to {MAX_WINDOW:.0f} s, times m:ss.d, with a "
                      "margin of 2 s before and 3 s after): the ones that decide the answer and the exact instant; if "
                      "you do not know where it is, or more than one place could match (several notes, several "
                      "stamps), ask for a window on each candidate. zoom = instants where you want a big frame to "
                      f"read small text (at most {MAX_ZOOM}). seen = what the map shows at the instant you give.")
        else:
            prompt = (f"QUESTION(S):\n{question}\n{rule}\n\nRound {rnd}. The images are the windows you asked for. Your answer "
                      f"from the previous round:\n{json.dumps(answer, ensure_ascii=False)}\n\nCheck each answer "
                      "against these images before keeping it: in seen, copy exactly what the close-up frames show at "
                      "the instant you give, with any text on screen copied letter by letter. If what you see does not "
                      "match the question (a different text, a different object), the previous answer is wrong: ask "
                      "for windows on other candidates (where the speech or your earlier look suggests it could be) "
                      "and lower the confidence. The images are "
                      "worth more than the map. Give the exact instants read from the frames: the start of an event "
                      "is the first frame where it appears. Ask for other windows ONLY if some answer is still not "
                      "decided by what you saw; if everything is decided, return both lists empty.")
        r, c, s = call(system, blocks, prompt, S_ASK, model, effort, True)
        cost, secs, answer = _add(cost, c), secs + s, r["answers"]
        record.append({"round": rnd, "cost": c, "seconds": round(s, 1), **r})
        log(f"  round {rnd}: {s:.0f} s, {money(c)}, asked for {len(r['windows'])} window(s) and "
            f"{len(r['zoom'])} frame(s)")
        blocks, again, closer = [], [], []
        for i, w in enumerate(r["windows"][:MAX_WINDOWS]):
            try:
                a, b = seconds(w["start"]), seconds(w["end"])
            except ValueError:
                continue
            a, b = max(0.0, a), min(b, a + MAX_WINDOW)
            if b <= a:
                continue
            seen_in = [y - x for x, y in shown if a >= x - 1 and b <= y + 1]
            if seen_in:
                inner = [f["t"] for f in d["frames"] if a <= f["t"] <= b]
                if inner and b - a < min(seen_in) / 2:
                    # a narrower look inside a window it has seen: the close-up was too small to read, so the frames
                    # of that stretch go full size
                    closer += [t for t in inner if t not in closer]
                else:
                    again.append(f"{mmss(a)} to {mmss(b)}")
                continue
            shown.append((a, b))
            path, size, n = sheets.window(d, a, b, folder / f"r{rnd}_window{i + 1:02d}.jpg")
            seen += n
            blocks += [f"Window {i + 1} ({w['why']}), {mmss(a)} to {mmss(b)}: frames with something new, in "
                       "reading order, with the time m:ss.cc:", (path, size)]
        if again and not blocks and not r["zoom"] and map_blocks:
            # a model stuck on its first candidate asks for the same windows round after round: show it the whole
            # video again so it can look somewhere else
            blocks = [f"You asked again only for windows you have already seen ({', '.join(again)}); they are not "
                      "sent again. Here is the MAP of the whole video again: look in it for OTHER candidates and ask "
                      "for windows there. If there is none, keep your answer and lower the confidence."] + map_blocks
        for i, t in enumerate(closer[::-(-len(closer) // MAX_ZOOM)] if closer else []):
            try:
                blocks += [f"Full frame at {mmss(t, 2)} (inside a window you have seen):",
                           sheets.full_frame(video, t, folder / f"r{rnd}_close{i + 1}.jpg")]
            except subprocess.CalledProcessError:
                continue
        for i, t in enumerate(r["zoom"][:MAX_ZOOM]):
            try:
                at = snap(d, seconds(t))
                blocks += [f"Full frame at {mmss(at, 2)}:",
                           sheets.full_frame(video, at, folder / f"r{rnd}_frame{i + 1}.jpg")]
            except (ValueError, subprocess.CalledProcessError):
                continue
        if not blocks:
            break
    out = {"question": question, "answers": answer, "cost": None if cost is None else round(cost, 3), "seconds": round(secs, 1),
           "frames_up_close": seen, "map_tokens": map_tokens, "rounds": record, "folder": str(folder)}
    (folder / "answer.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


def chunks(d: dict, size: float, start: float = 0.0, end: float = 0.0) -> list[tuple[float, float]]:
    """The video (or only ``[start, end)``) in pieces of about ``size`` s, each ending at the nearest cut (up to 12 s
    away); a short rest goes with the last piece."""
    cuts = [f["t"] for f in d["frames"] if f["kind"] == "cut"]
    total = min(float(end), float(d["dur"])) if end else float(d["dur"])
    out, a = [], max(0.0, float(start))
    while a < total - 1:
        target = min(total, a + size)
        if total - target < size * .35:
            b = total
        else:
            near = [c for c in cuts if target - 12 <= c <= target + 12 and c > a]
            b = min(near, key=lambda c: abs(c - target)) if near else target
        out.append((a, b))
        a = b
    return out


def by_chunk(video, name: str, request: str, model: str, effort: str = "low", size: float = 150.0, workers: int = 2,
             tile=(160, 90), *, start: float = 0.0, end: float = 0.0, call=None, backend: str = "auto",
             cache: Path | None = None, transcript_file=None, lang: str | None = None, default_lang: str = "English",
             log=print) -> dict:
    """One call per chunk (``size`` s), ``workers`` at a time; joins the lines in ``<name>.json`` and ``.txt``. With
    ``start``/``end``, only that part of the video, and what falls outside it is left out."""
    call = _caller(call, backend)
    model = model or backends.default_model(call, strong=name.startswith("find"))
    d = index.open_index(video, cache)
    words = transcript.words(video, transcript_file)
    folder = d["folder"] / name
    folder.mkdir(parents=True, exist_ok=True)
    pieces = chunks(d, size, start, end)
    system = _system(lang, default_lang)
    lock, done, costs = threading.Lock(), {}, []
    cols = 2560 // tile[0]                  # 160x90: 16 x 13 = 208 per sheet, what got the most right

    def one(piece):
        a, b = piece
        with lock:
            fs_ = index.select(d, a, b, 8.0)
            fs = sheets.sheets(d, fs_, folder, f"t{int(a):05d}", tile, cols, 1360 // (tile[1] + 14), 14, 11)
        prompt = (f"You are watching an excerpt of a video, from {mmss(a)} to {mmss(b)}. {HOW_CHUNK}\n\nThe speech of "
                  f"the excerpt:\n{transcript.speech(words, a, b)}\n\n{request}")
        for attempt in range(2):
            try:
                r, c, s = call(system, _labels("Sheet", fs), prompt, S_LINES, model, effort, False)
                break
            except Exception as error:  # noqa: BLE001 - a chunk that does not come back is left out and reported
                if attempt:
                    log(f"  {mmss(a)} to {mmss(b)} got no answer: {str(error)[:160]}")
                    return
        done[a] = r["lines"]
        costs.append(c)
        log(f"  {mmss(a)} to {mmss(b)}: {len(fs_)} frames, {len(r['lines'])} lines, {s:.0f} s, {money(c)}")

    began = time.monotonic()
    with ThreadPoolExecutor(max(1, workers)) as ex:
        list(ex.map(one, pieces))
    lines = []
    for a in sorted(done):
        for x in done[a]:
            try:
                lines.append({**x, "t": round(seconds(x["t"]), 2)})
            except ValueError:
                continue
    if (start or end) and pieces:
        lines = [x for x in lines if pieces[0][0] <= x["t"] <= pieces[-1][1]]
    lines.sort(key=lambda x: x["t"])
    out = {"lines": lines, "cost": _total(costs), "seconds": round(time.monotonic() - began, 1),
           "chunks": len(done), "chunks_requested": len(pieces), "missing": [[a, b] for a, b in pieces if a not in done]}
    (d["folder"] / f"{name}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    (d["folder"] / f"{name}.txt").write_text("\n".join(f"{mmss(x['t'])} {x['d']}" for x in lines), encoding="utf-8")
    out["file"] = str(d["folder"] / f"{name}.txt")
    return out


def _total(costs: list) -> float | None:
    total = 0.0
    for c in costs:
        total = _add(total, c)
    return None if total is None else round(total, 3)


def diary(video, model: str | None = None, effort: str = "low", workers: int = 2, **k) -> dict:
    """The visual diary of the whole video (it stays cached; questions use it in place of the map)."""
    return by_chunk(video, "diary", P_DIARY, model, effort, 60.0, workers, (176, 99), **k)


def find(video, what: str, model: str | None = None, effort: str = "low", size: float = 150.0, workers: int = 2, *,
         start: float = 0.0, end: float = 0.0, **k) -> dict:
    """Every occurrence of ``what`` in the video (or only in ``[start, end)``, in a separate list), with its time."""
    name = "find_" + (re.sub(r"[^\w]+", "_", what.lower())[:40].strip("_") or "all")
    if start or end:
        name += f"_{int(start)}_{int(end) if end else 'end'}"
    k.setdefault("default_lang", "the language of the request")
    return by_chunk(video, name, P_FIND.format(what=what), model, effort, size, workers, (160, 90), start=start,
                    end=end, **k)


def _strip(d: dict, n: int, t: float):
    """The frames around ``t`` (2 before, 4 from it on) in a strip of 320x180, with the item number."""
    fs = [f for f in d["frames"] if t - 1.2 <= f["t"] < t - .01][-2:] + \
         [f for f in d["frames"] if t - .01 <= f["t"] <= t + 1.6][:4]
    img = Image.new("RGB", (6 * 320, 200), (14, 14, 14))
    pen, letters = ImageDraw.Draw(img), sheets.font(15)
    for k, f in enumerate(fs):
        img.paste(Image.fromarray(cv2.cvtColor(index.frame_image(d, f), cv2.COLOR_BGR2RGB)), (k * 320, 20))
        pen.text((k * 320 + 4, 1), (f"[{n}] " if k == 0 else "") + mmss(f["t"], 2), font=letters, fill=sheets.TIME_COLOR)
    return img


def _instant(text, t: float) -> float | None:
    """The instant read on the close-up strip, only when it falls on it (the frames go from 1.2 s before to 1.6 s
    after)."""
    try:
        seen = seconds(text) if str(text or "").strip() else None
    except ValueError:
        return None
    return round(seen, 2) if seen is not None and t - 1.3 <= seen <= t + 1.7 else None


def _read_list(path: Path) -> list[dict]:
    """The lines of a list: the JSON of ``find`` (``{"lines": [{"t", "d"}]}``) or a text file of ``m:ss.d what``."""
    if path.suffix.lower() == ".json":
        return json.loads(path.read_text(encoding="utf-8"))["lines"]
    lines = []
    for line in path.read_text(encoding="utf-8").splitlines():
        when, _, what = line.strip().partition(" ")
        try:
            lines.append({"t": round(seconds(when), 2), "d": what.strip()})
        except ValueError:
            continue
    return lines


def _find_list(folder: Path, name: str) -> Path:
    given = Path(name)
    if given.is_file():
        return given
    for candidate in (folder / f"{name}.json", folder / f"find_{name}.json"):
        if candidate.is_file():
            return candidate
    found = sorted(folder.glob(f"*{name}*.json"))
    if not found:
        raise FileNotFoundError(f"no list called {name!r} in {folder} (run olho find first, or give a file)")
    return found[0]


def check(video, name: str, model: str | None = None, effort: str = "low", workers: int = 2, per: int = 14, *,
          presence: bool = False, call=None, backend: str = "auto", cache: Path | None = None, transcript_file=None,
          lang: str | None = None, log=print) -> dict:
    """The close-up round of a list (from ``find``, or a file): each line gets a strip of close-up frames, a verdict
    (yes, no, unsure) and the instant read on the frames (``t_seen``). For defects, writes ``<list>_checked.json`` and a
    ``.txt`` with only what was confirmed, worst first; with ``presence`` (a list that is not of defects: is it on
    screen?), ``<list>_presence``, in video order."""
    call = _caller(call, backend)
    model = model or backends.default_model(call, strong=False)
    d = index.open_index(video, cache)
    words = transcript.words(video, transcript_file)
    path = _find_list(d["folder"], name)
    lines = _read_list(path)
    folder = d["folder"] / f"{path.stem}_check"
    folder.mkdir(exist_ok=True)
    system = _system(lang, "the language of the list")
    lock, votes, costs = threading.Lock(), {}, []

    def batch(i):
        part = [(n, lines[n]) for n in range(i, min(i + per, len(lines)))]
        with lock:
            fs = []
            for p in range(0, len(part), 7):
                strips = [_strip(d, n, x["t"]) for n, x in part[p:p + 7]]
                img = Image.new("RGB", (1920, 200 * len(strips)))
                for k, s in enumerate(strips):
                    img.paste(s, (0, 200 * k))
                out_path = folder / f"c{i:04d}_{p // 7}.jpg"
                img.save(out_path, quality=88)
                fs.append((out_path, img.size))
        items = "\n".join(f"[{n}] {mmss(x['t'])} {x['d']}\n    speech: {transcript.speech(words, x['t'] - 4, x['t'] + 4, 40)}"
                          for n, x in part)
        request, schema = (P_PRESENCE, S_PRESENCE) if presence else (P_CHECK, S_CHECK)
        try:
            r, c, s = call(system, list(fs), request.format(items=items), schema, model, effort, False)
        except Exception as error:  # noqa: BLE001 - a batch that does not come back stays without a verdict
            log(f"  batch {i} got no answer: {str(error)[:160]}")
            return
        for x in r["items"]:
            votes[x["n"]] = x
        costs.append(c)

    began = time.monotonic()
    with ThreadPoolExecutor(max(1, workers)) as ex:
        list(ex.map(batch, range(0, len(lines), per)))
    for n, x in enumerate(lines):
        vote = votes.get(n, {})
        x.update({k: vote.get(k) for k in (("v", "note") if presence else ("v", "sev", "note"))})
        x["t_seen"] = _instant(vote.get("t"), x["t"])
    out = {"lines": lines, "cost": _total(costs), "seconds": round(time.monotonic() - began, 1)}
    target = d["folder"] / f"{path.stem}_{'presence' if presence else 'checked'}"
    target.with_suffix(".json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

    def when(x) -> str:     # the instant read up close, with hundredths; without it, the one of the list
        return mmss(x["t_seen"], 2) if x["t_seen"] is not None else mmss(x["t"])

    yes = [x for x in lines if x["v"] == "yes"]
    if presence:
        text = "\n".join(f"{when(x)} {x['d']} | {x['note']}"
                         for x in sorted(yes, key=lambda x: x["t_seen"] if x["t_seen"] is not None else x["t"]))
    else:
        text = "\n".join(f"{when(x)} [{x['sev']}] {x['d']} | {x['note']}"
                         for x in sorted(yes, key=lambda x: (-(x["sev"] or 0), x["t"])))
    target.with_suffix(".txt").write_text(text, encoding="utf-8")
    out["count"] = {v: sum(x["v"] == v for x in lines) for v in ("yes", "unsure", "no")}
    out["file"] = str(target.with_suffix(".txt"))
    return out
