"""Backends that are not Claude: any OpenAI-compatible server, the Codex CLI, the Antigravity CLI (agy) and any other
CLI by a command template. No model is reached: the CLIs are fakes and the OpenAI-compatible server is a local fake
that speaks HTTP."""
import json
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest
from PIL import Image

from olho import backends

SCHEMA = {"type": "object", "properties": {"x": {"type": "string"}, "n": {"type": "integer"},
                                           "v": {"type": "string", "enum": ["yes", "no"]}},
          "required": ["x", "n", "v"], "additionalProperties": False}
GOOD = {"x": "ok", "n": 3, "v": "yes"}


def _jpg(tmp_path, name="a.jpg"):
    path = tmp_path / name
    Image.new("RGB", (64, 36), (10, 200, 10)).save(path)
    return path


# ── the schema check ────────────────────────────────────────────────────────────────────────────────────────────────

def test_the_schema_check_finds_what_is_wrong():
    backends.check_schema(GOOD, SCHEMA)
    for bad, words in [({"x": "ok", "n": 3}, "v"), ({**GOOD, "n": "3"}, "n"), ({**GOOD, "v": "maybe"}, "v"),
                       ([GOOD], "object")]:
        with pytest.raises(backends.BackendError, match=words):
            backends.check_schema(bad, SCHEMA)
    nested = {"type": "object", "properties": {"items": {"type": "array", "items": SCHEMA}}, "required": ["items"]}
    with pytest.raises(backends.BackendError, match=r"items\[1\]"):
        backends.check_schema({"items": [GOOD, {"x": 1}]}, nested)


def test_a_request_in_text_says_where_each_image_is_and_carries_the_schema(tmp_path):
    a, b = _jpg(tmp_path, "s1.jpg"), _jpg(tmp_path, "s2.jpg")
    text, images = backends.as_text("SYS", ["Map sheet 1 of 2:", (a, (64, 36)), "Map sheet 2 of 2:", b], "P", SCHEMA,
                                    tmp_path / "req")
    assert [p.name for p in images] == ["image_01.jpg", "image_02.jpg"] and all(p.is_file() for p in images)
    assert text.index("SYS") < text.index("Map sheet 1 of 2:") < text.index("[image_01.jpg]") < text.index("P\n")
    assert json.dumps(SCHEMA) in text and "only one JSON object" in text


# ── codex ───────────────────────────────────────────────────────────────────────────────────────────────────────────

def _codex_run(answers, seen):
    def run(cmd, **k):
        seen.append({"cmd": cmd, **k})
        out = Path(cmd[cmd.index("-o") + 1])
        out.write_text(answers[min(len(seen), len(answers)) - 1], encoding="utf-8")
        return subprocess.CompletedProcess(cmd, 0, "", "")

    return run


def test_codex_gets_the_images_inline_isolated_and_read_only(tmp_path, monkeypatch):
    monkeypatch.setattr(backends, "binary", lambda name: name)
    seen = []
    answer, cost, _ = backends.call_codex("SYS", ["Sheet 1 of 1:", (_jpg(tmp_path), (64, 36))], "P", SCHEMA,
                                          "gpt-x", "low", False, run=_codex_run([json.dumps(GOOD)], seen))
    cmd = seen[0]["cmd"]
    assert answer == GOOD and cost is None
    assert cmd[:2] == ["codex", "exec"] and "--ephemeral" in cmd and "--ignore-user-config" in cmd
    assert cmd[cmd.index("-s") + 1] == "read-only" and cmd[cmd.index("-m") + 1] == "gpt-x"
    assert [c for c in cmd if c.startswith("--image=")] and cmd[-1] == "-"
    assert json.loads(Path(cmd[cmd.index("--output-schema") + 1]).read_text(encoding="utf-8")) == SCHEMA
    assert 'model_reasoning_effort="low"' in cmd and "SYS" in seen[0]["input"] and "P" in seen[0]["input"]


def test_codex_without_a_model_uses_its_own_default(tmp_path, monkeypatch):
    monkeypatch.setattr(backends, "binary", lambda name: name)
    seen = []
    backends.call_codex("S", [], "P", SCHEMA, None, "low", False, run=_codex_run([json.dumps(GOOD)], seen))
    assert "-m" not in seen[0]["cmd"]


def test_an_answer_out_of_the_schema_goes_back_once_with_the_error(tmp_path, monkeypatch):
    monkeypatch.setattr(backends, "binary", lambda name: name)
    seen = []
    answer, _, _ = backends.call_codex("S", [], "P", SCHEMA, None, "low", False,
                                       run=_codex_run([json.dumps({"x": "ok"}), json.dumps(GOOD)], seen))
    assert answer == GOOD and len(seen) == 2 and "did not follow the schema" in seen[1]["input"]
    seen.clear()
    with pytest.raises(backends.BackendError, match="schema"):
        backends.call_codex("S", [], "P", SCHEMA, None, "low", False, run=_codex_run(["not json"], seen))


# ── agy ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

def test_agy_runs_in_a_folder_with_the_images_and_reads_the_result_event(tmp_path, monkeypatch):
    monkeypatch.setattr(backends, "binary", lambda name: name)
    seen = {}

    def run(cmd, *, input, cwd, timeout):
        seen.update(cmd=cmd, input=input, files=sorted(p.name for p in Path(cwd).iterdir()))
        return "\n".join([json.dumps({"event": "progress"}),
                          json.dumps({"event": "result", "result": {"status": "SUCCESS", "response": "",
                                                                    "structured_output": GOOD}})])

    answer, cost, _ = backends.call_agy("SYS", ["Sheet 1 of 1:", (_jpg(tmp_path), (64, 36))], "P", SCHEMA,
                                        "gemini-x-low", "high", False, run=run)
    cmd = seen["cmd"]
    assert answer == GOOD and cost is None and seen["files"] == ["image_01.jpg"]
    assert cmd[cmd.index("--input-format") + 1] == "stream-json" and cmd[cmd.index("--model") + 1] == "gemini-x-low"
    assert json.loads(cmd[cmd.index("--json-schema") + 1]) == SCHEMA and cmd[cmd.index("--effort") + 1] == "high"
    message = json.loads(seen["input"])
    assert message["event"] == "user" and "image_01.jpg" in message["message"]["content"]


def test_agy_failure_is_an_error_with_its_reason(tmp_path, monkeypatch):
    monkeypatch.setattr(backends, "binary", lambda name: name)
    run = lambda cmd, **k: json.dumps({"event": "result", "result": {"status": "ERROR", "error": "quota"}})  # noqa
    with pytest.raises(backends.BackendError, match="quota"):
        backends.call_agy("S", [], "P", SCHEMA, None, "low", False, run=run)


# ── any CLI by template ─────────────────────────────────────────────────────────────────────────────────────────────

def test_a_command_template_gets_the_images_the_prompt_and_the_model(tmp_path):
    seen = {}

    def run(cmd, **k):
        seen.update(cmd=cmd, **k)
        return subprocess.CompletedProcess(cmd, 0, "log line\n" + json.dumps(GOOD) + "\n", "")

    template = "mycli --model {model} --prompt-file {prompt_file} {images}"
    answer, cost, _ = backends.call_cmd("SYS", [(_jpg(tmp_path), (64, 36)), _jpg(tmp_path, "b.jpg")], "P", SCHEMA,
                                        "m1", "low", False, template=template, run=run)
    cmd = seen["cmd"]
    assert answer == GOOD and cost is None and cmd[:3] == ["mycli", "--model", "m1"]
    assert Path(cmd[4]).read_text(encoding="utf-8").startswith("SYS") and [Path(c).name for c in cmd[5:]] == [
        "image_01.jpg", "image_02.jpg"]
    assert seen.get("input") in (None, "")


def test_a_template_without_a_prompt_file_gets_the_prompt_on_stdin(tmp_path):
    seen = {}

    def run(cmd, **k):
        seen.update(cmd=cmd, **k)
        return subprocess.CompletedProcess(cmd, 0, json.dumps(GOOD), "")

    backends.call_cmd("SYS", [], "P", SCHEMA, None, "low", False, template="mycli --json", run=run)
    assert seen["cmd"] == ["mycli", "--json"] and "SYS" in seen["input"]


def test_no_template_says_how_to_set_one(monkeypatch):
    monkeypatch.delenv("OLHO_CMD", raising=False)
    with pytest.raises(backends.BackendError, match="OLHO_CMD"):
        backends.call_cmd("S", [], "P", SCHEMA, None, "low", False)


# ── any OpenAI-compatible server ────────────────────────────────────────────────────────────────────────────────────

class _Server:
    """A local fake of ``POST /chat/completions``: it records each request and answers with ``replies`` in order
    (a status code, or a JSON text for the model's message)."""

    def __init__(self, replies):
        self.replies, self.requests = list(replies), []
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                outer.requests.append({"path": self.path, "auth": self.headers.get("Authorization"), "body": body})
                reply = outer.replies.pop(0)
                if isinstance(reply, int):
                    self.send_response(reply)
                    self.end_headers()
                    self.wfile.write(b'{"error": {"message": "nope"}}')
                    return
                data = json.dumps({"choices": [{"message": {"role": "assistant", "content": reply}}],
                                   "usage": {"prompt_tokens": 10, "completion_tokens": 5}}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *a):
                pass

        self.http = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.http.server_port}/v1"

    def close(self):
        self.http.shutdown()


@pytest.fixture
def server():
    made = []

    def make(*replies):
        s = _Server(replies)
        made.append(s)
        return s

    yield make
    for s in made:
        s.close()


def test_openai_sends_the_images_inline_and_asks_for_the_schema(tmp_path, server, monkeypatch):
    s = server(json.dumps(GOOD))
    monkeypatch.setenv("OLHO_BASE_URL", s.url)
    monkeypatch.setenv("OLHO_API_KEY", "test-key")
    answer, cost, _ = backends.call_openai("SYS", ["Sheet 1 of 1:", (_jpg(tmp_path), (64, 36))], "P", SCHEMA,
                                           "some-model", "low", False)
    req = s.requests[0]
    assert answer == GOOD and cost is None and req["path"] == "/v1/chat/completions"
    assert req["auth"] == "Bearer test-key" and req["body"]["model"] == "some-model"
    assert req["body"]["messages"][0] == {"role": "system", "content": "SYS"}
    parts = req["body"]["messages"][1]["content"]
    assert [p["type"] for p in parts] == ["text", "image_url", "text"]
    assert parts[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")
    assert req["body"]["response_format"]["json_schema"]["schema"] == SCHEMA


def test_openai_server_without_structured_output_gets_the_schema_in_the_prompt(server, monkeypatch):
    s = server(400, "```json\n" + json.dumps(GOOD) + "\n```")
    monkeypatch.setenv("OLHO_BASE_URL", s.url)
    monkeypatch.delenv("OLHO_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert backends.call_openai("S", [], "P", SCHEMA, "m", "low", False)[0] == GOOD
    second = s.requests[1]
    assert "response_format" not in second["body"] and second["auth"] is None
    assert json.dumps(SCHEMA) in second["body"]["messages"][1]["content"][-1]["text"]


def test_openai_needs_a_model_and_says_so(monkeypatch):
    monkeypatch.delenv("OLHO_MODEL", raising=False)
    with pytest.raises(backends.BackendError, match="--model"):
        backends.call_openai("S", [], "P", SCHEMA, None, "low", False)


def test_openai_errors_say_what_to_do(server, monkeypatch):
    s = server(401)
    monkeypatch.setenv("OLHO_BASE_URL", s.url)
    with pytest.raises(backends.BackendError, match="OLHO_API_KEY"):
        backends.call_openai("S", [], "P", SCHEMA, "m", "low", False)
    monkeypatch.setenv("OLHO_BASE_URL", "http://127.0.0.1:9/v1")
    with pytest.raises(backends.BackendError, match="reach"):
        backends.call_openai("S", [], "P", SCHEMA, "m", "low", False)


# ── choosing ────────────────────────────────────────────────────────────────────────────────────────────────────────

@pytest.fixture
def nothing(monkeypatch):
    for name in ("OLHO_BACKEND", "ANTHROPIC_API_KEY", "OLHO_BASE_URL", "OPENAI_API_KEY", "OLHO_CMD"):
        monkeypatch.delenv(name, raising=False)
    installed = set()
    monkeypatch.setattr(backends, "binary", lambda name: name if name in installed else None)
    monkeypatch.setattr(backends, "_has_anthropic_sdk", lambda: False)
    return installed


def test_auto_picks_what_is_installed_in_order(nothing, monkeypatch):
    with pytest.raises(backends.BackendError, match="no backend"):
        backends.pick("auto")
    nothing.add("agy")
    assert backends.pick("auto") is backends.call_agy
    nothing.add("codex")
    assert backends.pick("auto") is backends.call_codex
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    assert backends.pick("auto") is backends.call_openai
    monkeypatch.setenv("ANTHROPIC_API_KEY", "k")
    assert backends.pick("auto") is backends.call_api
    nothing.add("claude")
    assert backends.pick("auto") is backends.call_cli
    monkeypatch.setenv("OLHO_BACKEND", "codex")
    assert backends.pick("auto") is backends.call_codex


def test_the_template_and_the_sdk_come_last(nothing, monkeypatch):
    monkeypatch.setenv("OLHO_CMD", "mycli {images}")
    assert backends.pick("auto").func is backends.call_cmd
    monkeypatch.delenv("OLHO_CMD")
    monkeypatch.setattr(backends, "_has_anthropic_sdk", lambda: True)
    assert backends.pick("auto") is backends.call_api


def test_names_and_a_template_given_by_hand(nothing):
    assert backends.pick("claude") is backends.call_cli and backends.pick("anthropic") is backends.call_api
    assert backends.pick("openai") is backends.call_openai and backends.pick("agy") is backends.call_agy
    caller = backends.pick("cmd", template="x {images}")
    assert caller.keywords["template"] == "x {images}"
    with pytest.raises(ValueError):
        backends.pick("gemini-cli")


def test_default_models_only_for_claude():
    assert backends.default_model(backends.call_cli, strong=False) == backends.SONNET
    assert backends.default_model(backends.call_api, strong=True) == backends.OPUS
    assert backends.default_model(backends.call_codex, strong=True) is None
    assert backends.default_model(lambda *a: None, strong=True) is None
