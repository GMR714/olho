"""The two ways to call Claude with the sheets inside the request.

Every caller has the same signature, ``call(system, blocks, prompt, schema, model, effort, cache)``, and returns
``(answer, cost in US$, seconds)``. ``blocks`` are texts and sheets (``(path, (w, h))`` or a path), in order; the
``prompt`` goes last.

- ``cli``: the Claude Code CLI (``claude -p``) with the user's Claude Code login (subscription or API key). One request
  with the images inside (``stream-json``), no tools, none of the user's settings, CLAUDE.md, plugins or hooks, and no
  session saved. The CLI reports the cost (at list price, also on a subscription).
- ``api``: the Anthropic Python SDK (``pip install "olho[api]"``), with ``ANTHROPIC_API_KEY`` or an ``ant auth login``
  profile. Structured output by JSON schema, streaming, the system prompt cached when the rounds repeat it, and the
  server-side refusal fallback. The cost is computed from the usage and the price list below.
"""
from __future__ import annotations

import base64
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any, Callable

MAX_SIDE = 1568                     # the longest side the model uses: anything bigger is reduced
MEDIA = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}
FALLBACK_BETA = "server-side-fallback-2026-07-01"
MAX_TOKENS = 32000
# US$ per million tokens: input, output, cache write (5 min), cache read
PRICES = {
    "claude-opus-5-5": (4.0, 20.0, 5.0, .20),
    "claude-sonnet-5-5": (2.0, 10.0, 2.5, .10),
    "claude-haiku-5-5": (.10, .50, .125, .01),
    "claude-fable-5-2": (8.0, 40.0, 10.0, .20),
}
_SESSION_VARS = ("CLAUDECODE", "CLAUDE_CODE_PLUGIN_DIRS", "CLAUDE_CODE_ENTRYPOINT")
_FENCE = re.compile(r"^\s*```(?:json)?\s*\n?(.*?)\n?\s*```\s*$", re.S)

Caller = Callable[..., tuple[dict, float, float]]


class BackendError(RuntimeError):
    """Claude did not answer (not installed, not logged in, refused, or answered something else)."""


def image_block(path) -> dict:
    """An image as a request block; one bigger than ``MAX_SIDE`` is reduced (with transparency, as PNG)."""
    from PIL import Image

    path = Path(path)
    data, media = path.read_bytes(), MEDIA.get(path.suffix.lower(), "image/jpeg")
    try:
        with Image.open(io.BytesIO(data)) as im:
            if max(im.size) > MAX_SIDE:
                im.thumbnail((MAX_SIDE, MAX_SIDE))
                out = io.BytesIO()
                if im.mode in ("RGBA", "LA", "P"):
                    im.save(out, "PNG")
                    media = "image/png"
                else:
                    im.convert("RGB").save(out, "JPEG", quality=88)
                    media = "image/jpeg"
                data = out.getvalue()
    except OSError:                                 # not an image Pillow opens: send it as it is
        pass
    return {"type": "image", "source": {"type": "base64", "media_type": media,
                                        "data": base64.b64encode(data).decode("ascii")}}


def content(blocks, prompt: str) -> list[dict]:
    """The user message content: texts and images in order, the prompt last."""
    out: list[dict[str, Any]] = []
    for b in blocks:
        if isinstance(b, str):
            out.append({"type": "text", "text": b})
        else:
            out.append(image_block(b[0] if isinstance(b, tuple) else b))
    out.append({"type": "text", "text": prompt})
    return out


def parse_json(text: str) -> Any:
    """The JSON object of an answer: without a code fence, and from the first '{' to the last '}' if text came
    around it."""
    m = _FENCE.match(text or "")
    clean = (m[1] if m else str(text or "")).strip()
    try:
        return json.loads(clean)
    except ValueError:
        a, b = clean.find("{"), clean.rfind("}")
        if a < 0 or b <= a:
            raise BackendError(f"the answer is not JSON: {clean[:200]}") from None
        return json.loads(clean[a:b + 1])


# ── Claude Code CLI ──────────────────────────────────────────────────────────────────────────────────────────────────

def claude_binary() -> str | None:
    own = os.getenv("OLHO_CLAUDE_BIN", "").strip()
    if own:
        return own if Path(own).exists() else None
    return shutil.which("claude")


def claude_command(model: str, system: str, schema: dict, effort: str, max_turns: int = 3) -> list[str]:
    binary = claude_binary()
    if not binary:
        raise BackendError("the Claude Code CLI ('claude') is not on PATH: install it "
                           "(https://code.claude.com/docs/en/setup) or use --backend api")
    cmd = [binary, "-p",
           "--output-format", "stream-json", "--input-format", "stream-json", "--verbose",
           "--model", model,
           "--max-turns", str(max_turns),
           "--tools", "",
           "--permission-mode", "dontAsk",
           "--no-session-persistence",
           "--strict-mcp-config",
           "--setting-sources", "",          # none of the user's settings: CLAUDE.md, plugins, skills, hooks
           "--system-prompt", system,
           "--json-schema", json.dumps(schema, ensure_ascii=False)]
    if effort:
        cmd += ["--effort", effort]
    return cmd


def child_env(cache: bool) -> dict[str, str]:
    """The child's environment: without the marks of the session it may run from, without memory files, and without
    prompt caching unless the rounds repeat the system prompt."""
    env = {k: v for k, v in os.environ.items() if k not in _SESSION_VARS}
    env["CLAUDE_CODE_DISABLE_CLAUDE_MDS"] = "1"
    if not cache:
        env["DISABLE_PROMPT_CACHING"] = "1"
    return env


def _result(stdout: str) -> dict:
    for line in reversed((stdout or "").strip().splitlines()):
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if isinstance(item, dict) and item.get("type") == "result":
            return item
    raise BackendError(f"the Claude CLI gave no result: {(stdout or '')[-300:]}")


def call_cli(system: str, blocks, prompt: str, schema: dict, model: str, effort: str, cache: bool, *,
             run=subprocess.run, timeout: int = 900) -> tuple[dict, float, float]:
    cmd = claude_command(model, system, schema, effort)
    message = json.dumps({"type": "user", "message": {"role": "user", "content": content(blocks, prompt)}},
                         ensure_ascii=False)
    workdir = Path(tempfile.gettempdir()) / "olho_claude"
    workdir.mkdir(parents=True, exist_ok=True)
    began = time.monotonic()
    done = run(cmd, input=message + "\n", capture_output=True, text=True, encoding="utf-8", errors="replace",
               timeout=timeout, cwd=str(workdir), env=child_env(cache))
    seconds = round(time.monotonic() - began, 1)
    try:
        body = _result(done.stdout)
    except BackendError:
        raise BackendError(f"the Claude CLI failed: {(done.stderr or done.stdout or '')[-300:]}") from None
    if body.get("is_error") or body.get("subtype") not in (None, "success"):
        raise BackendError(f"the Claude CLI failed ({body.get('subtype') or 'error'}): "
                           f"{str(body.get('result') or '')[:240]}")
    answer = body.get("structured_output")
    if not isinstance(answer, dict):
        answer = parse_json(str(body.get("result") or ""))
    return answer, float(body.get("total_cost_usd") or 0.0), seconds


# ── Anthropic API ────────────────────────────────────────────────────────────────────────────────────────────────────

def _client():
    try:
        import anthropic
    except ImportError:
        raise BackendError('the Anthropic SDK is not installed: pip install "olho[api]"') from None
    return anthropic.Anthropic()


def cost(model: str, usage) -> float:
    """US$ of one request from its usage; 0 for a model not in ``PRICES``."""
    p_in, p_out, p_write, p_read = PRICES.get(model, (0.0, 0.0, 0.0, 0.0))
    get = lambda name: float(getattr(usage, name, 0) or 0)  # noqa: E731
    return (get("input_tokens") * p_in + get("output_tokens") * p_out
            + get("cache_creation_input_tokens") * p_write + get("cache_read_input_tokens") * p_read) / 1e6


def _api_error(error: Exception, model: str) -> BackendError | None:
    """The SDK error as one line that says what to do; ``None`` for anything that is not an API error."""
    try:
        import anthropic
    except ImportError:
        return None
    if isinstance(error, anthropic.AuthenticationError):
        return BackendError("the API rejected the credentials: sign in with `ant auth login` or set ANTHROPIC_API_KEY")
    if isinstance(error, anthropic.PermissionDeniedError):
        return BackendError(f"the API key has no permission for this request: {error.message}")
    if isinstance(error, anthropic.NotFoundError):
        return BackendError(f"the API does not know the model {model} (or the endpoint): {error.message}")
    if isinstance(error, anthropic.RateLimitError):
        return BackendError("still over the API rate limit after retries: try again later or use fewer --workers")
    if isinstance(error, anthropic.APIStatusError):
        return BackendError(f"API error {error.status_code}: {error.message}")
    if isinstance(error, anthropic.APIConnectionError):
        return BackendError("could not reach the Anthropic API: check the network or the proxy")
    return None


def call_api(system: str, blocks, prompt: str, schema: dict, model: str, effort: str, cache: bool, *,
             client=None) -> tuple[dict, float, float]:
    client = client or _client()
    began = time.monotonic()
    request: dict[str, Any] = dict(
        model=model,
        max_tokens=MAX_TOKENS,
        system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}] if cache else system,
        messages=[{"role": "user", "content": content(blocks, prompt)}],
        output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
        betas=[FALLBACK_BETA],
        fallbacks="default",                        # a declined request is re-run on the fallback model
    )
    try:
        with client.beta.messages.stream(**request) as stream:
            message = stream.get_final_message()
    except Exception as error:
        mapped = _api_error(error, model)
        if mapped is None:
            raise
        raise mapped from error
    seconds = round(time.monotonic() - began, 1)
    if message.stop_reason == "refusal":
        details = getattr(message, "stop_details", None)
        raise BackendError(f"the model refused ({getattr(details, 'category', None) or 'no category'})")
    if message.stop_reason == "max_tokens":
        raise BackendError(f"the answer passed {MAX_TOKENS} tokens and was cut")
    text = next((b.text for b in message.content if getattr(b, "type", "") == "text"), "")
    return parse_json(text), cost(getattr(message, "model", model) or model, message.usage), seconds


def pick(name: str = "auto") -> Caller:
    """``cli``, ``api`` or ``auto``: ``OLHO_BACKEND`` if set, else the CLI when ``claude`` is on PATH, else the API."""
    name = (name or "auto").strip().lower()
    if name == "auto":
        name = os.getenv("OLHO_BACKEND", "").strip().lower() or ("cli" if claude_binary() else "api")
    if name == "cli":
        return call_cli
    if name == "api":
        return call_api
    raise ValueError(f"unknown backend {name!r}: use auto, cli or api")
