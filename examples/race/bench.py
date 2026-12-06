"""olho against Gemini's default video input: the same model and the same ten questions about the race video.

    python examples/race/bench.py default race.mp4 --runs 3   # Gemini's default: the video file, sampled at 1 frame/s
    python examples/race/bench.py olho    race.mp4 --runs 3   # olho, on the same model through Gemini's OpenAI endpoint
    python examples/race/grade.py examples/race/results/default.jsonl examples/race/results/olho.jsonl

Get race.mp4 from the repository's releases (or render it from examples/race/video with HyperFrames). GEMINI_API_KEY
comes from the environment and is never printed; the model is gemini-3.5-flash-lite unless --model names another.

Each output line is one answer: question id, run, answer, seconds from the request to the answer, and the tokens Gemini
reported. The first line is the setup each side needs once per video, timed: for `default` the upload to the Files API
and Gemini's processing until the file is ACTIVE; for `olho` building the index from an empty cache. The questions
go one at a time, in order, run after run; a rate-limit or overload answer waits and asks again, and only the attempt
that answered is timed.
"""
import argparse
import json
import os
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

API = "https://generativelanguage.googleapis.com"
HERE = Path(__file__).resolve().parent
QUESTIONS = json.loads((HERE / "questions.json").read_text(encoding="utf-8"))


def _request(url, body=None, headers=None, raw=False):
    h = {"x-goog-api-key": os.environ["GEMINI_API_KEY"], **(headers or {})}
    data = body if isinstance(body, bytes) else (json.dumps(body).encode() if body is not None else None)
    if data is not None and not isinstance(body, bytes):
        h.setdefault("Content-Type", "application/json")
    request = urllib.request.Request(url, data=data, headers=h, method="POST" if data is not None else "GET")
    with urllib.request.urlopen(request, timeout=900) as response:
        return (response.headers, response.read()) if raw else json.loads(response.read())


def upload(video: Path) -> tuple[str, float]:
    """The Files API, as Gemini's docs show for video: resumable upload, then wait until the file is ACTIVE."""
    began = time.monotonic()
    headers, _ = _request(f"{API}/upload/v1beta/files", {"file": {"display_name": video.stem}}, raw=True, headers={
        "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": str(video.stat().st_size),
        "X-Goog-Upload-Header-Content-Type": "video/mp4"})
    f = _request(headers["X-Goog-Upload-URL"], video.read_bytes(),
                 headers={"X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize"})["file"]
    while f.get("state") == "PROCESSING":
        time.sleep(1)
        f = _request(f"{API}/v1beta/{f['name']}")
    if f.get("state") != "ACTIVE":
        sys.exit(f"the upload ended {f.get('state')}")
    return f["uri"], round(time.monotonic() - began, 1)


def ask_default(uri: str, question: str, model: str) -> dict:
    began = time.monotonic()
    r = _request(f"{API}/v1beta/models/{model}:generateContent", {"contents": [{"role": "user", "parts": [
        {"file_data": {"mime_type": "video/mp4", "file_uri": uri}}, {"text": question}]}]})
    seconds = round(time.monotonic() - began, 1)
    parts = (r.get("candidates") or [{}])[0].get("content", {}).get("parts", [])
    usage = r.get("usageMetadata", {})
    return {"answer": " ".join(p.get("text", "") for p in parts if not p.get("thought")).strip(), "seconds": seconds,
            "tokens": usage.get("totalTokenCount"), "prompt_tokens": usage.get("promptTokenCount"),
            "by_modality": usage.get("promptTokensDetails")}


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


def ask_olho(video: Path, question: str, model: str | None, cache: Path, backend: str) -> dict:
    from olho import backends, watch

    tokens, post = [], backends._post

    def counted(*args, **kwargs):  # the openai backend prints no tokens; keep the usage the server sends back
        response = post(*args, **kwargs)
        tokens.append((response.get("usage") or {}).get("total_tokens") or 0)
        return response

    backends._post = counted
    try:
        began = time.monotonic()
        out = watch.ask(video, question, model, backend=backend, cache=cache, log=lambda *_: None)
        seconds = round(time.monotonic() - began, 1)
    finally:
        backends._post = post
    a = out["answers"][0] if out["answers"] else {}
    return {"answer": a.get("answer"), "times": a.get("times"), "seen": a.get("seen"), "seconds": seconds,
            "tokens": sum(tokens) if tokens else None, "cost": out.get("cost"), "rounds": len(out["rounds"])}


def patiently(ask):
    """A 429 or 503 is the free tier or a busy server, not an answer: wait and ask again, up to six times."""
    for attempt in range(6):
        try:
            return ask()
        except Exception as error:  # urllib's HTTPError (default) or olho's BackendError (olho)
            text = f"{getattr(error, 'code', '')} {error}"
            if attempt == 5 or not any(s in text for s in ("429", "503", "rate limit", "overloaded", "UNAVAILABLE")):
                return {"error": text[:300]}
            time.sleep(20 * (attempt + 1))


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("mode", choices=["default", "olho", "onefps"],
                   help="default: Gemini's own video input; olho; onefps: olho's pipeline fed one frame per second")
    p.add_argument("video", type=Path)
    p.add_argument("--runs", type=int, default=3)
    p.add_argument("--backend", default="openai", help="olho's backend for olho/onefps: openai (Gemini's "
                   "OpenAI-compatible endpoint, the default) or any other olho backend, e.g. cli for Claude Code")
    p.add_argument("--model", help="default: gemini-3.5-flash-lite on Gemini, olho's own default elsewhere")
    p.add_argument("--out", type=Path, help="default: examples/race/results/<mode>.jsonl")
    a = p.parse_args(argv)
    gemini = a.mode == "default" or a.backend == "openai"
    model = a.model or ("gemini-3.5-flash-lite" if gemini else None)
    out = a.out or HERE / "results" / f"{a.mode}.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        def write(row):
            f.write(json.dumps({"mode": a.mode, "model": model, **row}, ensure_ascii=False) + "\n")
            f.flush()

        if a.mode == "default":
            uri, seconds = upload(a.video)
            write({"setup": "upload to the Files API and processing until ACTIVE", "seconds": seconds,
                   "bytes": a.video.stat().st_size})
            ask = lambda q: ask_default(uri, q, model)  # noqa: E731
        else:
            if a.backend == "openai":
                os.environ.setdefault("OLHO_BASE_URL", f"{API}/v1beta/openai")
                os.environ.setdefault("OLHO_API_KEY", os.environ.get("GEMINI_API_KEY", ""))
            from olho import backends, index
            if model is None:
                model = backends.default_model(backends.pick(a.backend), strong=False)
            cache = Path(tempfile.mkdtemp(prefix="olho_race_"))
            began = time.monotonic()
            index.open_index(a.video, cache)
            write({"setup": "index from an empty cache", "seconds": round(time.monotonic() - began, 1),
                   "backend": a.backend})
            if a.mode == "onefps":
                index.open_index = one_frame_per_second(index.open_index)
            ask = lambda q: ask_olho(a.video, q, model, cache, a.backend)  # noqa: E731
        print(f"setup done; asking {len(QUESTIONS)} questions x {a.runs} runs", flush=True)
        for run in range(1, a.runs + 1):
            for q in QUESTIONS:
                r = patiently(lambda: ask(q["question"]))
                write({"id": q["id"], "run": run, **r})
                print(q["id"], run, r.get("seconds"), r.get("tokens"), (r.get("answer") or r.get("error") or "")[:110],
                      flush=True)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
