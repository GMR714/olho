"""olho against one frame per second on a busy film: the same model and the same twelve questions.

    python examples/film/bench.py onefps tears_busy.mp4 --runs 3 --backend cli --out claude_sonnet_onefps.jsonl
    python examples/film/bench.py olho   tears_busy.mp4 --runs 3 --backend cli --out claude_sonnet_olho.jsonl
    python examples/film/grade.py claude_sonnet_olho.jsonl claude_sonnet_onefps.jsonl

`onefps` is olho's own pipeline with the index replaced by the frame on screen at 0.5, 1.5, 2.5 s ...: same model,
same prompt, same sheets, same close-up windows; only the frames differ. Get tears_busy.mp4 from the repository's
releases or cut it from the Blender Foundation's file (README.md says how).

Each output line is one answer: question id, run, answer, the times the model gave, seconds from the request to the
answer and the list-price cost the backend reported. The first line is the index, built once from an empty cache and
timed. The questions go one at a time, in order, run after run.
"""
import argparse
import json
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
QUESTIONS = json.loads((HERE / "questions.json").read_text(encoding="utf-8"))


def one_frame_per_second(real):
    """olho's pipeline with its index replaced by one frame per second (the frame on screen at 0.5, 1.5, 2.5 s ...):
    same model, same prompt, same sheets; only the frames differ."""
    def open_index(video, cache=None):
        d = real(video, cache)
        frames, out, j = d["frames"], [], 0
        for s in range(int(d["dur"])):
            t = s + 0.5
            while j + 1 < len(frames) and frames[j + 1]["t"] <= t:
                j += 1
            out.append({**frames[j], "t": float(t), "kind": "new"})
        return {**d, "frames": out}
    return open_index


def ask(video: Path, question: str, model: str | None, cache: Path, backend: str) -> dict:
    from olho import watch

    began = time.monotonic()
    out = watch.ask(video, question, model, backend=backend, cache=cache, log=lambda *_: None)
    seconds = round(time.monotonic() - began, 1)
    a = out["answers"][0] if out["answers"] else {}
    return {"answer": a.get("answer"), "times": a.get("times"), "seen": a.get("seen"), "seconds": seconds,
            "cost": out.get("cost"), "rounds": len(out["rounds"])}


def patiently(fn):
    """A rate limit or an overloaded server is not an answer: wait and ask again, up to six times."""
    for attempt in range(6):
        try:
            return fn()
        except Exception as error:  # olho's BackendError
            text = str(error)
            if attempt == 5 or not any(s in text.lower() for s in ("429", "503", "529", "rate limit", "overloaded")):
                return {"error": text[:300]}
            time.sleep(20 * (attempt + 1))


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("mode", choices=["olho", "onefps"], help="olho, or olho's pipeline fed one frame per second")
    p.add_argument("video", type=Path)
    p.add_argument("--runs", type=int, default=3)
    p.add_argument("--backend", default="cli", help="any olho backend (cli = Claude Code, the default)")
    p.add_argument("--model", help="the backend's default model unless given")
    p.add_argument("--out", type=Path, help="default: examples/film/results/<mode>.jsonl")
    a = p.parse_args(argv)
    from olho import backends, index

    model = a.model or backends.default_model(backends.pick(a.backend), strong=False)
    out = a.out or HERE / "results" / f"{a.mode}.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        def write(row):
            f.write(json.dumps({"mode": a.mode, "model": model, **row}, ensure_ascii=False) + "\n")
            f.flush()

        cache = Path(tempfile.mkdtemp(prefix="olho_film_"))
        began = time.monotonic()
        index.open_index(a.video, cache)
        write({"setup": "index from an empty cache", "seconds": round(time.monotonic() - began, 1),
               "backend": a.backend})
        if a.mode == "onefps":
            index.open_index = one_frame_per_second(index.open_index)
        print(f"index done; asking {len(QUESTIONS)} questions x {a.runs} runs", flush=True)
        for run in range(1, a.runs + 1):
            for q in QUESTIONS:
                r = patiently(lambda: ask(a.video, q["question"], model, cache, a.backend))
                write({"id": q["id"], "run": run, **r})
                print(q["id"], run, r.get("seconds"), (r.get("answer") or r.get("error") or "")[:120], flush=True)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
