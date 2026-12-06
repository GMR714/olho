"""olho: let an AI agent watch a whole video.

Without a model (your own agent looks at the images these write):
  olho map    VIDEO                    index the video and write the map: contact sheets of the whole video
  olho window VIDEO 1:10-1:16 [...]    a close-up sheet of every changed frame in each range (up to ~8 s works best)
  olho frame  VIDEO TIME [TIME...]     full-size frames, to read small text

With a model (--backend auto finds one: Claude Code, Anthropic API, any OpenAI-compatible server, Codex, Antigravity,
or any CLI through --cmd):
  olho ask    VIDEO "question(s)"      rounds: the map, then the windows it asks for; answers with timestamps
  olho find   VIDEO "what"             every occurrence of something, with its time (Opus, 150 s per call)
  olho diary  VIDEO                    a visual diary of the whole video; later questions use it in place of the map
  olho check  VIDEO LIST               re-check each line of a list up close: is it a defect, or (--presence) is it
                                       on screen; reads the exact instant

Times: seconds (75.3) or m:ss.d (1:15.3). Speech: subtitles next to the video starting with its name (.srt, .vtt,
YouTube .json3) or --transcript FILE. Results and sheets go to the cache folder printed by each command.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from olho import backends, index, sheets, transcript, watch
from olho.sheets import mmss, seconds

AI_COMMANDS = ("ask", "find", "diary", "check")


def _time(text: str) -> float:
    try:
        return seconds(text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"not a time: {text!r} (use 75.3 or 1:15.3)") from None


def parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("video")
    common.add_argument("--cache-dir", type=Path, default=None, help="where indexes and sheets go (env OLHO_CACHE)")
    common.add_argument("--transcript", type=Path, default=None, help=".srt, .vtt, .json3 or a JSON word list")

    ai = argparse.ArgumentParser(add_help=False)
    ai.add_argument("--model", default="", help=f"Claude backends: {watch.OPUS} for find, {watch.SONNET} for the rest; "
                    "the others: their own default (the openai backend needs one, or OLHO_MODEL)")
    ai.add_argument("--effort", default="low", choices=["low", "medium", "high", "xhigh", "max"],
                    help="low by default: more effort did not get more right once the right frames were shown")
    ai.add_argument("--backend", default="auto",
                    choices=["auto", "cli", "claude", "api", "anthropic", "openai", "codex", "agy", "cmd"],
                    help="auto (env OLHO_BACKEND, else the first found: claude, ANTHROPIC_API_KEY, OLHO_BASE_URL/"
                         "OPENAI_API_KEY, codex, agy, OLHO_CMD)")
    ai.add_argument("--cmd", default=None, help="any CLI as a template, e.g. 'mycli --image {images} --file "
                                                "{prompt_file}' (also {schema_file}, {dir}, {model}); implies --backend cmd")
    ai.add_argument("--lang", default=None, help="language of the answers (default: the language of the question)")
    ai.add_argument("--workers", type=int, default=2, help="calls at the same time for find, diary and check")
    ai.add_argument("--json", action="store_true", help="print the whole result as JSON")

    ap = argparse.ArgumentParser(prog="olho", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--version", action="version", version=f"olho {__import__('olho').__version__}")
    sub = ap.add_subparsers(dest="command", required=True, metavar="command")
    sub.add_parser("map", parents=[common], help="index the video and write the map sheets (no AI)")
    p = sub.add_parser("window", parents=[common], help="close-up sheets of ranges (no model)")
    p.add_argument("ranges", nargs="+", help="START-END ranges (1:10-1:16), or START END")
    p = sub.add_parser("frame", parents=[common], help="full-size frames (no model)")
    p.add_argument("times", nargs="+", type=_time)
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--out", type=Path, default=None)
    p = sub.add_parser("ask", parents=[common, ai], help="answer questions about the video, with timestamps")
    p.add_argument("text", metavar="question")
    p.add_argument("--rounds", type=int, default=4)
    p.add_argument("--no-diary", action="store_true", help="use the map even if the diary was written")
    p = sub.add_parser("find", parents=[common, ai], help="every occurrence of something, with its time")
    p.add_argument("text", metavar="what")
    p.add_argument("--chunk", type=float, default=150.0, help="seconds per call")
    p.add_argument("--start", type=_time, default=0.0)
    p.add_argument("--end", type=_time, default=0.0, help="0 = the end of the video")
    sub.add_parser("diary", parents=[common, ai], help="a visual diary of the whole video")
    p = sub.add_parser("check", parents=[common, ai], help="re-check each line of a list up close")
    p.add_argument("text", metavar="list", help="a list name from find, or a .json/.txt file")
    p.add_argument("--presence", action="store_true", help="is each item on screen (a list that is not of defects)")
    return ap


def _ranges(texts: list[str]) -> list[tuple[float, float]]:
    """``["1:10-1:16", ...]``, or ``[START, END]``."""
    if len(texts) == 2 and not any("-" in x for x in texts):
        return [(seconds(texts[0]), seconds(texts[1]))]
    out = []
    for text in texts:
        a, sep, b = text.partition("-")
        if not sep:
            raise ValueError(f"not a range: {text!r} (use START-END, like 1:10-1:16)")
        out.append((seconds(a), seconds(b)))
    return out


def _ai_args(a) -> dict:
    call = backends.pick("cmd", template=a.cmd) if a.cmd else backends.pick(a.backend)
    return {"model": a.model or backends.default_model(call, strong=a.command == "find"), "effort": a.effort,
            "call": call, "cache": a.cache_dir, "transcript_file": a.transcript, "lang": a.lang,
            "log": (lambda *_: None) if a.json else (lambda msg: print(msg, file=sys.stderr))}


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    ap = parser()
    a = ap.parse_args(argv)
    if not Path(a.video).is_file():
        ap.error(f"the video does not exist: {a.video}")
    if a.transcript and not a.transcript.is_file():
        ap.error(f"the transcript does not exist: {a.transcript}")
    if a.command == "map":
        d = index.open_index(a.video, a.cache_dir)
        fs = sheets.map_sheets(d)
        speech_file = d["folder"] / "speech.txt"
        speech_file.write_text(transcript.speech(transcript.words(a.video, a.transcript)), encoding="utf-8")
        print(f"{len(fs)} sheet(s), {sheets.tokens(f[1] for f in fs)} tokens, video {mmss(d['dur'], 0)}:")
        for path, _ in fs:
            print(f"  {path}")
        print(f"speech: {speech_file}")
        return 0
    if a.command == "window":
        try:
            ranges = _ranges(a.ranges)
        except ValueError as error:
            ap.error(str(error))
        d = index.open_index(a.video, a.cache_dir)
        for start, end in ranges:
            path, size, n = sheets.window(d, start, end, d["folder"] / "windows" / f"window_{start:.1f}_{end:.1f}.jpg")
            print(f"{n} frame(s), {mmss(start)} to {mmss(end)}: {path}")
        return 0
    if a.command == "frame":
        d = index.open_index(a.video, a.cache_dir)
        for t in (watch.snap(d, t) for t in a.times):     # a time read off the map is rounded to 0.1 s
            path, size = sheets.full_frame(a.video, t, d["folder"] / "frames" / f"frame_{t:.2f}.jpg", a.width)
            print(f"{size[0]}x{size[1]} at {mmss(t, 2)}: {path}")
        return 0
    try:
        k = _ai_args(a)
        if a.command == "ask":
            out = watch.ask(a.video, a.text, rounds=a.rounds, use_diary=not a.no_diary, **k)
        elif a.command == "find":
            out = watch.find(a.video, a.text, size=a.chunk, workers=a.workers, start=a.start, end=a.end, **k)
        elif a.command == "diary":
            out = watch.diary(a.video, workers=a.workers, **k)
        else:
            out = watch.check(a.video, a.text, workers=a.workers, presence=a.presence, **k)
    except (backends.BackendError, FileNotFoundError) as error:
        print(f"olho: {error}", file=sys.stderr)
        return 1
    if a.json:
        print(json.dumps(out, ensure_ascii=False, indent=1, default=str))
    elif a.command == "ask":
        for x in out["answers"] or []:
            print(f"- {x['question']}\n  {x['answer']}  [{', '.join(x['times'])}] confidence {x['confidence']}")
        print(f"{len(out['rounds'])} round(s), {out['seconds']} s, {watch.money(out['cost'])}; sheets in "
              f"{out['folder']}")
    elif a.command == "check":
        print(f"check: {out['count']}, {out['seconds']} s, {watch.money(out['cost'])}: {out['file']}")
    else:
        print(f"{len(out['lines'])} line(s), {out['seconds']} s, {watch.money(out['cost'])}, {out['chunks']} of "
              f"{out['chunks_requested']} chunk(s): {out['file']}")
    return 1 if out.get("chunks_requested") and not out.get("chunks") else 0


if __name__ == "__main__":
    sys.exit(main())
