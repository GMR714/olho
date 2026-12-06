"""Scores bench.py results against the answer key in questions.json, overall and by kind of question.

    python examples/film/grade.py examples/film/results/claude_sonnet_olho.jsonl examples/film/results/claude_sonnet_onefps.jsonl

An answer is right when it contains every text the key requires (`must`: regular expressions over the lower-cased
answer, each one a list of words any of which will do) and, when the key has an instant `t`, names a time within its
tolerance `tol`: 0.5 s for the brief moments (on screen for half a second or less), 1 s for the rest. Times are read as
m:ss(.ff) or as "N s"; any one of them close enough counts.
"""
import json
import re
import sys
from pathlib import Path

KEY = {q["id"]: q for q in json.loads(Path(__file__).with_name("questions.json").read_text(encoding="utf-8"))}
KINDS = {"brief": "brief moments (half a second or less)", "people": "people: motion and intent",
         "components": "machines and screens: what they do", "style": "visual style"}


def times(text: str) -> list[float]:
    out = []
    for m in re.finditer(r"(?<![\d.])(\d{1,2}):(\d{2}(?:[.,]\d+)?)", text):
        out.append(int(m.group(1)) * 60 + float(m.group(2).replace(",", ".")))
    for m in re.finditer(r"(?<![\d:.,])(\d{1,3}(?:[.,]\d+)?)\s*(?:s\b|sec\b|secs\b|seconds\b)", text):
        out.append(float(m.group(1).replace(",", ".")))
    return out


def right(q: dict, text: str) -> bool:
    low = text.lower()
    if not all(re.search(p, low) for p in q.get("must", [])):
        return False
    return "t" not in q or any(abs(t - q["t"]) <= q.get("tol", 1.0) + 1e-9 for t in times(text))


def _text(row: dict) -> str:
    return " ".join([row.get("answer") or "", " ".join(row.get("times") or [])])


def summary(path) -> dict:
    rows = [json.loads(line) for line in Path(path).read_text(encoding="utf-8").splitlines() if line.strip()]
    setup = next((r for r in rows if "setup" in r), None)
    answers = [r for r in rows if "id" in r]
    ok = {id(r): "error" not in r and right(KEY[r["id"]], _text(r)) for r in answers}
    by_kind = {k: [0, 0] for k in KINDS}
    for r in answers:
        kind = KEY[r["id"]]["kind"]
        by_kind[kind][0] += ok[id(r)]
        by_kind[kind][1] += 1
    timed = [r["seconds"] for r in answers if "error" not in r]
    costs = [r["cost"] for r in answers if r.get("cost")]
    return {"path": str(path), "mode": (setup or answers[0])["mode"], "model": (setup or answers[0]).get("model"),
            "right": sum(ok.values()), "total": len(answers), "by_kind": by_kind,
            "right_ids": [f'{r["id"]}/{r["run"]}' for r in answers if ok[id(r)]],
            "setup_s": setup["seconds"] if setup else 0.0,
            "mean_s": round(sum(timed) / len(timed), 1) if timed else None,
            "mean_cost": round(sum(costs) / len(costs), 4) if costs else None}


def main(paths: list[str]) -> None:
    for path in paths:
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            r = json.loads(line) if line.strip() else {}
            if "id" in r:
                good = "error" not in r and right(KEY[r["id"]], _text(r))
                print(f'{r["mode"]:7} {r["id"]:3} run {r["run"]} {"RIGHT" if good else "wrong"} {r.get("seconds")} s '
                      f'| {(r.get("answer") or str(r.get("error")))[:160]}')
        s = summary(path)
        kinds = "; ".join(f"{KINDS[k]} {v[0]}/{v[1]}" for k, v in s["by_kind"].items() if v[1])
        cost = f'US${s["mean_cost"]} list price' if s["mean_cost"] else "cost not reported"
        print(f'== {s["mode"]} ({s["model"]}): {s["right"]}/{s["total"]} right ({kinds}); index {s["setup_s"]} s; '
              f'{s["mean_s"]} s and {cost} per answer\n')


if __name__ == "__main__":
    main(sys.argv[1:])
