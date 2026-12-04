"""The repository is also a Claude Code plugin and its own marketplace: the manifests agree and the skill has what
the agent needs."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _version():
    text = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    return re.search(r'^version = "([^"]+)"', text, re.M)[1]


def _json(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def test_plugin_and_marketplace_agree():
    plugin, market = _json(".claude-plugin/plugin.json"), _json(".claude-plugin/marketplace.json")
    version = _version()
    assert plugin["name"] == "olho" and plugin["version"] == version
    entry = next(p for p in market["plugins"] if p["name"] == plugin["name"])
    assert entry["source"] == "./" and market["owner"]["name"]


def test_the_skill_says_when_to_use_it_and_every_command():
    text = (ROOT / "skills" / "olho" / "SKILL.md").read_text(encoding="utf-8")
    front = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    assert front, "SKILL.md starts with frontmatter"
    meta = dict(line.split(": ", 1) for line in front[1].splitlines() if ": " in line)
    assert meta["name"] == "olho" and 50 < len(meta["description"]) <= 1024
    body = text[front.end():]
    for command in ("olho map", "olho window", "olho frame", "olho ask", "olho find", "olho diary", "olho check"):
        assert command in body
    assert len(body.splitlines()) < 500


def test_the_package_version_is_the_project_version():
    import olho

    version = _version()
    assert olho.__version__ == version
