"""Contact sheets: the timestamp of each frame, the size of a sheet and what goes in each one."""
from pathlib import Path

import cv2
import numpy as np
import pytest
from PIL import Image

from olho import sheets


def test_time_goes_both_ways():
    assert sheets.mmss(75.3) == "1:15.3" and sheets.mmss(3725.5) == "1:02:05.5" and sheets.mmss(4.257, 2) == "0:04.26"
    assert sheets.mmss(197.47, 0) == "3:17" and sheets.mmss(59.96) == "1:00.0" and sheets.mmss(3599.6, 0) == "1:00:00"
    assert sheets.seconds("1:15.3") == pytest.approx(75.3) and sheets.seconds("12,5s") == 12.5
    assert sheets.seconds("1:02:05.5") == pytest.approx(3725.5) and sheets.seconds(90) == 90
    with pytest.raises(ValueError):
        sheets.seconds("halfway")


def _d(n=30, folder=None):
    """A fake index: ``n`` frames of 320x180, one per second."""
    data, fs, pos = b"", [], 0
    for k in range(n):
        ok, jpg = cv2.imencode(".jpg", np.full((180, 320, 3), (k * 8) % 255, np.uint8))
        fs.append({"t": float(k), "kind": "cut" if k % 10 == 0 else "new", "nov": 1.0, "pos": pos, "size": len(jpg)})
        data, pos = data + jpg.tobytes(), pos + len(jpg)
    return {"frames": fs, "bin": data, "folder": folder, "dur": float(n)}


def test_a_sheet_has_the_size_of_its_thumbnails(tmp_path):
    items = [(float(k), np.zeros((90, 160, 3), np.uint8), "new") for k in range(5)]
    path, size = sheets.grid(items, tmp_path / "f.jpg", (160, 90), 4, 14, 11)
    assert size == (640, 2 * (90 + 14)) and Image.open(path).size == size


def test_frames_are_split_into_sheets(tmp_path):
    fs = sheets.sheets(_d(30, tmp_path), _d(30)["frames"], tmp_path, "t", (160, 90), 4, 2, 14, 11)
    assert len(fs) == 4 and all(Path(f).is_file() for f, _ in fs) and fs[-1][1] == (160 * 4, 104 * 2)


def test_the_map_goes_in_the_video_folder(tmp_path):
    fs = sheets.map_sheets(_d(30, tmp_path))
    assert len(fs) == 1 and fs[0][0].parent == tmp_path / "map"


def test_a_window_opens_on_the_state_before_and_has_a_cap(tmp_path):
    d = _d(100, tmp_path)
    _, size, n = sheets.window(d, 10.5, 14.0, tmp_path / "w.jpg")
    assert n == 5 and size == (5 * 320, 200)                            # the one at 10 s and those from 11 to 14
    assert sheets.window(d, 0, 99, tmp_path / "w2.jpg")[2] == sheets.WINDOW_MAX


def test_tokens_are_by_area():
    assert sheets.tokens([(560, 280)]) == 200 and sheets.tokens([(28, 28), (29, 1)]) == 3
