"""The ways to call a model with the sheets: Claude, any OpenAI-compatible server, or an agent CLI.

Every caller has the same signature, ``call(system, blocks, prompt, schema, model, effort, cache)``, and returns
``(answer, cost in US$ or None when unknown, seconds)``. ``blocks`` are texts and sheets (``(path, (w, h))`` or a path),
in order; the ``prompt`` goes last. ``model`` may be ``None``: the backend's own default.

- ``cli``: the Claude Code CLI (``claude -p``) with the user's Claude Code login (subscription or API key). One request
  with the images inside (``stream-json``), no tools, none of the user's settings, CLAUDE.md, plugins or hooks, and no
  session saved. The CLI reports the cost (at list price, also on a subscription).
- ``api``: the Anthropic Python SDK (``pip install "olho[api]"``), with ``ANTHROPIC_API_KEY`` or an ``ant auth login``
  profile. Structured output by JSON schema, streaming, the system prompt cached when the rounds repeat it, and the
  server-side refusal fallback. The cost is computed from the usage and the price list below.
- ``openai``: any server that speaks the OpenAI Chat Completions API (OpenAI, Gemini, OpenRouter, Ollama, LM Studio,
  vLLM), at ``OLHO_BASE_URL`` with ``OLHO_API_KEY`` or ``OPENAI_API_KEY``. Images inside the request.
- ``codex``: the Codex CLI (``codex exec``) with the user's login, images inside the request, read-only sandbox.
- ``agy``: the Antigravity CLI with the user's Google plan; the images are files it opens in an empty folder.
- ``cmd``: any other CLI, by the command template in ``OLHO_CMD`` (``{images}``, ``{prompt_file}``, ``{schema_file}``,
  ``{dir}``, ``{model}``); without ``{prompt_file}`` the prompt goes on stdin. The answer is the JSON in its output.

Outside Claude, every answer is checked against the schema, and one that fails goes back once with the error.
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
import urllib.error
import urllib.request
from functools import partial
from pathlib import Path
from typing import Any, Callable

OPUS, SONNET = "claude-opus-5-5", "claude-sonnet-5-5"
# the most current Claude models take (Opus 4.7+, Sonnet 5+): anything bigger is reduced. At 1568 px (the older limit)
# a 2560-px map sheet shrank to 61% and the thin arrows in its 160x90 thumbnails disappeared
MAX_SIDE, MAX_PIXELS = 2576, 3_750_000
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
    """The model did not answer (not installed, not logged in, refused, or answered something else)."""


class SchemaError(BackendError):
    """The answer is not JSON in the schema."""


def image_block(path) -> dict:
    """An image as a request block; one bigger than ``MAX_SIDE`` or ``MAX_PIXELS`` is reduced (with transparency, as
    PNG)."""
    from PIL import Image

    path = Path(path)
    data, media = path.read_bytes(), MEDIA.get(path.suffix.lower(), "image/jpeg")
    try:
        with Image.open(io.BytesIO(data)) as im:
            w, h = im.size
            scale = min(1.0, MAX_SIDE / max(w, h), (MAX_PIXELS / (w * h)) ** 0.5)
            if scale < 1:
                im.thumbnail((max(1, round(w * scale)), max(1, round(h * scale))))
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
            raise SchemaError(f"the answer is not JSON: {clean[:200]}") from None
        return json.loads(clean[a:b + 1])


# ── Claude Code CLI ──────────────────────────────────────────────────────────────────────────────────────────────────

def binary(name: str) -> str | None:
    """The path of a CLI: ``OLHO_<NAME>_BIN`` if set, else the one on PATH."""
    own = os.getenv(f"OLHO_{name.upper()}_BIN", "").strip()
    if own:
        return own if Path(own).exists() else None
    return shutil.which(name)


def claude_binary() -> str | None:
    return binary("claude")


def claude_command(model: str, system_file, schema: dict, effort: str, max_turns: int = 3) -> list[str]:
    """The ``claude -p`` command. The system prompt goes by file: with the speech of a long video it does not fit on a
    Windows command line (32,767 characters)."""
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
           "--system-prompt-file", str(system_file),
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
    message = json.dumps({"type": "user", "message": {"role": "user", "content": content(blocks, prompt)}},
                         ensure_ascii=False)
    workdir = Path(tempfile.gettempdir()) / "olho_claude"
    workdir.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".txt", dir=workdir, delete=False) as f:
        f.write(system)                     # one file per call: chunks run in parallel
    try:
        cmd = claude_command(model, f.name, schema, effort)
        began = time.monotonic()
        done = run(cmd, input=message + "\n", capture_output=True, text=True, encoding="utf-8", errors="replace",
                   timeout=timeout, cwd=str(workdir), env=child_env(cache))
        seconds = round(time.monotonic() - began, 1)
    finally:
        Path(f.name).unlink(missing_ok=True)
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


# ── the schema check and the request as text (every backend that is not Claude) ─────────────────────────────────────

_TYPES = {"object": dict, "array": list, "string": str, "integer": int, "number": (int, float), "boolean": bool}


def check_schema(value, schema: dict, where: str = "answer") -> None:
    """Raises ``BackendError`` saying what is wrong when ``value`` does not follow ``schema`` (the subset olho uses:
    object, array, string, integer, number, boolean, enum, required)."""
    kind = schema.get("type")
    expected = _TYPES.get(kind)
    if expected and (not isinstance(value, expected) or (kind == "integer" and isinstance(value, bool))):
        raise SchemaError(f"{where} should be {kind}, got {type(value).__name__}")
    if "enum" in schema and value not in schema["enum"]:
        raise SchemaError(f"{where} should be one of {schema['enum']}, got {value!r}")
    if kind == "object":
        for key in schema.get("required", []):
            if key not in value:
                raise SchemaError(f"{where} is missing {key!r}")
        for key, sub in schema.get("properties", {}).items():
            if key in value:
                check_schema(value[key], sub, f"{where}.{key}")
    if kind == "array":
        for i, item in enumerate(value):
            check_schema(item, schema.get("items", {}), f"{where}[{i}]")


def _answer_rule(schema: dict) -> str:
    return ("Answer with only one JSON object that follows this JSON schema, with no code fence and no text before "
            f"or after it:\n{json.dumps(schema, ensure_ascii=False)}")


def as_text(system: str, blocks, prompt: str, schema: dict, folder: Path) -> tuple[str, list[Path]]:
    """The request as one text, for backends that take images as files: each image is copied into ``folder`` as
    ``image_NN`` and named in the text where it goes."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    parts, images = [system], []
    for b in blocks:
        if isinstance(b, str):
            parts.append(b)
            continue
        source = Path(b[0] if isinstance(b, tuple) else b)
        target = folder / f"image_{len(images) + 1:02d}{source.suffix.lower() or '.jpg'}"
        shutil.copyfile(source, target)
        images.append(target)
        parts.append(f"[{target.name}]")
    if images:
        parts.insert(1, f"The images are the files {', '.join(p.name for p in images)}, named below where each one "
                        "goes. Look at every one of them before answering.")
    parts += [prompt + "\n", _answer_rule(schema)]
    return "\n\n".join(parts), images


def _retrying(ask: Callable[[str], str], text: str, schema: dict) -> dict:
    """``ask(text)`` returns the model's reply; a reply that is not JSON in the schema goes back once with the
    error."""
    error = ""
    for attempt in range(2):
        reply = ask(text + error)
        try:
            answer = parse_json(reply)
            check_schema(answer, schema)
            return answer
        except (SchemaError, ValueError) as problem:
            if attempt:
                raise BackendError(f"the answer did not follow the schema twice: {problem}") from None
            error = (f"\n\nYOUR PREVIOUS ANSWER did not follow the schema ({problem}). Answer again with the whole "
                     "JSON object, valid and in the schema.")
    raise AssertionError("unreachable")


def _effort(effort: str, top: str = "high") -> str:
    order = ["low", "medium", "high", "xhigh", "max"]
    return effort if order.index(effort) <= order.index(top) else top


def _workdir(prefix: str) -> Path:
    return Path(tempfile.mkdtemp(prefix=prefix))


# ── Codex CLI ────────────────────────────────────────────────────────────────────────────────────────────────────────

def call_codex(system: str, blocks, prompt: str, schema: dict, model: str | None, effort: str, cache: bool, *,
               run=subprocess.run, timeout: int = 900) -> tuple[dict, float | None, float]:
    exe = binary("codex")
    if not exe:
        raise BackendError("the Codex CLI ('codex') is not on PATH: npm install -g @openai/codex, or pick another "
                           "--backend")
    folder = _workdir("olho_codex_")
    text, images = as_text(system, blocks, prompt, schema, folder)
    (folder / "schema.json").write_text(json.dumps(schema), encoding="utf-8")
    began = time.monotonic()

    def ask(request: str) -> str:
        last = folder / "last.txt"
        last.unlink(missing_ok=True)
        cmd = [exe, "exec", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "-s", "read-only",
               "-C", str(folder), "-o", str(last), "--output-schema", str(folder / "schema.json"),
               "-c", f'model_reasoning_effort="{_effort(effort, "high")}"']
        if model:
            cmd += ["-m", model]
        cmd += [f"--image={p}" for p in images] + ["-"]
        done = run(cmd, input=request, capture_output=True, text=True, encoding="utf-8", errors="replace",
                   timeout=timeout, cwd=str(folder))
        if not last.is_file():
            raise BackendError(f"the Codex CLI failed: {(done.stderr or done.stdout or '')[-300:]}")
        return last.read_text(encoding="utf-8")

    answer = _retrying(ask, text, schema)
    return answer, None, round(time.monotonic() - began, 1)


# ── Antigravity CLI (agy) ────────────────────────────────────────────────────────────────────────────────────────────

def _run_until_result(cmd: list[str], *, input: str, cwd: str, timeout: float) -> str:
    """Runs ``agy`` and returns its output as soon as the ``result`` event arrives: the process may stay up after
    answering."""
    import queue
    import threading

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                            encoding="utf-8", errors="replace", cwd=cwd)
    lines: queue.Queue = queue.Queue()

    def read_out():
        for x in proc.stdout:
            lines.put(x)
        lines.put(None)

    threading.Thread(target=read_out, daemon=True).start()
    threading.Thread(target=lambda: proc.stderr.read(), daemon=True).start()
    try:
        proc.stdin.write(input)
        proc.stdin.close()
    except OSError:
        pass
    out, limit = [], time.monotonic() + timeout
    try:
        while True:
            try:
                line = lines.get(timeout=max(0.1, limit - time.monotonic()))
            except queue.Empty:
                raise BackendError(f"the Antigravity CLI gave no answer in {timeout:.0f} s") from None
            if line is None:
                break
            out.append(line)
            try:
                if json.loads(line).get("event") == "result":
                    break
            except ValueError:
                continue
    finally:
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
    return "".join(out)


def call_agy(system: str, blocks, prompt: str, schema: dict, model: str | None, effort: str, cache: bool, *,
             run=_run_until_result, timeout: int = 900) -> tuple[dict, float | None, float]:
    exe = binary("agy")
    if not exe:
        raise BackendError("the Antigravity CLI ('agy') is not on PATH: install Antigravity (https://antigravity.google)"
                           ", or pick another --backend")
    folder = _workdir("olho_agy_")
    text, _ = as_text(system, blocks, prompt, schema, folder)
    text = text.replace("The images are the files", "The images are the files in the current folder:", 1)
    began = time.monotonic()

    def ask(request: str) -> str:
        cmd = [exe, "--input-format", "stream-json", "--output-format", "stream-json",
               "--json-schema", json.dumps(schema, ensure_ascii=False), "--print-timeout", f"{timeout}s",
               "--disable-slash-commands", "--effort", _effort(effort, "max")]
        if model:
            cmd += ["--model", model]
        message = json.dumps({"event": "user", "message": {"content": request}}, ensure_ascii=False)
        out = run(cmd, input=message + "\n", cwd=str(folder), timeout=timeout + 60)
        result = None
        for line in out.splitlines():
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if isinstance(event, dict) and event.get("event") == "result":
                result = event.get("result") or {}
        if result is None:
            raise BackendError(f"the Antigravity CLI gave no result: {out[-300:]}")
        if result.get("status") != "SUCCESS":
            raise BackendError(f"the Antigravity CLI failed ({result.get('status')}): {result.get('error')}")
        structured = result.get("structured_output")
        return json.dumps(structured) if isinstance(structured, dict) else str(result.get("response") or "")

    answer = _retrying(ask, text, schema)
    return answer, None, round(time.monotonic() - began, 1)


# ── any CLI by a command template ────────────────────────────────────────────────────────────────────────────────────

def call_cmd(system: str, blocks, prompt: str, schema: dict, model: str | None, effort: str, cache: bool, *,
             template: str | None = None, run=subprocess.run, timeout: int = 900) -> tuple[dict, float | None, float]:
    import shlex

    template = template or os.getenv("OLHO_CMD", "").strip()
    if not template:
        raise BackendError("no command template: set OLHO_CMD (or --cmd), for example "
                           "'mycli --image {images} --prompt-file {prompt_file}'")
    folder = _workdir("olho_cmd_")
    text, images = as_text(system, blocks, prompt, schema, folder)
    (folder / "schema.json").write_text(json.dumps(schema), encoding="utf-8")
    began = time.monotonic()

    def ask(request: str) -> str:
        prompt_file = folder / "prompt.md"
        prompt_file.write_text(request, encoding="utf-8")
        values = {"prompt_file": str(prompt_file), "schema_file": str(folder / "schema.json"), "dir": str(folder),
                  "model": model or ""}
        cmd: list[str] = []
        for token in shlex.split(template, posix=os.name != "nt"):
            token = token.strip('"') if os.name == "nt" else token
            if token == "{images}":
                cmd += [str(p) for p in images]
            else:
                cmd.append(token.format(**values))
        stdin = None if "{prompt_file}" in template else request
        done = run(cmd, input=stdin, capture_output=True, text=True, encoding="utf-8", errors="replace",
                   timeout=timeout, cwd=str(folder))
        if done.returncode and not (done.stdout or "").strip():
            raise BackendError(f"the command failed ({done.returncode}): {(done.stderr or '')[-300:]}")
        return done.stdout or ""

    answer = _retrying(ask, text, schema)
    return answer, None, round(time.monotonic() - began, 1)


# ── any OpenAI-compatible server ─────────────────────────────────────────────────────────────────────────────────────

def _post(url: str, body: dict, key: str | None, timeout: int) -> dict:
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    request = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers, method="POST")
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read())


def _openai_parts(blocks, prompt: str) -> list[dict]:
    parts = []
    for block in content(blocks, prompt):
        if block["type"] == "text":
            parts.append({"type": "text", "text": block["text"]})
        else:
            source = block["source"]
            parts.append({"type": "image_url",
                          "image_url": {"url": f"data:{source['media_type']};base64,{source['data']}"}})
    return parts


def call_openai(system: str, blocks, prompt: str, schema: dict, model: str | None, effort: str, cache: bool, *,
                timeout: int = 900) -> tuple[dict, float | None, float]:
    model = model or os.getenv("OLHO_MODEL", "").strip()
    if not model:
        raise BackendError("the openai backend needs a model: --model (or OLHO_MODEL), e.g. gpt-5 or qwen2.5vl")
    base = (os.getenv("OLHO_BASE_URL", "").strip() or "https://api.openai.com/v1").rstrip("/")
    key = os.getenv("OLHO_API_KEY", "").strip() or os.getenv("OPENAI_API_KEY", "").strip() or None
    url = f"{base}/chat/completions"
    parts = _openai_parts(blocks, prompt)
    began = time.monotonic()
    structured = {"type": "json_schema", "json_schema": {"name": "olho_answer", "schema": schema, "strict": True}}

    def send(body: dict) -> str:
        try:
            reply = _post(url, body, key, timeout)
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", "replace")[:300]
            if error.code in (401, 403):
                raise BackendError(f"{base} rejected the credentials ({error.code}): set OLHO_API_KEY "
                                   "(or OPENAI_API_KEY)") from None
            if error.code == 404:
                raise BackendError(f"{base} does not know the model {model} or the endpoint: {detail}") from None
            if error.code == 429:
                raise BackendError(f"{base} is over its rate limit: try again later or use fewer --workers") from None
            raise _HTTPStatus(error.code, detail) from None
        except urllib.error.URLError as error:
            raise BackendError(f"could not reach {base}: {error.reason} (check OLHO_BASE_URL)") from None
        return str(((reply.get("choices") or [{}])[0].get("message") or {}).get("content") or "")

    def ask_structured(extra: str) -> str:
        user = parts[:-1] + [{"type": "text", "text": parts[-1]["text"] + extra}]
        return send({"model": model, "messages": [{"role": "system", "content": system},
                                                  {"role": "user", "content": user}],
                     "response_format": structured})

    def ask_plain(extra: str) -> str:
        user = parts[:-1] + [{"type": "text", "text": parts[-1]["text"] + "\n\n" + _answer_rule(schema) + extra}]
        return send({"model": model, "messages": [{"role": "system", "content": system},
                                                  {"role": "user", "content": user}]})

    try:
        answer = _retrying(ask_structured, "", schema)
    except _HTTPStatus as error:
        if error.code not in (400, 422):
            raise BackendError(f"{base} answered {error.code}: {error.detail}") from None
        try:                                    # the server does not take response_format: the schema in the prompt
            answer = _retrying(ask_plain, "", schema)
        except _HTTPStatus as again:
            raise BackendError(f"{base} answered {again.code}: {again.detail}") from None
    return answer, None, round(time.monotonic() - began, 1)


class _HTTPStatus(Exception):
    def __init__(self, code: int, detail: str):
        super().__init__(f"{code}: {detail}")
        self.code, self.detail = code, detail


# ── choosing ─────────────────────────────────────────────────────────────────────────────────────────────────────────

def _has_anthropic_sdk() -> bool:
    import importlib.util

    return importlib.util.find_spec("anthropic") is not None


def default_model(call, strong: bool) -> str | None:
    """Sonnet 5.5 (Opus 5.5 when ``strong``) for the Claude backends; the others use their own default."""
    target = getattr(call, "func", call)
    if target in (call_cli, call_api):
        return OPUS if strong else SONNET
    return None


NAMES = {"cli": "cli", "claude": "cli", "api": "api", "anthropic": "api", "openai": "openai", "codex": "codex",
         "agy": "agy", "antigravity": "agy", "cmd": "cmd"}


def pick(name: str = "auto", template: str | None = None) -> Caller:
    """A backend by name (``cli``/``claude``, ``api``/``anthropic``, ``openai``, ``codex``, ``agy``, ``cmd``), or
    ``auto``: ``OLHO_BACKEND``; the Claude Code CLI; ``ANTHROPIC_API_KEY``; ``OLHO_BASE_URL`` or ``OPENAI_API_KEY``; the
    Codex CLI; the Antigravity CLI; ``OLHO_CMD``; the Anthropic SDK (an ``ant auth login`` profile)."""
    name = (name or "auto").strip().lower()
    if name == "auto":
        name = os.getenv("OLHO_BACKEND", "").strip().lower() or _detect()
    if name not in NAMES:
        raise ValueError(f"unknown backend {name!r}: use auto, {', '.join(sorted(set(NAMES)))}")
    found = {"cli": call_cli, "api": call_api, "openai": call_openai, "codex": call_codex, "agy": call_agy}
    if NAMES[name] == "cmd":
        return partial(call_cmd, template=template or os.getenv("OLHO_CMD", "").strip() or None)
    return found[NAMES[name]]


def _detect() -> str:
    if binary("claude"):
        return "cli"
    if os.getenv("ANTHROPIC_API_KEY", "").strip():
        return "api"
    if os.getenv("OLHO_BASE_URL", "").strip() or os.getenv("OPENAI_API_KEY", "").strip():
        return "openai"
    if binary("codex"):
        return "codex"
    if binary("agy"):
        return "agy"
    if os.getenv("OLHO_CMD", "").strip():
        return "cmd"
    if _has_anthropic_sdk():
        return "api"
    raise BackendError("no backend found to run the model: install an agent CLI (claude, codex, agy), set "
                       "OLHO_BASE_URL/OPENAI_API_KEY or ANTHROPIC_API_KEY, or give a command with OLHO_CMD. Or let "
                       "your own agent look: olho map / olho window / olho frame need no model.")
