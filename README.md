# olho

**Let an AI agent watch a whole video.** olho ("eye" in Portuguese) indexes a video without AI, lays the frames that
matter out as contact sheets with a timestamp on each one, and shows them to a model in rounds: the whole video first,
then the moments it asks to see up close. It answers with exact timestamps.

It does not care what you use: any agent (Claude Code, Codex, opencode, Gemini CLI, Antigravity, Cursor, and the rest
that read skills) and any model (Claude, GPT, Gemini, or an open model on Ollama). Your agent can look at the sheets
itself with nothing to configure, or olho can run the rounds with whatever model it finds installed.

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

The same question with other models and agents (the right answer: the note at 1:12.00, cyan; the stamp at 1:15.00 in
the 15-fps index, first visible fading in at 1:14.93 in the 30-fps video):

| who looks | how | answer | time |
|---|---|---|---|
| Claude Sonnet 5.5 | `olho ask` (`cli`) | right | 16 s |
| Claude Code with the plugin, question in Portuguese | it picked the skill and ran `olho ask` | right, note text read | 5 turns |
| Gemini (Antigravity's default model) | `olho ask --backend agy` | right | 80-88 s |
| Antigravity as the agent, skill from `npx skills add` | it ran `olho map`, opened the sheets, `olho window`, `olho frame` | right, stamp at 1:14.93 | 169 s |
| GPT-5.6 terra | `olho ask --backend codex --model gpt-5.6-terra` | close: note at 1:12.47, stamp at 1:14.87 | 55 s |
| GPT-6 luna (Codex's default on a ChatGPT plan, a small model) | `olho ask --backend codex` | right once, 0.8 s late once, **wrong** three times | 18-50 s |

What went wrong with GPT: the images arrive whole and in order, and both models read the times on a sheet right. The
first version failed because the model anchored on the first blue note it saw (at 0:25.8, a different note) and kept
it after the close-up showed other text. Since then every answer says what the frames show at that instant, the next
round checks it against the close-ups and looks at other candidates, and asking again for a window already seen brings
the whole map back. With that, the larger GPT got within half a second. The small one still ties events to the wrong
timestamp on the dense map (the stamp at 1:20.4) and says it reads text that is not there: use a stronger model.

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

## Use it from your agent

The skill (`skills/olho/SKILL.md`, in the open Agent Skills format) teaches the agent when to use each command and how
to read the sheets. Install it into every agent you have with:

```bash
npx skills add GMR714/olho
```

It detects the agents installed (Claude Code, Codex, opencode, Gemini CLI, Antigravity, Cursor, Hermes and about 40
more); add `-g` to install for your user instead of the current project. Terminal managers such as herdr just run
those agents, so the skill works inside them too. opencode, for one, reads `.agents/skills/` and `.claude/skills/` by
itself and its `read` tool hands PNG and JPEG files to the model as images, so it works with whatever model you picked
there, as long as that model accepts images. For Claude Code there is also the plugin:
`/plugin install olho --marketplace GMR714/olho`. An agent without skills can follow the same text: paste
`skills/olho/SKILL.md` into its instructions file (`AGENTS.md`, `GEMINI.md`, ...).

Then ask about a video ("what happens at 3:00 in demo.mp4?", "list every time the score changes in match.mp4").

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
back once if it does not follow it. Examples:

```bash
OLHO_BASE_URL=http://localhost:11434/v1 olho ask demo.mp4 "..." --backend openai --model <a vision model>   # Ollama
OLHO_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai OLHO_API_KEY=<key> olho ask demo.mp4 "..." --backend openai --model <a Gemini model>
olho ask demo.mp4 "..." --backend codex
```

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

With Claude: Sonnet 5.5 by default, Opus 5.5 for `find` (it was measured to need it), both at low effort: more effort
did not get more right once the right frames were in front of the model. Other backends use their own default model
unless `--model` says otherwise. The accuracy numbers above were measured with Claude; other models were checked on
the example below, not measured on the full sets.

Each command prints its cost when the backend reports it (the Claude backends); the others print "cost unknown". With
the `cli` backend on a Claude subscription, the cost shown is the list price and the subscription is what gets spent.
The `api` backend turns on the API's server-side fallback, so a request the model declines is re-run on a fallback
model.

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
