"""The ``olho`` command: each subcommand calls what it should, with the measured default model, and stops before
spending when something is missing."""
import json
import subprocess
import sys

import pytest

from olho import OPUS, SONNET, cli, index, sheets, watch


@pytest.fixture
def video(tmp_path):
    v = tmp_path / "final.mp4"
    v.write_bytes(b"x")
    return v


def test_no_video_or_no_text_stops_before_spending(video, tmp_path):
    with pytest.raises(SystemExit):
        cli.main(["ask", str(tmp_path / "missing.mp4"), "q"])
    with pytest.raises(SystemExit):
        cli.main(["find", str(video)])


def _chunked(feito):
    def fake(v, *a, **k):
        feito.update(args=a, kwargs=k)
        return {"lines": [], "seconds": 1.0, "cost": 0.1, "chunks": 2, "chunks_requested": 2, "file": "x.txt"}

    return fake


@pytest.fixture
def claude(monkeypatch):
    monkeypatch.setattr(cli.backends, "pick", lambda name, template=None: cli.backends.call_cli)


@pytest.mark.parametrize("command,model", [("find", OPUS), ("diary", SONNET)])
def test_find_and_diary_go_by_chunks_with_the_measured_model(video, monkeypatch, capsys, command, model, claude):
    done = {}
    monkeypatch.setattr(watch, command, _chunked(done))
    assert cli.main([command, str(video), "the puppet"] if command == "find" else [command, str(video)]) == 0
    assert done["kwargs"]["model"] == model and "x.txt" in capsys.readouterr().out


def test_other_backends_use_their_own_default_model(video, monkeypatch):
    done = {}
    monkeypatch.setattr(watch, "find", _chunked(done))
    monkeypatch.setattr(cli.backends, "pick", lambda name, template=None: cli.backends.call_codex)
    cli.main(["find", str(video), "x", "--backend", "codex"])
    assert done["kwargs"]["model"] is None and done["kwargs"]["call"] is cli.backends.call_codex


def test_a_command_template_goes_to_the_cmd_backend(video, monkeypatch):
    done, asked = {}, {}
    monkeypatch.setattr(watch, "diary", _chunked(done))
    monkeypatch.setattr(cli.backends, "pick", lambda name, template=None: asked.update(name=name, template=template)
                        or "caller")
    cli.main(["diary", str(video), "--cmd", "mycli {images}"])
    assert asked == {"name": "cmd", "template": "mycli {images}"}


def test_an_unknown_cost_is_said_so(video, monkeypatch, capsys):
    monkeypatch.setattr(watch, "diary", lambda v, **k: {"lines": [], "seconds": 1.0, "cost": None, "chunks": 1,
                                                         "chunks_requested": 1, "file": "x.txt"})
    monkeypatch.setattr(cli.backends, "pick", lambda name, template=None: cli.backends.call_agy)
    assert cli.main(["diary", str(video)]) == 0
    assert "cost unknown" in capsys.readouterr().out


def test_find_only_a_range_with_minutes(video, monkeypatch, claude):
    done = {}
    monkeypatch.setattr(watch, "find", _chunked(done))
    assert cli.main(["find", str(video), "moves", "--start", "2:30", "--end", "290", "--chunk", "60"]) == 0
    assert done["kwargs"]["start"] == 150.0 and done["kwargs"]["end"] == 290.0 and done["kwargs"]["size"] == 60.0


def test_model_backend_effort_and_cache_go_through(video, monkeypatch, tmp_path):
    done = {}
    monkeypatch.setattr(watch, "diary", _chunked(done))
    monkeypatch.setattr(cli.backends, "pick", lambda name, template=None: f"caller:{name}")
    cli.main(["diary", str(video), "--model", "claude-opus-5-5", "--effort", "high", "--backend", "api",
              "--cache-dir", str(tmp_path / "c"), "--workers", "4", "--lang", "Spanish"])
    k = done["kwargs"]
    assert k["model"] == "claude-opus-5-5" and k["effort"] == "high" and k["call"] == "caller:api"
    assert k["cache"] == tmp_path / "c" and k["workers"] == 4 and k["lang"] == "Spanish"


@pytest.mark.parametrize("extra,presence", [([], False), (["--presence"], True)])
def test_check_for_defects_or_presence(video, monkeypatch, capsys, extra, presence, claude):
    done = {}

    def check(v, name, **k):
        done.update(k)
        return {"count": {"yes": 1}, "seconds": 2.0, "cost": .05, "file": "c.txt"}

    monkeypatch.setattr(watch, "check", check)
    assert cli.main(["check", str(video), "moves", *extra]) == 0
    assert done["presence"] is presence and "c.txt" in capsys.readouterr().out


def test_ask_shows_the_answer_with_the_times(video, monkeypatch, capsys, claude):
    monkeypatch.setattr(watch, "ask", lambda v, q, **k: {
        "answers": [{"question": q, "answer": "in the middle", "times": ["1:40.0"], "confidence": "high"}],
        "rounds": [1, 2], "seconds": 9.0, "cost": .2, "folder": "p"})
    assert cli.main(["ask", str(video), "where?"]) == 0
    out = capsys.readouterr().out
    assert "in the middle  [1:40.0] confidence high" in out and "2 round(s)" in out


def test_json_output_for_agents(video, monkeypatch, capsys, claude):
    monkeypatch.setattr(watch, "ask", lambda v, q, **k: {"answers": [], "rounds": [], "seconds": 1.0, "cost": 0.0,
                                                          "folder": "p"})
    assert cli.main(["ask", str(video), "q", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["folder"] == "p"


def test_a_backend_error_is_one_clear_line_and_exit_1(video, monkeypatch, capsys, claude):
    def ask(v, q, **k):
        raise cli.backends.BackendError("the API rejected the credentials")

    monkeypatch.setattr(watch, "ask", ask)
    assert cli.main(["ask", str(video), "q"]) == 1
    assert capsys.readouterr().err.strip() == "olho: the API rejected the credentials"


def test_no_chunk_answered_is_exit_1(video, monkeypatch, capsys, claude):
    monkeypatch.setattr(watch, "diary", lambda v, **k: {"lines": [], "seconds": 1.0, "cost": 0.0, "chunks": 0,
                                                         "chunks_requested": 3, "file": "x.txt"})
    assert cli.main(["diary", str(video)]) == 1
    assert "0 of 3 chunk(s)" in capsys.readouterr().out


def test_map_uses_no_ai(video, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(index, "open_index", lambda v, cache=None: {"folder": tmp_path, "frames": [], "dur": 60.0})
    monkeypatch.setattr(sheets, "map_sheets", lambda d: [(tmp_path / "map" / "map_000.jpg", (56, 28))])
    monkeypatch.setattr(cli.transcript, "words", lambda v, given=None: [(0.0, "hi")])
    monkeypatch.setattr(cli.backends, "pick", lambda *a, **k: pytest.fail("map calls no model"))
    assert cli.main(["map", str(video)]) == 0
    out = capsys.readouterr().out
    assert "1 sheet(s), 2 tokens" in out and "map_000.jpg" in out
    assert (tmp_path / "speech.txt").read_text(encoding="utf-8") == "0:00.0 hi"


def test_a_frame_asked_by_a_time_read_off_the_map_is_the_kept_frame_it_names(video, monkeypatch, tmp_path, capsys):
    kept = [{"t": 94.467}, {"t": 94.533}, {"t": 94.8}]
    monkeypatch.setattr(index, "open_index", lambda v, cache=None: {"folder": tmp_path, "frames": kept, "dur": 240.0})
    frames = []
    monkeypatch.setattr(sheets, "full_frame", lambda v, t, path, width=1280: frames.append(t) or (path, (width, 720)))
    assert cli.main(["frame", str(video), "1:34.5", "1:40"]) == 0      # the map wrote 94.533 as "1:34.5"
    assert frames == [94.533, 100.0] and "at 1:34.53" in capsys.readouterr().out


def test_window_and_frame_use_no_ai(video, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(index, "open_index", lambda v, cache=None: {"folder": tmp_path, "frames": [], "dur": 60.0})
    windows, frames = [], []
    monkeypatch.setattr(sheets, "window", lambda d, a, b, path: windows.append((a, b)) or (path, (640, 200), 2))
    monkeypatch.setattr(sheets, "full_frame", lambda v, t, path, width=1280: frames.append((t, width))
                        or (path, (width, 720)))
    assert cli.main(["window", str(video), "1:00", "1:06.5"]) == 0          # start and end
    assert windows == [(60.0, 66.5)] and "2 frame(s)" in capsys.readouterr().out
    assert cli.main(["window", str(video), "1:10-1:16", "2:44-2:52", "5-9"]) == 0   # several ranges in one call
    assert windows[1:] == [(70.0, 76.0), (164.0, 172.0), (5.0, 9.0)] and capsys.readouterr().out.count(".jpg") == 3
    assert cli.main(["frame", str(video), "75.3", "1:20", "--width", "1920"]) == 0
    assert frames == [(75.3, 1920), (80.0, 1920)] and capsys.readouterr().out.count(".jpg") == 2
    with pytest.raises(SystemExit):
        cli.main(["window", str(video), "1:10"])


def test_help_lists_every_command():
    r = subprocess.run([sys.executable, "-m", "olho", "--help"], capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, r.stderr
    assert all(c in r.stdout for c in ("map", "window", "frame", "ask", "find", "diary", "check"))
