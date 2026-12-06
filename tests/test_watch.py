"""Watching with AI: the map in one call and the requested windows in the next, the chunked lists and the close-up
check. The AI is fake: the tests look at what it receives."""
import json
from pathlib import Path

import cv2
import numpy as np
import pytest

from olho import index, watch


@pytest.fixture
def d(tmp_path, monkeypatch):
    """A fake 400 s video: one frame per second, a cut every 70 s (and at 148 and 290)."""
    data, fs, pos = b"", [], 0
    ok, jpg = cv2.imencode(".jpg", np.full((180, 320, 3), 90, np.uint8))
    for k in range(400):
        cut = k % 70 == 0 or k in (148, 290)
        fs.append({"t": float(k), "kind": "cut" if cut else "new", "nov": 2.0, "pos": pos, "size": len(jpg)})
        data, pos = data + jpg.tobytes(), pos + len(jpg)
    folder = tmp_path / "cache" / "video_x"
    folder.mkdir(parents=True)
    fake = {"frames": fs, "bin": data, "folder": folder, "dur": 400.0}
    monkeypatch.setattr(index, "open_index", lambda video, cache=None: fake)
    monkeypatch.setattr(watch.transcript, "words", lambda video, given=None: [(1.0, "hello"), (200.0, "middle")])
    return fake


def _ai(*answers, cost=.01):
    made = []

    def call(system, blocks, prompt, schema, model, effort, cache):
        made.append({"system": system, "blocks": blocks, "prompt": prompt, "model": model, "cache": cache,
                     "schema": schema, "effort": effort})
        r = answers[min(len(made), len(answers)) - 1]
        if isinstance(r, Exception):
            raise r
        return r, cost, 2.0

    call.made = made
    return call


EMPTY = {"windows": [], "zoom": []}
QUIET = {"log": lambda *_: None}


def test_a_question_sees_the_map_then_the_windows_it_asked_for(d):
    ai = _ai({"answers": [{"question": "q", "answer": "maybe", "times": [], "confidence": "low"}],
              "windows": [{"why": "look", "start": "1:39.0", "end": "1:43.0"}, {"why": "junk", "start": "x", "end": "y"}],
              "zoom": []},
             {"answers": [{"question": "q", "answer": "sure", "times": ["1:40.0"], "confidence": "high"}], **EMPTY})
    out = watch.ask("v.mp4", "q", "claude-sonnet-5-5", call=ai, **QUIET)
    first, second = ai.made
    assert "SPEECH with timestamps" in first["system"] and "0:01.0 hello" in first["system"]
    assert any(isinstance(b, str) and b.startswith("Map sheet 1 of") for b in first["blocks"])
    assert first["blocks"][-1] == watch.HOW_MAP and first["cache"] is True
    windows = [b for b in second["blocks"] if not isinstance(b, str)]
    assert len(windows) == 1 and Path(windows[0][0]).is_file()          # the window that is not a time is dropped
    assert "maybe" in second["prompt"] and out["answers"][0]["answer"] == "sure"
    assert len(out["rounds"]) == 2 and out["frames_up_close"] == 6       # the state before (98 s) and 99 to 103 s
    assert json.loads((Path(out["folder"]) / "answer.json").read_text(encoding="utf-8"))["cost"] == .02


def test_with_the_diary_made_the_question_does_not_send_the_map(d):
    (d["folder"] / "diary.json").write_text(json.dumps({"lines": [{"t": 3.0, "d": "the puppet comes in"}]}),
                                            encoding="utf-8")
    ai = _ai({"answers": [], **EMPTY})
    watch.ask("v.mp4", "q", "m", call=ai, **QUIET)
    assert ai.made[0]["blocks"] == [] and "0:03.0 the puppet comes in" in ai.made[0]["system"]
    assert watch.ask("v.mp4", "q", "m", use_diary=False, call=ai, **QUIET)["map_tokens"] > 0


def test_chunks_end_at_the_nearest_cut(d):
    assert watch.chunks(d, 150) == [(0.0, 148.0), (148.0, 290.0), (290.0, 400.0)]


def test_chunks_respect_the_start_and_end(d):
    assert watch.chunks(d, 150, 100, 200) == [(100.0, 200.0)]
    assert watch.chunks(d, 150, 0, 0) == watch.chunks(d, 150)


def test_find_joins_the_chunks_and_says_what_is_missing(d):
    def answer(a):
        return {"lines": [{"t": f"{int(a // 60)}:{int(a % 60) + 2:02d}.0", "d": f"found {int(a)}"},
                          {"t": "junk", "d": "no time"}]}

    ai = _ai(answer(0), answer(148), RuntimeError("no account"), RuntimeError("no account"))
    out = watch.find("v.mp4", "the puppet", "claude-opus-5-5", workers=1, call=ai, **QUIET)
    assert [x["t"] for x in out["lines"]] == [2.0, 150.0] and out["missing"] == [[290.0, 400.0]]
    assert ai.made[0]["model"] == "claude-opus-5-5" and ai.made[0]["cache"] is False
    assert "the puppet" in ai.made[0]["prompt"] and "0:01.0 hello" in ai.made[0]["prompt"]
    assert Path(out["file"]).read_text(encoding="utf-8").splitlines()[0] == "0:02.0 found 0"
    assert Path(out["file"]).name == "find_the_puppet.txt"


def test_find_can_be_only_a_range(d):
    ai = _ai({"lines": [{"t": "1:45.0", "d": "punch"}, {"t": "3:30.0", "d": "out of the range"}]})
    out = watch.find("v.mp4", "the puppet", "m", workers=1, start=100, end=200, call=ai, **QUIET)
    assert out["chunks_requested"] == 1 and "from 1:40.0 to 3:20.0" in ai.made[0]["prompt"]
    assert [x["t"] for x in out["lines"]] == [105.0]                    # what falls outside the range is left out
    assert Path(out["file"]).name == "find_the_puppet_100_200.txt"     # does not overwrite the whole-video list


def test_the_diary_goes_in_one_minute_chunks(d):
    ai = _ai({"lines": []})
    out = watch.diary("v.mp4", "m", workers=1, call=ai, **QUIET)
    assert out["chunks_requested"] == len(watch.chunks(d, 60)) and (d["folder"] / "diary.json").is_file()
    assert "English" in ai.made[0]["system"]


def _list(d, name, lines):
    (d["folder"] / f"{name}.json").write_text(json.dumps({"lines": lines}), encoding="utf-8")


def test_check_sees_each_item_up_close(d):
    _list(d, "find_defects", [{"t": 10.0, "d": "cut text"}, {"t": 20.0, "d": "covered face"}, {"t": 30.0, "d": "x"}])
    ai = _ai({"items": [{"n": 0, "v": "yes", "sev": 1, "t": "", "note": "a"},
                        {"n": 1, "v": "yes", "sev": 3, "t": "", "note": "b"},
                        {"n": 2, "v": "no", "sev": 1, "t": "", "note": "c"}]})
    out = watch.check("v.mp4", "defects", "m", call=ai, **QUIET)
    assert out["count"] == {"yes": 2, "unsure": 0, "no": 1}
    assert all(Path(b[0]).is_file() for b in ai.made[0]["blocks"]) and "[1] 0:20.0 covered face" in ai.made[0]["prompt"]
    assert Path(out["file"]).read_text(encoding="utf-8").splitlines()[0].startswith("0:20.0 [3]")   # worst first


def test_check_reads_the_exact_instant_from_the_strip(d):
    _list(d, "find_defects", [{"t": 10.0, "d": "cut text"}, {"t": 20.0, "d": "covered face"}, {"t": 30.0, "d": "x"}])
    ai = _ai({"items": [{"n": 0, "v": "yes", "sev": 1, "t": "0:10.47", "note": "a"},
                        {"n": 1, "v": "yes", "sev": 3, "t": "0:45.00", "note": "far from the strip"},
                        {"n": 2, "v": "no", "sev": 1, "t": "", "note": "c"}]})
    out = watch.check("v.mp4", "defects", "m", call=ai, **QUIET)
    assert [x["t_seen"] for x in out["lines"]] == [10.47, None, None]
    assert "m:ss.cc" in ai.made[0]["prompt"]
    assert Path(out["file"]).read_text(encoding="utf-8").splitlines()[1].startswith("0:10.47 [1]")


def test_presence_check_says_what_is_on_screen_and_when(d):
    _list(d, "find_moves", [{"t": 50.0, "d": "punch to the face"}, {"t": 12.0, "d": "spinning kick"},
                            {"t": 90.0, "d": "beam"}])
    ai = _ai({"items": [{"n": 0, "v": "yes", "t": "0:50.33", "note": "fist lands"},
                        {"n": 1, "v": "yes", "t": "0:12.80", "note": "leg spins"},
                        {"n": 2, "v": "no", "t": "", "note": "just a light"}]})
    out = watch.check("v.mp4", "moves", "m", presence=True, call=ai, **QUIET)
    assert out["count"] == {"yes": 2, "unsure": 0, "no": 1}
    prompt = ai.made[0]["prompt"]
    assert "is on screen" in prompt and "defect" not in prompt
    assert ai.made[0]["schema"] is watch.S_PRESENCE
    done = Path(out["file"])
    assert done.name == "find_moves_presence.txt"                      # does not replace the defect check
    assert done.read_text(encoding="utf-8").splitlines() == ["0:12.80 spinning kick | leg spins",
                                                             "0:50.33 punch to the face | fist lands"]   # in order


def test_check_takes_a_list_file_by_path(d, tmp_path):
    path = tmp_path / "my_list.json"
    path.write_text(json.dumps({"lines": [{"t": 10.0, "d": "a"}]}), encoding="utf-8")
    ai = _ai({"items": [{"n": 0, "v": "yes", "sev": 2, "t": "", "note": "ok"}]})
    out = watch.check("v.mp4", str(path), "m", call=ai, **QUIET)
    assert out["count"]["yes"] == 1 and Path(out["file"]).name == "my_list_checked.txt"


def test_every_schema_is_strict():
    def strict(s):
        if s.get("type") == "object":
            assert s["additionalProperties"] is False and set(s["required"]) == set(s["properties"])
            for v in s["properties"].values():
                strict(v)
        if s.get("type") == "array":
            strict(s["items"])

    for schema in (watch.S_ASK, watch.S_LINES, watch.S_CHECK, watch.S_PRESENCE):
        strict(schema)


def test_an_unknown_cost_stays_unknown(d):
    ai = _ai({"answers": [], "windows": [{"why": "w", "start": "0:10", "end": "0:12"}], "zoom": []},
             {"answers": [], **EMPTY}, cost=None)
    assert watch.ask("v.mp4", "q", "m", call=ai, **QUIET)["cost"] is None
    assert watch.find("v.mp4", "x", "m", workers=1, call=_ai({"lines": []}, cost=None), **QUIET)["cost"] is None


def test_each_answer_says_what_the_frames_show_and_round_2_checks_it(d):
    item = watch.S_ASK["properties"]["answers"]["items"]
    assert "seen" in item["required"]
    ai = _ai({"answers": [{"question": "q", "answer": "a", "times": ["0:10"], "seen": "x", "confidence": "low"}],
              "windows": [{"why": "w", "start": "0:09", "end": "0:12"}], "zoom": []},
             {"answers": [], **EMPTY})
    watch.ask("v.mp4", "q", "m", call=ai, **QUIET)
    second = ai.made[1]["prompt"]
    assert "copy" in second and "exactly" in second and "does not match" in second
    assert "other candidates" in second


def test_the_model_copies_the_question_and_names_its_language_before_answering(d):
    # with a Portuguese speech and Portuguese text on screen, Claude answered an English question in Portuguese (and
    # translated the question itself) in 13 of 14 runs, even when told not to; copying the question first and naming
    # its language: 3 in 3 in English
    assert watch.S_ASK["required"][:2] == ["question_copy", "language"]
    assert list(watch.S_ASK["properties"])[:2] == ["question_copy", "language"]
    ai = _ai({"answers": [{"question": "q", "answer": "a", "times": [], "seen": "", "confidence": "low"}],
              "windows": [{"why": "w", "start": "0:09", "end": "0:12"}], "zoom": []},
             {"answers": [], **EMPTY})
    watch.ask("v.mp4", "q", "m", call=ai, **QUIET)
    for made in ai.made:                    # right after the question, in every round
        rule = made["prompt"].split("QUESTION(S):\nq\n", 1)[1].split("\n")[0]
        assert "question_copy = the QUESTION(S) above, copied verbatim" in rule
        assert "language = the language of question_copy, named in English" in rule
        assert "language" not in made["system"]
    ai = _ai({"answers": [], **EMPTY})
    watch.ask("v.mp4", "q", "m", lang="Portuguese", call=ai, **QUIET)
    assert "language = Portuguese" in ai.made[0]["prompt"]
    assert "Write question, answer and seen in Portuguese" in ai.made[0]["prompt"]


def test_asking_again_for_windows_already_seen_brings_back_the_map(d):
    # a GPT model saw a wrong note in its window and then asked for the same windows three rounds in a row
    win = {"why": "w", "start": "0:09", "end": "0:12"}
    ai = _ai({"answers": [], "windows": [win], "zoom": []},
             {"answers": [], "windows": [dict(win, start="0:09.5")], "zoom": []},
             {"answers": [], **EMPTY})
    out = watch.ask("v.mp4", "q", "m", call=ai, **QUIET)
    assert len(ai.made) == 3
    third = ai.made[2]["blocks"]
    assert any(isinstance(b, str) and "already seen" in b and "OTHER candidates" in b for b in third)
    assert any(isinstance(b, str) and b.startswith("Map sheet 1 of") for b in third)
    assert not (Path(out["folder"]) / "r2_window01.jpg").exists()


def test_with_the_diary_and_no_map_a_repeated_window_ends_the_rounds(d):
    (d["folder"] / "diary.json").write_text(json.dumps({"lines": [{"t": 3.0, "d": "x"}]}), encoding="utf-8")
    win = {"why": "w", "start": "0:09", "end": "0:12"}
    ai = _ai({"answers": [], "windows": [win], "zoom": []}, {"answers": [], "windows": [win], "zoom": []})
    watch.ask("v.mp4", "q", "m", call=ai, **QUIET)
    assert len(ai.made) == 2


def _full_frames(monkeypatch):
    """full_frame without FFmpeg: records the instants asked for."""
    asked = []

    def fake(video, t, path, width=1280):
        asked.append(round(t, 3))
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_bytes(b"jpg")
        return Path(path), (width, width * 9 // 16)

    monkeypatch.setattr(watch.sheets, "full_frame", fake)
    return asked


def _with_frame_at(d, t):
    d["frames"] = sorted(d["frames"] + [dict(d["frames"][int(t)], t=t, kind="new")], key=lambda f: f["t"])


def test_a_big_frame_asked_by_a_time_read_off_the_map_is_the_kept_frame_it_names(d, monkeypatch):
    # the map writes 1:40.53 as "1:40.5"; a frame decoded at 100.500 is from before a banner that came in at 100.533
    _with_frame_at(d, 100.533)
    asked = _full_frames(monkeypatch)
    ai = _ai({"answers": [], "windows": [], "zoom": ["1:40.5", "1:50.0", "1:55.2"]}, {"answers": [], **EMPTY})
    watch.ask("v.mp4", "q", "m", call=ai, **QUIET)
    assert asked == [100.533, 110.0, 115.2]          # no kept frame within 0.06 s of 1:55.2: the time as asked
    assert "Full frame at 1:40.53:" in ai.made[1]["blocks"]


def test_a_narrower_look_inside_a_window_already_seen_brings_its_frames_full_size(d, monkeypatch):
    # Claude saw a yellow banner in a 3-s window, could not read it, and asked for 0.35 s of it again
    asked = _full_frames(monkeypatch)
    ai = _ai({"answers": [], "windows": [{"why": "w", "start": "1:39.0", "end": "1:43.0"}], "zoom": []},
             {"answers": [], "windows": [{"why": "read it", "start": "1:40.0", "end": "1:41.0"}], "zoom": []},
             {"answers": [], **EMPTY})
    out = watch.ask("v.mp4", "q", "m", call=ai, **QUIET)
    assert len(ai.made) == 3 and asked == [100.0, 101.0]
    third = ai.made[2]["blocks"]
    assert not any(isinstance(b, str) and "already seen" in b for b in third)
    assert not (Path(out["folder"]) / "r2_window01.jpg").exists()


def test_two_questions_in_the_same_second_keep_their_own_sheets(d, monkeypatch):
    monkeypatch.setattr(watch.time, "strftime", lambda fmt: "20261204_154529")
    ai = _ai({"answers": [], **EMPTY})
    one = watch.ask("v.mp4", "q", "m", call=ai, **QUIET)["folder"]
    two = watch.ask("v.mp4", "q", "m", call=ai, **QUIET)["folder"]
    assert one != two and Path(one).name.startswith("ask_20261204_154529")
