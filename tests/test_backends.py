"""The two ways to call Claude: the Claude Code CLI (``claude -p``) and the Anthropic API. Nothing here reaches a
model: the CLI and the API client are fakes, and the tests look at what would be sent."""
import base64
import io
import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest
from PIL import Image

from olho import backends

SCHEMA = {"type": "object", "properties": {"x": {"type": "string"}}, "required": ["x"], "additionalProperties": False}


def _jpg(tmp_path, size=(320, 180), name="a.jpg"):
    path = tmp_path / name
    Image.new("RGB", size, (200, 10, 10)).save(path)
    return path


def _sent(block):
    return Image.open(io.BytesIO(base64.b64decode(block["source"]["data"])))


def test_a_big_image_is_reduced_to_the_side_the_model_uses(tmp_path):
    block = backends.image_block(_jpg(tmp_path, (3000, 1000)))
    assert block["type"] == "image" and block["source"]["media_type"] == "image/jpeg"
    with _sent(block) as im:
        assert max(im.size) == backends.MAX_SIDE == 2576
    small = backends.image_block(_jpg(tmp_path, (320, 180), "b.jpg"))
    assert base64.b64decode(small["source"]["data"]) == (tmp_path / "b.jpg").read_bytes()


def test_a_whole_map_sheet_goes_at_full_size(tmp_path):
    # reduced to 1568 px (the limit of older models), the 160x90 thumbnails lost the thin arrows: 6 of 12 marks
    # found in the first 2.5 min of a test video, with any model and any wording
    sheet = _jpg(tmp_path, (2560, 1352), "map.jpg")
    assert base64.b64decode(backends.image_block(sheet)["source"]["data"]) == sheet.read_bytes()


def test_an_image_over_the_pixel_limit_is_reduced_to_it(tmp_path):
    with _sent(backends.image_block(_jpg(tmp_path, (2500, 2500)))) as im:
        assert im.size[0] * im.size[1] <= backends.MAX_PIXELS and max(im.size) > 1900


def test_text_and_sheets_go_in_order_and_the_prompt_last(tmp_path):
    sheet = _jpg(tmp_path)
    blocks = backends.content(["Sheet 1 of 1:", (sheet, (320, 180)), sheet], "P")
    assert [b["type"] for b in blocks] == ["text", "image", "image", "text"]
    assert blocks[0]["text"] == "Sheet 1 of 1:" and blocks[-1]["text"] == "P"


def test_the_cli_call_is_isolated_and_has_no_tools(monkeypatch):
    monkeypatch.setattr(backends, "claude_binary", lambda: "claude")
    cmd = backends.claude_command("claude-sonnet-5-5", "sys.txt", SCHEMA, "low")
    joined = " ".join(cmd)
    assert cmd[:2] == ["claude", "-p"] and cmd[cmd.index("--tools") + 1] == ""
    assert cmd[cmd.index("--setting-sources") + 1] == "" and "--no-session-persistence" in cmd
    assert "--strict-mcp-config" in cmd and cmd[cmd.index("--system-prompt-file") + 1] == "sys.txt"
    assert "--system-prompt" not in cmd
    assert cmd[cmd.index("--input-format") + 1] == "stream-json" and "--verbose" in cmd
    assert json.loads(cmd[cmd.index("--json-schema") + 1]) == SCHEMA and "--effort low" in joined
    assert cmd[cmd.index("--model") + 1] == "claude-sonnet-5-5"


def test_the_cli_child_carries_nothing_of_the_session(monkeypatch):
    monkeypatch.setenv("CLAUDECODE", "1")
    monkeypatch.setenv("CLAUDE_CODE_PLUGIN_DIRS", "x")
    env = backends.child_env(cache=False)
    assert "CLAUDECODE" not in env and "CLAUDE_CODE_PLUGIN_DIRS" not in env
    assert env["CLAUDE_CODE_DISABLE_CLAUDE_MDS"] == "1" and env["DISABLE_PROMPT_CACHING"] == "1"
    assert "DISABLE_PROMPT_CACHING" not in backends.child_env(cache=True)


def _stream(*lines):
    return "\n".join(json.dumps(x) for x in lines)


def test_the_cli_call_sends_one_stream_json_message_and_reads_the_result(tmp_path, monkeypatch):
    monkeypatch.setattr(backends, "claude_binary", lambda: "claude")
    sent = {}

    def run(cmd, **k):
        sent.update(cmd=cmd, **k)
        return subprocess.CompletedProcess(cmd, 0, _stream(
            {"type": "system", "subtype": "init"},
            {"type": "result", "subtype": "success", "is_error": False, "structured_output": {"x": "ok"},
             "total_cost_usd": 0.0123}), "")

    answer, cost, seconds = backends.call_cli("SYS", ["Sheet 1 of 1:", (_jpg(tmp_path), (320, 180))], "P", SCHEMA,
                                              "claude-sonnet-5-5", "low", False, run=run)
    assert answer == {"x": "ok"} and cost == pytest.approx(.0123) and seconds >= 0
    message = json.loads(sent["input"].strip())
    assert message["type"] == "user" and [b["type"] for b in message["message"]["content"]] == ["text", "image", "text"]
    assert sent["env"]["DISABLE_PROMPT_CACHING"] == "1" and sent["timeout"] > 0


def test_a_long_system_prompt_goes_by_file_not_on_the_command_line(tmp_path, monkeypatch):
    # the speech of a 25-min video passed the 32,767-character limit of a Windows command line (WinError 206)
    monkeypatch.setattr(backends, "claude_binary", lambda: "claude")
    system, seen = "SPEECH " * 8000, {}

    def run(cmd, **k):
        path = cmd[cmd.index("--system-prompt-file") + 1]
        seen.update(length=len(subprocess.list2cmdline(cmd)), text=Path(path).read_text(encoding="utf-8"), path=path)
        return subprocess.CompletedProcess(cmd, 0, _stream(
            {"type": "result", "subtype": "success", "is_error": False, "structured_output": {"x": "ok"}}), "")

    backends.call_cli(system, [], "P", SCHEMA, "m", "low", False, run=run)
    assert seen["text"] == system and seen["length"] < 8000
    assert not Path(seen["path"]).exists()              # the file is removed after the call


def test_the_cli_answer_in_text_is_still_read(tmp_path, monkeypatch):
    monkeypatch.setattr(backends, "claude_binary", lambda: "claude")
    out = _stream({"type": "result", "subtype": "success", "result": "```json\n{\"x\": \"text\"}\n```"})
    run = lambda cmd, **k: subprocess.CompletedProcess(cmd, 0, out, "")  # noqa: E731
    assert backends.call_cli("S", [], "P", SCHEMA, "m", "low", False, run=run)[0] == {"x": "text"}


def test_a_cli_error_is_raised_with_its_reason(monkeypatch):
    monkeypatch.setattr(backends, "claude_binary", lambda: "claude")
    out = _stream({"type": "result", "subtype": "error_max_turns", "is_error": True, "result": "too many"})
    run = lambda cmd, **k: subprocess.CompletedProcess(cmd, 1, out, "")  # noqa: E731
    with pytest.raises(backends.BackendError, match="error_max_turns"):
        backends.call_cli("S", [], "P", SCHEMA, "m", "low", False, run=run)


def test_without_the_cli_installed_the_error_says_how_to_fix_it(monkeypatch):
    monkeypatch.setattr(backends, "claude_binary", lambda: None)
    with pytest.raises(backends.BackendError, match="claude"):
        backends.claude_command("m", "S", SCHEMA, "low")


class _FakeStream:
    def __init__(self, message):
        self.message = message

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get_final_message(self):
        return self.message


def _client(message, sent):
    def stream(**k):
        sent.update(k)
        return _FakeStream(message)

    return SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(stream=stream)))


def _message(text='{"x": "api"}', stop="end_turn", model="claude-sonnet-5-5"):
    return SimpleNamespace(
        content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=text)],
        stop_reason=stop, stop_details=None, model=model,
        usage=SimpleNamespace(input_tokens=1000, output_tokens=200, cache_creation_input_tokens=0,
                              cache_read_input_tokens=500))


def test_the_api_call_sends_the_schema_the_effort_and_caches_the_system(tmp_path):
    sent = {}
    answer, cost, _ = backends.call_api("SYS", [(_jpg(tmp_path), (320, 180))], "P", SCHEMA, "claude-sonnet-5-5",
                                        "low", True, client=_client(_message(), sent))
    assert answer == {"x": "api"}
    assert sent["output_config"] == {"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}}
    assert sent["system"] == [{"type": "text", "text": "SYS", "cache_control": {"type": "ephemeral"}}]
    assert [b["type"] for b in sent["messages"][0]["content"]] == ["image", "text"]
    assert sent["fallbacks"] == "default" and sent["betas"] == [backends.FALLBACK_BETA]
    assert "thinking" not in sent and "temperature" not in sent
    # 1000 in at $2, 200 out at $10, 500 cache reads at $0.10 per million tokens
    assert cost == pytest.approx((1000 * 2 + 200 * 10 + 500 * .1) / 1e6)


def test_the_api_call_without_cache_sends_a_plain_system(tmp_path):
    sent = {}
    backends.call_api("SYS", [], "P", SCHEMA, "claude-opus-5-5", "low", False, client=_client(_message(), sent))
    assert sent["system"] == "SYS"


def test_an_api_refusal_is_an_error():
    with pytest.raises(backends.BackendError, match="refus"):
        backends.call_api("S", [], "P", SCHEMA, "claude-sonnet-5-5", "low", False,
                          client=_client(_message(stop="refusal"), {}))


def _raising(error):
    def stream(**k):
        raise error

    return SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(stream=stream)))


def test_api_errors_say_what_to_do():
    anthropic = pytest.importorskip("anthropic")
    httpx = pytest.importorskip("httpx2")
    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")

    def status(cls, code):
        return cls("boom", response=httpx.Response(code, request=request), body=None)

    cases = [(status(anthropic.AuthenticationError, 401), "ant auth login"),
             (status(anthropic.NotFoundError, 404), "claude-sonnet-5-5"),
             (status(anthropic.RateLimitError, 429), "rate limit"),
             (status(anthropic.InternalServerError, 500), "500"),
             (anthropic.APIConnectionError(request=request), "reach")]
    for error, words in cases:
        with pytest.raises(backends.BackendError, match=words):
            backends.call_api("S", [], "P", SCHEMA, "claude-sonnet-5-5", "low", False, client=_raising(error))


def test_other_errors_are_not_hidden():
    with pytest.raises(KeyError):
        backends.call_api("S", [], "P", SCHEMA, "claude-sonnet-5-5", "low", False, client=_raising(KeyError("x")))
