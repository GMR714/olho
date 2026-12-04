"""Speech goes with the sheets as text: from subtitles next to the video, or from a transcript file."""
import json

import pytest

from olho import transcript


def _video(tmp_path, name="final.mp4"):
    v = tmp_path / name
    v.write_bytes(b"")
    return v


def test_youtube_json3_subtitles(tmp_path):
    v = _video(tmp_path, "talk [abc].mp4")
    events = {"events": [{"tStartMs": 1000, "segs": [{"utf8": "good"}, {"utf8": " evening", "tOffsetMs": 400}]},
                         {"tStartMs": 3000, "segs": [{"utf8": "[Music]"}]}]}
    (tmp_path / "talk [abc].en-orig.json3").write_text(json.dumps(events), encoding="utf-8")
    assert transcript.words(v) == [(1.0, "good"), (1.4, "evening")]


def test_vtt_with_the_time_of_each_word(tmp_path):
    v = _video(tmp_path)
    (tmp_path / "final.en.vtt").write_text(
        "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n"
        "so<00:00:01.500><c> what</c><00:00:02.000><c> now</c>\n", encoding="utf-8")
    assert transcript.words(v) == [(1.0, "so"), (1.5, "what"), (2.0, "now")]


def test_plain_vtt_spreads_the_words(tmp_path):
    v = _video(tmp_path)
    (tmp_path / "final.vtt").write_text("WEBVTT\n\n00:02.000 --> 00:04.000\none two\n", encoding="utf-8")
    assert transcript.words(v) == [(2.0, "one"), (3.0, "two")]


def test_srt_spreads_the_words(tmp_path):
    v = _video(tmp_path)
    (tmp_path / "final.srt").write_text("1\n00:00:02,000 --> 00:00:04,000\n<i>one</i> two\n\n"
                                        "2\n00:01:00,000 --> 00:01:01,000\nthree\n", encoding="utf-8")
    assert transcript.words(v) == [(2.0, "one"), (3.0, "two"), (60.0, "three")]


def test_subtitles_of_another_video_in_the_folder_are_ignored(tmp_path):
    v = _video(tmp_path)
    (tmp_path / "other.srt").write_text("1\n00:00:02,000 --> 00:00:04,000\nnot mine\n", encoding="utf-8")
    assert transcript.words(v) == []


@pytest.mark.parametrize("shape", ["list", "dict", "whisper_words", "whisper_segments"])
def test_a_json_transcript_given_by_hand(tmp_path, shape):
    v = _video(tmp_path)
    words = [{"start": 0.5, "end": .9, "text": "Hello"}, {"start": 1.0, "end": 1.4, "word": " world"}]
    data = {"list": words, "dict": {"words": words},
            "whisper_words": {"segments": [{"start": 0.5, "end": 1.4, "text": "Hello world", "words": words}]},
            "whisper_segments": {"segments": [{"start": 0.5, "end": 1.5, "text": " Hello world"}]}}[shape]
    path = tmp_path / "t.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    assert transcript.words(v, path) == [(0.5, "Hello"), (1.0, "world")]


def test_a_transcript_given_by_hand_wins_over_subtitles(tmp_path):
    v = _video(tmp_path)
    (tmp_path / "final.vtt").write_text("WEBVTT\n\n00:02.000 --> 00:04.000\nsubtitle\n", encoding="utf-8")
    given = tmp_path / "mine.srt"
    given.write_text("1\n00:00:05,000 --> 00:00:06,000\nmine\n", encoding="utf-8")
    assert transcript.words(v, given) == [(5.0, "mine")]


def test_no_speech_at_all(tmp_path):
    assert transcript.words(_video(tmp_path)) == [] and transcript.speech([]) == "(no transcribed speech)"


def test_speech_in_lines_with_the_time_and_only_in_the_range():
    words = [(float(k), f"w{k}") for k in range(30)]
    lines = transcript.speech(words, per=14).splitlines()
    assert len(lines) == 3 and lines[0].startswith("0:00.0 w0 w1") and lines[1].startswith("0:14.0 w14")
    assert transcript.speech(words, 10, 12) == "0:10.0 w10 w11"
