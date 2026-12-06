"""The needle question to one Gemini model three ways: its default video input, its agentic video mode, and olho.

    python examples/needle/make_needle.py needle.mp4
    python examples/needle/gemini_needle.py default needle.mp4
    python examples/needle/gemini_needle.py agentic needle.mp4
    python examples/needle/gemini_needle.py olho    needle.mp4

GEMINI_API_KEY comes from the environment and is never printed. The model is gemini-3.5-flash-lite unless a third
argument names another one. Gemini's own two modes go through the Interactions API with the video inline; "agentic"
only adds "processing": "agentic" to the video. olho goes through Gemini's OpenAI-compatible endpoint with the
`openai` backend; its time includes indexing the video the first time (the index is cached per file afterwards).
Each mode prints the answer, the seconds from the request to the answer, and the tokens Gemini reported.
"""
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request

QUESTION = "Something pops up on screen for a split second. When does it appear, and what exactly does it say?"
INTERACTIONS = "https://generativelanguage.googleapis.com/v1beta/interactions"
OPENAI_COMPATIBLE = "https://generativelanguage.googleapis.com/v1beta/openai"


def _call(body=None, url=INTERACTIONS):
    request = urllib.request.Request(
        url, data=json.dumps(body).encode() if body is not None else None, method="POST" if body else "GET",
        headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"], "Content-Type": "application/json",
                 "Api-Revision": "2026-05-20"})
    try:
        with urllib.request.urlopen(request, timeout=600) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as error:
        return {"status": "error", "error": error.code, "body": error.read().decode(errors="replace")[:800]}


def gemini(video, model, agentic):
    part = {"type": "video", "data": base64.b64encode(open(video, "rb").read()).decode(), "mime_type": "video/mp4"}
    if agentic:
        part["processing"] = "agentic"
    began = time.monotonic()
    result = _call({"model": model, "input": [part, {"type": "text", "text": QUESTION}], "background": True})
    while result.get("status") == "in_progress" and "id" in result:
        time.sleep(3)
        result = _call(url=f"{INTERACTIONS}/{result['id']}")
    steps = result.get("steps", [])
    return {"answer": " ".join(c.get("text", "") for s in steps if s.get("type") == "model_output"
                               for c in s.get("content", [])),
            "seconds": round(time.monotonic() - began, 1),
            "tokens": (result.get("usage") or {}).get("total_tokens"),
            "tool_calls": sum(s.get("type") == "processing_call" for s in steps),
            "status": result.get("status"), "error": result.get("body")}


def olho_on_gemini(video, model):
    os.environ["OLHO_BASE_URL"] = OPENAI_COMPATIBLE
    os.environ["OLHO_API_KEY"] = os.environ["GEMINI_API_KEY"]
    from olho import backends, watch

    tokens, post = [], backends._post

    def counted(*args, **kwargs):  # the openai backend prints no tokens; keep the usage Gemini sends back
        response = post(*args, **kwargs)
        tokens.append((response.get("usage") or {}).get("total_tokens") or 0)
        return response

    backends._post = counted
    began = time.monotonic()
    out = watch.ask(video, QUESTION, model, backend="openai", log=lambda *_: None)
    return {"answer": " ".join(a["answer"] for a in out["answers"]), "seconds": round(time.monotonic() - began, 1),
            "tokens": sum(tokens), "rounds": len(out["rounds"])}


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ("default", "agentic", "olho"):
        sys.exit(__doc__)
    mode, video = sys.argv[1], sys.argv[2]
    model = sys.argv[3] if len(sys.argv) > 3 else "gemini-3.5-flash-lite"
    result = olho_on_gemini(video, model) if mode == "olho" else gemini(video, model, agentic=mode == "agentic")
    print(json.dumps({"mode": mode, "model": model, **result}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
