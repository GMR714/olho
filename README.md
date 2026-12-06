<div align="center">

<img src="docs/media/hero.png" alt="olho: agentic video understanding for any model. 87% vs 53% of on-screen events found. 5 of 5 vs 0 of 5 on a 0.27-second needle against Gemini's own video modes on the same model, with 23 to 264 times fewer tokens and 2 to 20 times faster than its agentic mode. Open source, MIT, plug and play." width="900">

# olho

### Agentic video understanding. Open source, plug and play.

**Your AI agent doesn't watch video. It samples one frame per second and guesses.** olho shows the model every frame
where something changes, laid out on a few contact sheets with the time on each one, and lets it zoom in on the
moments it wants. Answers come with exact timestamps. Any model, any agent.

</div>

- **More accurate:** 87% of on-screen events found, against 53% for one frame per second. Same model, same prompt.
- **Beats Gemini's agentic video on Gemini's own model:** 5 of 5 against 0 of 5 on a 0.27-s needle, with 23 to 264
  times fewer tokens and 2 to 20 times faster. [The test](#against-geminis-own-agentic-video).
- **Light:** a whole 4-minute video is one image of 1,936 tokens. One 720p frame per second would be about 287,000.
- **Plug and play:** `npx skills add GMR714/olho` puts it into 70+ coding agents. Claude, GPT, Gemini or a local
  model. MIT.

<div align="center">

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-blue)
[![Agent Skill](https://img.shields.io/badge/agent%20skill-npx%20skills%20add%20GMR714%2Folho-black)](#use-it-from-your-agent)

<img src="docs/media/launch.gif" alt="The launch video: a notification flashes for 0.27 s in a 4-minute video; Gemini's default and agentic video modes miss it, olho on the same model finds it at 2:37.67 and reads it; then how the map and the close-up windows work, the 87% vs 53% result, and the install line." width="860">

[Português](README.pt-BR.md)

</div>

## Why

AI agents usually "watch" a video by pulling about one frame per second. That is also the default of
[Gemini's video input](https://ai.google.dev/gemini-api/docs/video-understanding), whose docs warn it "may miss details
in videos with rapid motion or quick scene changes". Whatever happens between two samples does not exist for the model.

olho reads the whole video without AI, at 15 frames per second, and keeps every frame where something new appears.
A 4-minute video fits on one sheet, a 19-minute one on about a dozen. The model sees all of it in one request, asks to
see the moments that matter up close, and answers with the instant it read from the frames.

## Results

<img src="docs/media/x_bench.png" alt="olho finds 87% of 125 on-screen events in a real 19-minute animated video, one frame per second 53%. Transitions 38 of 44 against 2 of 44, drawn marks 33 of 38 against 31, framed photos 38 of 43 against 33. Same model, Claude Opus 5.5, same prompt, same contact sheets." width="860">

| test | one frame per second | olho |
|---|---|---|
| a 19-min animated video, 125 events timed from the edit's own project file | 66 found (53%) | **109 found (87%)** |
| the transitions in it (fades, flashes, spins) | 2 of 44 | **38 of 44** |
| a notification on screen for 0.27 s in a 4-min video ([make it yourself](examples/needle/make_needle.py)) | "Not found", 3 rounds, 27 s, US$0.13 | **2:37.67, text read**, 2 rounds, 11 s, US$0.02 |

Same model, same prompt and same contact sheets on both sides: only the frames differ. Measured on 5 Dec 2026 with this
version; how, and the tests where it does worse, in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

What it costs to show a model the whole needle video (4 minutes):

| | images | image tokens |
|---|---|---|
| one 720p frame per second | 240 | about 287,000 |
| **olho's map** | **1** | **1,936** |

Then the model asks only for the seconds it needs up close: on the needle, one window and one full frame.

## Against Gemini's own agentic video

Gemini can take a video in an agentic mode, where the model runs its own tools over the video before it answers. Same
needle, same question and the same model, `gemini-3.5-flash-lite`, on every row; olho talks to it through Gemini's
OpenAI-compatible endpoint.

<img src="docs/media/x_needle.png" alt="A popup is on screen for 0.27 s at 2:37.63 of a 4-minute video. On the same Gemini model, its default video input was wrong in 3 of 3 runs and its agentic video mode wrong in 2 of 2; olho was right in 5 of 5, about 4,400 tokens, 9 to 11 s." width="860">

| same model, same question | right | tokens Gemini reported | time, request to answer |
|---|---|---|---|
| Gemini, default video input (one frame per second) | 0 of 3 | about 15,900 | 11-32 s |
| Gemini, agentic video mode | 0 of 2 | 102,123 and 1,171,470 | 23 s and 215 s |
| **olho** | **5 of 5** | **about 4,400** | **9-11 s, indexing included** |

One small test, with the smallest Gemini model; run it with your own key:
[`examples/needle/gemini_needle.py`](examples/needle/gemini_needle.py). Method and caveats in
[docs/BENCHMARKS.md](docs/BENCHMARKS.md#the-needle-against-geminis-own-video-understanding).

## Try it

You need Python 3.10+ and [FFmpeg](https://ffmpeg.org/download.html) on PATH (`winget install Gyan.FFmpeg`,
`brew install ffmpeg`, `sudo apt install ffmpeg`).

```bash
uv tool install git+https://github.com/GMR714/olho      # or pipx install, or pip install
olho ask video.mp4 "When does the logo first appear?"
```

A real run, on the needle video:

```
$ olho ask needle.mp4 "Something pops up on screen for a split second. When does it appear, and what exactly does it say?"
  round 1: 6 s, US$0.004, asked for 1 window(s) and 1 frame(s)
  round 2: 5 s, US$0.016, asked for 0 window(s) and 0 frame(s)
- Something pops up on screen for a split second. When does it appear, and what exactly does it say?
  A red popup appears at about 2:37.67 on the 11. Pricing slide and says "Deploy key: K7-ZEBRA-42".  [2:37.67] confidence high
2 round(s), 10.7 s, US$0.020; sheets in …/olho/cache/needle_…/ask_20261205_135914_…
```

## Use it from your agent

The skill (`skills/olho/SKILL.md`, in the open Agent Skills format) teaches the agent when to use each command and how
to read the sheets. Install it into every agent you have:

```bash
npx skills add GMR714/olho
```

It finds the agents installed (Claude Code, Codex, opencode, Gemini CLI, Antigravity, Cursor and about 70 more); add
`-g` to install for your user instead of the current project. opencode, for one, reads `.agents/skills/` and
`.claude/skills/` by itself and its `read` tool hands PNG and JPEG files to the model as images, so it works with
whatever model you picked there, as long as that model accepts images. Terminal managers such as herdr just run those
agents, so the skill works inside them too. For Claude Code there is also the plugin:
`/plugin install olho --marketplace GMR714/olho`. An agent without skills can follow the same text: paste
`skills/olho/SKILL.md` into its instructions file (`AGENTS.md`, `GEMINI.md`, ...).

Then ask about a video: "what happens at 3:00 in demo.mp4?", "list every time the score changes in match.mp4".

## How it works

1. **Index, no AI.** The whole video is decoded at 15 fps, 320x180 (on the GPU for H.264/HEVC when CUDA is there).
   A frame is kept only if something new appeared in it: the change per region, against the last kept frame, minus
   what that region keeps changing anyway (a mouth that talks, a character that breathes). Every cut is kept, and so
   is the moment the screen settles. The index is cached per video file.
2. **Contact sheets.** The kept frames go on sheets in reading order with the time on top of each one: red for a cut,
   green where the screen settled.
3. **Speech as text.** The model does not hear, so subtitles (`.srt`, `.vtt`, YouTube `.json3`) or a transcript go in
   as timed text.
4. **Rounds instead of turns.** Round 1 sends the whole map in one request; the model answers provisionally, says what
   it saw, and asks for up to 16 windows of up to 8 s. Round 2 sends dense close-ups of those windows (every changed
   frame, time with hundredths) and full-size frames for small text; the model checks its answer against them. It
   stops as soon as the model asks for nothing more.

More in [docs/DESIGN.md](docs/DESIGN.md).

## Which model looks

- **Your agent's own model** (nothing to set up): the agent runs `olho map`, opens the sheets, asks for close-ups
  with `olho window` and `olho frame`, and answers. Any agent that can open an image file can do it.
- **Any model through `olho ask`, `find`, `diary` and `check`**: `--backend auto` uses the first it finds.

| backend | what it uses | how the images go |
|---|---|---|
| `cli` | the Claude Code CLI with your login | inside the request |
| `api` | the Anthropic SDK (`pip install "olho[api]"`, `ant auth login` or `ANTHROPIC_API_KEY`) | inside the request |
| `openai` | any OpenAI-compatible server at `OLHO_BASE_URL` (OpenAI, Gemini, OpenRouter, Ollama, LM Studio, vLLM), key in `OLHO_API_KEY` or `OPENAI_API_KEY`, model in `--model` or `OLHO_MODEL` | inside the request |
| `codex` | the Codex CLI with your login | inside the request |
| `agy` | the Antigravity CLI with your Google plan | files the agent opens |
| `cmd` | any other CLI, by a template: `--cmd "mycli --image {images} --prompt-file {prompt_file}"` (or `OLHO_CMD`) | files, through `{images}` |

The order of `auto`: `OLHO_BACKEND`, `claude`, `ANTHROPIC_API_KEY`, `OLHO_BASE_URL`/`OPENAI_API_KEY`, `codex`, `agy`,
`OLHO_CMD`, the Anthropic SDK. Every call is isolated where the CLI allows it (no tools or a read-only sandbox, none of
your settings, no session saved). Outside Claude, each answer is checked against the expected JSON schema and goes
back once if it does not follow it.

```bash
OLHO_BASE_URL=http://localhost:11434/v1 olho ask demo.mp4 "..." --backend openai --model <a vision model>   # Ollama
OLHO_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai OLHO_API_KEY=<key> olho ask demo.mp4 "..." --backend openai --model <a Gemini model>
olho ask demo.mp4 "..." --backend codex
```

Checked on one 3-minute test video with two questions (4 Dec 2026): Claude Sonnet 5.5 right in 16 s; Gemini through
the Antigravity CLI right in 80-88 s; Antigravity as the agent, following the skill by itself, right; GPT-5.6 terra
within half a second; GPT-6 luna, a small model, right once in five. Use a model that is good with images.

## Commands

No model (your agent reads the images these write):

```bash
olho map    video.mp4                     # the map: contact sheets of the whole video, plus speech.txt
olho window video.mp4 1:10-1:16 2:44-2:52 # a close-up sheet of every changed frame in each range
olho frame  video.mp4 1:12.3 1:15.0       # full-size frames, to read small text
```

With a model:

```bash
olho ask   video.mp4 "question 1; question 2"   # answers with timestamps and confidence
olho find  video.mp4 "every time the score changes" [--start 2:00 --end 5:00]
olho diary video.mp4                            # a visual diary; later questions use it in place of the map
olho check video.mp4 "every time the score changes" [--presence]   # re-check each line up close
```

`find` writes one line per occurrence; its times can be off by up to ~0.8 s. `check` puts a strip of close-up frames
around each line, gives a verdict (is it a defect, or with `--presence`, is it on screen) and reads the exact instant.

Common options: `--backend`, `--cmd`, `--model`, `--effort` (low by default), `--lang` (the language of the
answers; by default the language of the question), `--transcript FILE`, `--cache-dir`, `--workers`, `--json`.

| environment variable | what it does |
|---|---|
| `OLHO_CACHE` | where indexes, sheets and results go (default: the user cache folder) |
| `OLHO_BACKEND` | the backend when `--backend` is `auto` |
| `OLHO_BASE_URL`, `OLHO_API_KEY`, `OLHO_MODEL` | the OpenAI-compatible server, its key and model |
| `OLHO_CMD` | a command template for any other CLI |
| `OLHO_GPU=0` | never try CUDA decoding |
| `OLHO_FFMPEG`, `OLHO_FFPROBE`, `OLHO_CLAUDE_BIN`, `OLHO_CODEX_BIN`, `OLHO_AGY_BIN` | paths of the tools when they are not on PATH |

## Python

```python
import olho

out = olho.ask("video.mp4", "When does the logo first appear?")
for a in out["answers"]:
    print(a["answer"], a["times"], a["confidence"])

found = olho.find("video.mp4", "every goal", backend="codex")
print(found["file"])
```

## Models and cost

With Claude: Sonnet 5.5 by default, Opus 5.5 for `find`, both at low effort: more effort did not get more right once
the right frames were in front of the model. Other backends use their own default model unless `--model` says
otherwise.

Each command prints its cost when the backend reports it (the Claude backends); the others print "cost unknown". With
the `cli` backend on a Claude subscription, the cost shown is the list price and the subscription is what gets spent.
A question about a short video costs a few cents; `find` over the 19-minute video above cost US$0.43 with Opus.

## Limits

- It does not hear: sound, music and sound effects are out. Speech only through a transcript.
- Small text is readable only in a window or a full-size frame, not in the map.
- The model still decides what to report: 87% is not 100%, and `find` can list something that is not there. `check`
  re-reads each line up close.
- Many questions at once cost precision: ten questions about a 25-minute video in one `ask` got 13 of 17 details
  right. Ask a few at a time.

## Development

```bash
uv venv && uv pip install -e ".[dev,api]"
.venv/Scripts/python -m pytest -q      # or .venv/bin/python on macOS/Linux
claude plugin validate ./
```

## License

[MIT](LICENSE). If olho saves you time, a star helps other people find it.
