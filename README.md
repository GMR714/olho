# olho

**Let an AI agent watch a whole video.** olho ("eye" in Portuguese) indexes a video without AI, lays the frames that
matter out as contact sheets with a timestamp on each one, and shows them to Claude in rounds: the whole video first,
then the moments it asks to see up close. It answers with exact timestamps.

[Português](README.pt-BR.md)

A real run on a 3-minute animated video (output trimmed where marked with `…`):

```
$ olho ask video.mp4 "1) At what instant does the note that says NOTA MENTAL appear, and what color is it? 2) At what instant does the TIER C stamp appear?" --transcript words.json
  round 1: 7 s, US$0.033, asked for 3 window(s) and 4 frame(s)
  round 2: 8 s, US$0.042, asked for 0 window(s) and 0 frame(s)
- At what instant does the note that says NOTA MENTAL appear, and what color is it?
  The note appears at 1:12.00, first as a translucent, tilted shape that is still fading in. By 1:12.13 it is
  fully visible as a blue sticky note. … Its color is blue, with an orange folded corner.  [1:12.00] confidence high
- At what instant does the TIER C stamp appear?
  The TIER C stamp first appears at 1:15.00. … the frame at 1:14.87 doesn't have it. …  [1:15.00] confidence high
2 round(s), 15.4 s, US$0.074; sheets in …/olho/cache/video_…/ask_20261204_104943
```

Round 1 read the whole video as 3 contact sheets and asked for 3 close-up windows and 4 full-size frames; round 2
looked at them and settled both answers. Both timestamps match the frames.

## Why

The usual way an agent "watches" a video is one frame per second, one image per tool call. It is slow, it costs a
lot, and it misses what happens between the samples. olho was built inside a video-editing project and measured
there:

| task | one frame per second | olho |
|---|---|---|
| a 19-min video, 125 labeled events | 68% seen, US$0.16, 34 s | **97%**, US$0.16, 33 s (Opus: 99%, US$0.30) |
| 17 questions about a 25-min video | 92 turns, 373 s, US$0.82 | **2 calls**, 29 s, US$0.31, the same 17 right |
| the edits of a 64-s heavily edited clip (122 effects) | 48% seen, US$0.40, 93 s | **94-96%**, US$0.16, 21 s |

## How it works

1. **Index, no AI.** The whole video is decoded at 15 fps, 320x180 (on the GPU for H.264/HEVC when CUDA is there).
   A frame is kept only if something new appeared in it: the change per region, against the last kept frame, minus
   what that region keeps changing anyway (a mouth that talks, a character that breathes). Every cut is kept, and so
   is the moment the screen settles. The index is cached per video file.
2. **Contact sheets.** The kept frames go on sheets in reading order with the time on top of each one: red for a cut,
   green where the screen settled. A few sheets hold a whole video.
3. **Speech as text.** The model does not hear, so subtitles (`.srt`, `.vtt`, YouTube `.json3`) or a transcript go in
   as timed text.
4. **Rounds instead of turns.** Round 1 sends the whole map in one request; the model answers provisionally and asks
   for up to 16 windows of up to 8 s. Round 2 sends dense close-ups of those windows (every changed frame, time with
   hundredths) and full-size frames for small text. It stops as soon as the model asks for nothing more. The images go
   inside the request, so there is no tool turn per image.

More in [docs/DESIGN.md](docs/DESIGN.md).

## Install

You need Python 3.10+ and [FFmpeg](https://ffmpeg.org/download.html) on PATH (`winget install Gyan.FFmpeg`,
`brew install ffmpeg`, `sudo apt install ffmpeg`).

```bash
uv tool install git+https://github.com/GMR714/olho
# or: pipx install git+https://github.com/GMR714/olho
# or: pip install "olho[api] @ git+https://github.com/GMR714/olho"
```

The commands that call Claude use one of two backends:

- **`cli`** (default when installed): [Claude Code](https://code.claude.com/docs/en/setup) with your own login. Each
  call is isolated: no tools, none of your settings, CLAUDE.md, plugins or hooks, and no session saved.
- **`api`**: the Anthropic Python SDK. Install with the `api` extra and sign in with `ant auth login` (or set
  `ANTHROPIC_API_KEY`).

## Use it from Claude Code

The repository is a Claude Code plugin and its own marketplace. The skill teaches the agent when to use each command
and how to read the sheets:

```
/plugin install olho --marketplace GMR714/olho
```

or, in two steps, `/plugin marketplace add GMR714/olho` and `/plugin install olho@olho`. Then ask Claude about a video
("what happens at 3:00 in demo.mp4?", "list every time the score changes in match.mp4"). Without the plugin, you can
copy `skills/olho/` into `~/.claude/skills/`.

## Commands

No AI (any agent can read the images these write):

```bash
olho map    video.mp4                 # the map: contact sheets of the whole video, plus speech.txt
olho window video.mp4 1:12 1:19       # a close-up sheet of every changed frame in a range
olho frame  video.mp4 1:15.3          # one full-size frame, to read small text
```

With Claude:

```bash
olho ask   video.mp4 "question 1; question 2"   # answers with timestamps and confidence
olho find  video.mp4 "every time the score changes" [--start 2:00 --end 5:00]
olho diary video.mp4                            # a visual diary; later questions use it in place of the map
olho check video.mp4 "every time the score changes" [--presence]   # re-check each line up close
```

`find` writes one line per occurrence; its times can be off by up to ~0.8 s. `check` puts a strip of close-up frames
around each line, gives a verdict (is it a defect, or with `--presence`, is it on screen) and reads the exact instant.

Common options: `--backend auto|cli|api`, `--model`, `--effort` (low by default), `--lang` (the language of the
answers; by default the language of the question), `--transcript FILE`, `--cache-dir`, `--workers`, `--json`.

| environment variable | what it does |
|---|---|
| `OLHO_CACHE` | where indexes, sheets and results go (default: the user cache folder) |
| `OLHO_BACKEND` | `cli` or `api` when `--backend` is `auto` |
| `OLHO_GPU=0` | never try CUDA decoding |
| `OLHO_FFMPEG`, `OLHO_FFPROBE`, `OLHO_CLAUDE_BIN` | paths of the tools when they are not on PATH |

## Python

```python
import olho

out = olho.ask("video.mp4", "When does the logo first appear?")
for a in out["answers"]:
    print(a["answer"], a["times"], a["confidence"])

found = olho.find("video.mp4", "every goal", backend="api")
print(found["file"])
```

## Models and cost

Sonnet 5.5 by default, Opus 5.5 for `find` (it was measured to need it), both at low effort: more effort did not get
more right once the right frames were in front of the model. Each command prints its cost. With the `cli` backend on
a Claude subscription, the cost shown is the list price and the subscription is what gets spent. The `api` backend
turns on the API's server-side fallback, so a request the model declines is re-run on a fallback model.

## Limits

- It does not hear: sound, music and sound effects are out. Speech only through a transcript.
- Small text is readable only in a window or a full-size frame, not in the map.
- The accuracy numbers come from two channels and were measured with the original Portuguese prompts; this version
  uses English prompts.

## Development

```bash
uv venv && uv pip install -e ".[dev,api]"
.venv/Scripts/python -m pytest -q      # or .venv/bin/python on macOS/Linux
claude plugin validate ./
```

## License

[MIT](LICENSE)
