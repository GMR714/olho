<div align="center">

<img src="docs/media/hero.png" alt="olho: agentic video understanding. 1.6 times more on-screen events found than one frame per second (87% vs 53%, same model). Up to 148 times fewer tokens than sending the frames: a 4-minute video in one or two images. Open source, MIT, plug and play in any agent, any model." width="900">

# olho

### Agentic video understanding. Open source, plug and play.

**Your AI agent doesn't watch video. It samples one frame per second and guesses.** olho shows the model every frame
where something changes, laid out on a few contact sheets with the time on each one, and lets it zoom in on the
moments it wants. Answers come with exact timestamps. Any model, any agent.

</div>

- **1.6x more found:** 87% of the on-screen events in a real 19-minute video, against 53% for one frame per second.
  Same model, same prompt. Fades, flashes and spins: 38 of 44 against 2.
- **Up to 148x fewer tokens than the frames:** a 4-minute video of slides is one image of 1,936 tokens; the 4-minute
  race, where something moves all the time, two images and about 7,500 (38x fewer). One 720p frame per second would be
  240 images and about 287,000.
- **Sees between two samples:** in a 4-minute race, a yellow flag on screen for 0.27 s and a team radio for 0.33 s.
  With the same model, olho read both in 6 of 6 runs; one frame per second, in none.
- **Plug and play:** `npx skills add GMR714/olho` puts it into 70+ coding agents. Claude, GPT, Gemini or a local
  model. MIT.

<div align="center">

[![License: MIT](https://img.shields.io/badge/license-MIT-00ff41?labelColor=000000)](LICENSE)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-00ff41?labelColor=000000)
[![Agent Skill](https://img.shields.io/badge/agent%20skill-npx%20skills%20add%20GMR714%2Folho-00ff41?labelColor=000000)](#use-it-from-your-agent)

<img src="docs/media/launch.gif" alt="The launch film: a car race sampled at one frame per second misses a yellow flag that is on screen for 0.27 s between two samples; olho reads the whole video at 15 frames per second, finds it at 1:34.53 and reads it; then the 87% vs 53% result, the up to 148 times fewer tokens and the install line." width="860">

[Português](README.pt-BR.md)

</div>

## Why

AI agents usually "watch" a video by pulling about one frame per second. That is also the default of
[Gemini's video input](https://ai.google.dev/gemini-api/docs/video-understanding), whose docs warn it "may miss details
in videos with rapid motion or quick scene changes". Whatever happens between two samples does not exist for the model.

olho reads the whole video without AI, at 15 frames per second, and keeps every frame where something new appears.
A 4-minute video fits on one or two sheets, a 19-minute one on about a dozen. The model sees all of it in one request,
asks to see the moments that matter up close, and answers with the instant it read from the frames.

## Results

<img src="docs/media/x_bench.png" alt="olho finds 87% of 125 on-screen events in a real 19-minute animated video, one frame per second 53%. Transitions 38 of 44 against 2 of 44, drawn marks 33 of 38 against 31, framed photos 38 of 43 against 33. Same model, Claude Opus 5.5, same prompt, same contact sheets." width="860">

| same model, same prompt | one frame per second | olho |
|---|---|---|
| a 19-min animated video, 125 events timed from the edit's own project file (Claude Opus 5.5) | 66 found (53%) | **109 found (87%)** |
| the transitions in it (fades, flashes, spins) | 2 of 44 | **38 of 44** |
| [the race](examples/race): ten questions about a 4-min broadcast, three runs (Claude Sonnet 5.5) | 12 of 30 | **19 of 30** |
| a notification on screen for 0.27 s in a 4-min video ([make it yourself](examples/needle/make_needle.py)) | "Not found", 27 s | **2:37.67, text read**, 11 s |

Only the frames differ: one frame per second is olho's own pipeline fed the frame on screen at every half second.
Measured on 5 and 6 Dec 2026 with this version; how, and the tests where olho does worse, in
[docs/BENCHMARKS.md](docs/BENCHMARKS.md).

What it costs to show a model a whole 4-minute video:

| | images | image tokens |
|---|---|---|
| one 720p frame per second | 240 | about 287,000 |
| **olho's map**, slides | **1** | **1,936** |
| **olho's map**, the race (something moves all the time) | **2** | **about 7,500** |

Then the model asks only for the seconds it needs up close.

## The race

<img src="docs/media/x_race.png" alt="Between two samples: in the race, the yellow flag is on screen from 1:34.53 for 0.27 s and the team radio from 3:24.83 for 0.33 s; the one-per-second samples at 1:34.5 and 1:35.5, 3:24.5 and 3:25.5 miss both. olho reads both, with the time." width="860">

[`examples/race`](examples/race) is the test, made for this: a 4-minute aerial broadcast of a fictional race (rendered
from HTML, sources included), ten questions and a key read frame by frame. With Claude Sonnet 5.5, three runs of the
ten questions: olho 19 of 30, one frame per second through the same pipeline 12 of 30. The difference is the moments
between two samples: the yellow flag and the team radio, read in every run by olho and never by one frame per second.
olho showed more frames, so it cost 40% more (US$0.08 a question, list price) and took about as long (25 s).

Where olho loses: the same ten questions to Gemini's smallest model, `gemini-3.5-flash-lite`, three runs. Gemini
reading the video file itself got 15 of 30, in about 2 s an answer; olho on the same model got 6 of 30 with a third of
the tokens. The race never stops moving, so its map has 704 small thumbnails, and a small model that sees every image
at a fixed size cannot find a banner of a few pixels in them. Use a model that is good with images; making small
overlays stand out in the map is the next thing to fix. [The numbers](docs/BENCHMARKS.md#the-race).

## Try it

You need Python 3.10+ and [FFmpeg](https://ffmpeg.org/download.html) on PATH (`winget install Gyan.FFmpeg`,
`brew install ffmpeg`, `sudo apt install ffmpeg`).

```bash
uv tool install git+https://github.com/GMR714/olho      # or pipx install, or pip install
olho ask video.mp4 "When does the logo first appear?"
```

A real run, on the race:

```
$ olho ask race.mp4 "A yellow flag is shown for an instant. When, and in which sector?"
  round 1: 7 s, US$0.006, asked for 1 window(s) and 1 frame(s)
  round 2: 9 s, US$0.019, asked for 1 window(s) and 1 frame(s)
  round 3: 7 s, US$0.015, asked for 0 window(s) and 0 frame(s)
- A yellow flag is shown for an instant. When, and in which sector?
  The yellow flag appears at about 1:34.53, in Sector 2.  [1:34.53] confidence high
3 round(s), 23.4 s, US$0.039; sheets in …/olho/cache/renders_race_…/ask_20261206_045812_…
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
within half a second; GPT-6 luna, a small model, right once in five. Use a model that is good with images: on the race,
Gemini's smallest model got 6 of 30 through olho.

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
A question about a short video costs a few cents; `find` over the 19-minute video above cost US$0.43 with Opus. olho
is not the fastest way to an answer: it shows the model more frames than one per second, and asks twice.

## Limits

- It does not hear: sound, music and sound effects are out. Speech only through a transcript.
- Small text is readable only in a window or a full-size frame, not in the map.
- Small overlays over footage that never stops moving are hard to spot in the map. In the race, olho on Claude read
  the speed-trap readout once in three runs and the race-control notice never; the drone, never (the index did not
  keep it).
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
