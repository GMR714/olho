"""Scores bench.py results against the answer key in questions.json.

    python examples/race/grade.py examples/race/results/default.jsonl examples/race/results/olho.jsonl

An answer is right when it names the instant within the key's tolerance (1 s, as `t` and `tol` say) and contains
every text the key requires (`must`, regular expressions over the lower-cased answer). Times are read as m:ss(.ff)
or as "N s"; any one of them close enough counts.
"""
import json
import re
import sys
from pathlib import Path

KEY = {q["id"]: q for q in json.loads(Path(__file__).with_name("questions.json").read_text(encoding="utf-8"))}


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
    good = [r for r in answers if "error" not in r and right(KEY[r["id"]], _text(r))]
    timed = [r["seconds"] for r in answers if "error" not in r]
    tokens = [r["tokens"] for r in answers if r.get("tokens")]
    costs = [r["cost"] for r in answers if r.get("cost")]
    first = answers[0]["seconds"] if answers else 0.0
    return {"path": str(path), "mode": (setup or answers[0])["mode"], "model": (setup or answers[0]).get("model"),
            "right": len(good), "total": len(answers), "right_ids": [f'{r["id"]}/{r["run"]}' for r in good],
            "setup_s": setup["seconds"] if setup else 0.0,
            "first_answer_s": round((setup["seconds"] if setup else 0.0) + first, 1),
            "mean_s": round(sum(timed) / len(timed), 1) if timed else None,
            "mean_tokens": round(sum(tokens) / len(tokens)) if tokens else None,
            "mean_cost": round(sum(costs) / len(costs), 4) if costs else None}


def main(paths: list[str]) -> None:
    for path in paths:
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            r = json.loads(line) if line.strip() else {}
            if "id" in r:
                ok = "error" not in r and right(KEY[r["id"]], _text(r))
                print(f'{r["mode"]:7} {r["id"]:3} run {r["run"]} {"RIGHT" if ok else "wrong"} {r.get("seconds")} s '
                      f'{r.get("tokens")} tokens | {(r.get("answer") or str(r.get("error")))[:150]}')
        s = summary(path)
        spent = (f'{s["mean_tokens"]:,} tokens' if s["mean_tokens"] else
                 f'US${s["mean_cost"]} list price' if s["mean_cost"] else "nothing reported")
        print(f'== {s["mode"]} ({s["model"]}): {s["right"]}/{s["total"]} right; setup {s["setup_s"]} s; first answer '
              f'{s["first_answer_s"]} s after start; {s["mean_s"]} s and {spent} per answer\n')


if __name__ == "__main__":
    main(sys.argv[1:])
