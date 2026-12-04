"""The index: only frames that bring something new are kept, plus cuts and the moment the screen settles; the map
holds a cap of frames per second. No AI."""
import json
import os
import subprocess

import numpy as np
import pytest

from olho import index

H, W = index.H, index.W


def _frame(color=40):
    return np.full((H, W, 3), color, np.uint8)


def _with_piece(f, x=100, color=250):
    f = f.copy()
    f[60:120, x:x + 80] = color
    return f


def _kinds(seq):
    return [(round(t, 2), kind) for t, _, kind, _ in index.changes(seq)]


def test_what_stays_the_same_is_dropped_and_what_changes_is_kept():
    assert _kinds([_frame()] * 15 + [_with_piece(_frame())] * 15) == [
        (0.0, "cut"), (.33, "settle"), (1.0, "new"), (1.33, "settle")]


def test_a_whole_new_image_is_a_cut():
    assert (round(10 / 15, 2), "cut") in _kinds([_frame(40)] * 10 + [_frame(220)] * 10)


def test_a_long_still_screen_gets_a_pulse():
    kinds = _kinds([_frame()] * 60)
    assert [t for t, kind in kinds if kind == "pulse"] == [3.33]


def test_a_piece_that_breathes_is_not_news_every_frame():
    base = _with_piece(_frame())
    breathing = [base if k % 2 else _with_piece(_frame(), color=235) for k in range(60)]
    assert sum(kind == "new" for _, kind in _kinds(breathing)) <= 2


def _index(n=120, per_s=12.0, cuts=(), settles=()):
    fs = [{"t": round(k / per_s, 3), "kind": "new", "nov": float(k % 7)} for k in range(n)]
    for f in fs:
        if f["t"] in cuts:
            f["kind"] = "cut"
        if f["t"] in settles:
            f["kind"] = "settle"
    return {"frames": fs, "dur": n / per_s}


def test_the_map_holds_the_cap_and_keeps_cuts_and_settles():
    d = _index(cuts=(1.0, 5.0), settles=(2.0,))
    fs = index.select(d, cap=5.0)
    assert len(fs) == 50                                                # 10 s at 5 per second
    assert {1.0, 2.0, 5.0} <= {f["t"] for f in fs} and [f["t"] for f in fs] == sorted(f["t"] for f in fs)
    new = [f for f in fs if f["kind"] == "new"]
    assert min(f["nov"] for f in new) >= 2                              # the biggest changes stay


def test_a_range_is_only_that_range():
    fs = index.select(_index(), 2.0, 4.0, cap=100)
    assert fs[0]["t"] >= 2.0 and fs[-1]["t"] < 4.0


def test_the_folder_changes_when_the_video_is_remade(tmp_path):
    video = tmp_path / "v" / "final.mp4"
    video.parent.mkdir()
    video.write_bytes(b"x" * 10)
    a = index.folder_for(video, tmp_path / "cache")
    assert index.folder_for(video, tmp_path / "cache") == a and a.is_dir() and a.name.startswith("v_final_")
    os.utime(video, (1_000_000, 1_000_000))
    assert index.folder_for(video, tmp_path / "cache") != a


def test_the_cache_folder_comes_from_the_environment(monkeypatch, tmp_path):
    monkeypatch.setenv("OLHO_CACHE", str(tmp_path / "mine"))
    assert index.cache_root() == tmp_path / "mine"
    monkeypatch.delenv("OLHO_CACHE")
    assert index.cache_root().name == "olho" or index.cache_root().parent.name == "olho"


def test_missing_ffmpeg_says_how_to_fix_it(monkeypatch):
    monkeypatch.setattr(index.shutil, "which", lambda name: None)
    monkeypatch.delenv("OLHO_FFMPEG", raising=False)
    with pytest.raises(RuntimeError, match="ffmpeg"):
        index.tool("ffmpeg")


@pytest.fixture
def video(tmp_path):
    """3 s in three colors (two cuts), in mpeg4: a codec that never goes to the GPU."""
    out = tmp_path / "ref.mp4"
    inputs = []
    for color in ("0xC83C28", "0x2850C8", "0x28A050"):
        inputs += ["-f", "lavfi", "-i", f"color=c={color}:s=320x180:d=1:r=30"]
    subprocess.run([index.tool("ffmpeg"), "-v", "error", "-y", *inputs, "-filter_complex", "concat=n=3:v=1:a=0",
                    "-c:v", "mpeg4", "-q:v", "3", str(out)], check=True, capture_output=True)
    return out


def test_the_index_reads_the_video_finds_the_cuts_and_is_cached(video, tmp_path, monkeypatch):
    d = index.open_index(video, tmp_path / "cache")
    cuts = [f["t"] for f in d["frames"] if f["kind"] == "cut"]
    assert cuts[0] == 0 and [round(t) for t in cuts[1:]] == [1, 2]
    assert d["version"] == index.VERSION and d["decoded"] == pytest.approx(45, abs=2)
    assert d["dur"] == pytest.approx(3, abs=.1)
    assert index.frame_image(d, d["frames"][-1]).shape == (H, W, 3)
    monkeypatch.setattr(index, "build", lambda *a, **k: pytest.fail("the cached index is still good"))
    assert index.open_index(video, tmp_path / "cache")["frames"] == d["frames"]


def test_an_index_of_another_version_is_rebuilt(video, tmp_path, monkeypatch):
    d = index.open_index(video, tmp_path / "cache")
    path = d["folder"] / "index.json"
    path.write_text(json.dumps({**json.loads(path.read_text(encoding="utf-8")), "version": 0}), encoding="utf-8")
    rebuilt = []
    original = index.build
    monkeypatch.setattr(index, "build", lambda *a, **k: rebuilt.append(1) or original(*a, **k))
    index.open_index(video, tmp_path / "cache")
    assert rebuilt == [1]


def test_the_gpu_is_only_asked_for_codecs_it_decodes(monkeypatch):
    monkeypatch.setattr(index, "tool", lambda name: name)
    assert "cuda" in " ".join(index.ffmpeg_command("v.mp4", {"codec": "h264"}, gpu=True))
    assert "cuda" not in " ".join(index.ffmpeg_command("v.mp4", {"codec": "av1"}, gpu=True))
    assert "cuda" not in " ".join(index.ffmpeg_command("v.mp4", {"codec": "h264"}, gpu=False))
    monkeypatch.setenv("OLHO_GPU", "0")
    assert index.gpu_allowed() is False
