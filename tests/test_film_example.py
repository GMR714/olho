"""The film benchmark's grader: the published numbers come from it, so its reading of the key is pinned here."""
import importlib.util
import json
from pathlib import Path

import pytest

FILM = Path(__file__).resolve().parents[1] / "examples" / "film"
spec = importlib.util.spec_from_file_location("film_grade", FILM / "grade.py")
grade = importlib.util.module_from_spec(spec)
spec.loader.exec_module(grade)
KEY = grade.KEY


def test_times_are_read_in_minutes_and_in_seconds():
    assert grade.times("at 2:27.79, then 2:28.33") == pytest.approx([147.79, 148.33])
    assert grade.times("about 92,0 s in") == [92.0]
    assert grade.times("097.7% then 100.0%") == []


def test_a_brief_moment_needs_the_instant_within_half_a_second():
    assert grade.right(KEY["Q9"], "A bright laser streak hits it at 2:27.80 and the robot falls off the pillars.")
    assert not grade.right(KEY["Q9"], "A laser hits it at 2:28.5 and the robot falls.")  # the sample after, 0.7 s late
    assert not grade.right(KEY["Q9"], "Gunfire hits it at 2:27.8 and it falls.")  # what hits it is not described
    assert grade.right(KEY["Q7"], "A close-up of his hand flipping a toggle switch on the rifle, 2:17.00-2:17.40.")
    assert not grade.right(KEY["Q7"], "A close-up of his face at 2:17.5.")
    assert grade.right(KEY["Q4"], "He fires at 1:32.0 and the shot hits the golden church tower.")
    assert not grade.right(KEY["Q4"], "He fires at about 1:31 and hits the tower.")  # a second early


def test_a_question_without_an_instant_is_judged_by_its_text():
    assert grade.right(KEY["Q8"], "He slides down the rope, firing the rifle with one hand.")
    assert not grade.right(KEY["Q8"], "He climbs up the rope, firing with one hand.")
    assert grade.right(KEY["Q12"], "Bridge: muted greens. Lab: magenta and purple neon. Church: warm gold and amber.")
    assert not grade.right(KEY["Q12"], "Bridge: green. Lab: blue. Church: gold.")


def test_every_question_has_its_kind_and_the_key_lies_inside_its_event():
    questions = json.loads((FILM / "questions.json").read_text(encoding="utf-8"))
    data = json.loads((FILM / "events.json").read_text(encoding="utf-8"))
    events, fps = {e["id"]: e for e in data["events"]}, data["fps"]
    assert [q["id"] for q in questions] == [f"Q{i}" for i in range(1, 13)]
    assert {q["kind"] for q in questions} == set(grade.KINDS)
    for q in questions:
        assert q["question"] and isinstance(q.get("must", []), list)
        event = events[q["event"]]
        if "t" in q:  # the instant asked for is on screen within the event (or one tolerance from it)
            first, last = event["start_frame"] / fps, (event["end_frame"] + 1) / fps
            assert first - q.get("tol", 1.0) <= q["t"] <= last + q.get("tol", 1.0)
    brief = [events[q["event"]] for q in questions if q["kind"] == "brief"]
    assert brief and all(e["frames_on_screen"] <= 12 for e in brief)  # half a second or less


def test_the_summary_counts_by_kind(tmp_path):
    out = tmp_path / "olho.jsonl"
    rows = [{"mode": "olho", "setup": "index", "seconds": 20.0},
            {"mode": "olho", "id": "Q9", "run": 1, "answer": "A laser beam at 2:27.79; it falls.", "seconds": 18.0},
            {"mode": "olho", "id": "Q8", "run": 1, "answer": "He climbs up.", "seconds": 12.0}]
    out.write_text("\n".join(json.dumps(r) for r in rows), encoding="utf-8")
    s = grade.summary(out)
    assert (s["right"], s["total"]) == (1, 2)
    assert s["by_kind"]["brief"] == [1, 1] and s["by_kind"]["people"] == [0, 1]
    assert s["mean_s"] == 15.0
