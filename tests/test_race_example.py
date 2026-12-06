"""The race benchmark's grader: the published numbers come from it, so its reading of times and texts is pinned here."""
import importlib.util
import json
from pathlib import Path

RACE = Path(__file__).resolve().parents[1] / "examples" / "race"
spec = importlib.util.spec_from_file_location("race_grade", RACE / "grade.py")
grade = importlib.util.module_from_spec(spec)
spec.loader.exec_module(grade)


def test_times_are_read_in_minutes_and_in_seconds():
    assert grade.times("at 0:41.37, again at 1:13") == [41.37, 73.0]
    assert grade.times("about 41,4 s in, then 94.5 seconds") == [41.4, 94.5]
    assert grade.times("287.6 km/h") == []


def test_an_answer_is_right_only_with_the_instant_and_the_text():
    key = grade.KEY
    assert grade.right(key["Q2"], "At 0:41.37: TRACK LIMITS · CAR 22 · LAP 1 TIME DELETED")
    assert not grade.right(key["Q2"], "At 0:45.00: TRACK LIMITS · CAR 22 · LAP 1 TIME DELETED")  # 3.6 s late
    assert not grade.right(key["Q2"], "At 0:41.37: a notice about car 21")  # the text is not there
    assert not grade.right(key["Q7"], "A bird crosses the shot at 2:47.10")
    assert grade.right(key["Q7"], "A camera drone, at 2:47.07")
    assert grade.right(key["Q3"], "It happens at 1:12, into turn 1")  # the move starts at 1:12, the swap is 1:13.20


def test_a_question_without_an_instant_is_judged_by_its_text():
    assert grade.right(grade.KEY["Q10"], "Car 7 wins, 1.204 s ahead of car 3")
    assert not grade.right(grade.KEY["Q10"], "Car 7 wins by about a second")


def test_every_question_has_its_key_and_the_key_matches_the_events():
    questions = json.loads((RACE / "questions.json").read_text(encoding="utf-8"))
    events = {e["id"]: e for e in json.loads((RACE / "events.json").read_text(encoding="utf-8"))["events"]}
    assert [q["id"] for q in questions] == [f"Q{i}" for i in range(1, 11)]
    for q in questions:
        assert q["question"] and isinstance(q.get("must", []), list)
        event = events[q["event"]]
        if "t" in q:  # the instant asked for lies inside the event as it is on screen
            assert event["start_s"] - 0.01 <= q["t"] <= event.get("end_s", event["start_s"]) + 0.01


def test_the_summary_counts_setup_and_answers_apart(tmp_path):
    out = tmp_path / "default.jsonl"
    rows = [{"mode": "default", "setup": "upload", "seconds": 30.0},
            {"mode": "default", "id": "Q10", "run": 1, "answer": "Car 7, by 1.204 s", "seconds": 5.0, "tokens": 16000},
            {"mode": "default", "id": "Q7", "run": 1, "answer": "Nothing flies across.", "seconds": 7.0,
             "tokens": 16100}]
    out.write_text("\n".join(json.dumps(r) for r in rows), encoding="utf-8")
    s = grade.summary(out)
    assert (s["right"], s["total"]) == (1, 2)
    assert s["setup_s"] == 30.0 and s["first_answer_s"] == 35.0
    assert s["mean_s"] == 6.0 and s["mean_tokens"] == 16050
