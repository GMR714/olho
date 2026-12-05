# Design

olho ("eye" in Portuguese) lets an AI agent watch a whole video. It was built inside a video-editing project
(December 2026) and extracted into this repository so anyone can use it.

## The problem

The default way an agent "watches" a video is one frame per second, one image per tool call. On a 19-minute video
that showed 68% of what happens; on a heavily edited 64-second clip it caught 48% of the edits. Answering 17
questions about a 25-minute video took 92 turns, 373 s and US$0.82.

## The idea

1. **Index without AI.** Decode the whole video at 15 fps, 320x180 (on the GPU for H.264/HEVC when CUDA is there).
   Keep only the frames that bring something new: the change per region (12x9 grid), in color, against the last kept
   frame, minus what that region has been changing routinely (a mouth that talks, a character that breathes). Also keep
   every cut, the moment the screen settles, and a pulse every 3 s of stillness. One index per video file, cached.
2. **Contact sheets.** The kept frames as thumbnails in reading order with the timestamp on top of each (red = cut,
   green = the screen settled). The whole video fits in a few sheets (112x63 thumbnails, 22x16 per sheet, at most
   5 frames per second on a 10 s average, keeping cuts, settles and the biggest changes).
3. **Speech as text.** The model does not hear. Subtitles next to the video (`.srt`, `.vtt`, YouTube `.json3`) or a
   transcript given with `--transcript` go in as text with timestamps.
4. **Rounds, not turns.** Round 1 sends the whole map in one request and asks for a provisional answer plus the windows
   it wants to see up close. Round 2 sends those windows (dense 320x180 sheets of every changed frame) and full-size
   frames to read small text. It stops when the model asks for nothing more. Images go inside the request, so there is
   no tool turn per image.

Measured in the original project:

| task | before | with olho |
|---|---|---|
| 19-min video, 125 labeled events | 1 fps: 68%, US$0.16, 34 s | 97%, US$0.16, 33 s (Opus: 99%, US$0.30) |
| 17 questions on a 25-min video | frame by frame: 92 turns, 373 s, US$0.82 | 2 calls, 29 s, US$0.31, same 17 right |
| edits in a 64-s heavily edited clip (122 effects) | 1 fps: 48%, US$0.40, 93 s | 94-96%, US$0.16, 21 s |

Those numbers were measured with the original Portuguese prompts. This repository translates the prompts to English
and answers in the language of the question.

## Shape of the package

Three ways to use the same core:

- **CLI and Python library** (`olho/`). Commands that need no AI (`map`, `window`, `frame`) work with any multimodal
  agent: it runs them and looks at the sheets itself. Commands that run the rounds (`ask`, `find`, `diary`, `check`)
  call Claude.
- **Two ways to call Claude** (`olho/backends.py`):
  - `cli`: the Claude Code CLI (`claude -p`), with the user's Claude Code login (subscription or key). Isolated: no
    tools, one request, no user settings, no CLAUDE.md, no session saved.
  - `api`: the Anthropic Python SDK (`pip install "olho[api]"`), with `ANTHROPIC_API_KEY` or an `ant auth login`
    profile. Structured output by JSON schema, streaming, the system prompt cached across rounds, and the server-side
    refusal fallback on.
  - `auto` (default): `cli` when `claude` is on PATH, else `api`.
- **Claude Code plugin** (`.claude-plugin/`, `skills/olho/SKILL.md`). The repository is its own marketplace. The skill
  teaches the agent when to use each command and how to read the sheets.

## Any agent, any model

olho must not depend on what the person uses. Two choices are independent:

1. **Who drives: any agent.** `skills/olho/SKILL.md` follows the open Agent Skills format. `npx skills add GMR714/olho`
   installs it into the agents the person has (Claude Code, Codex, opencode, Gemini CLI, Antigravity, Cursor, Hermes and
   40-odd more); terminal managers such as herdr just run those agents. The main flow in the skill needs no model
   setup at all: the agent runs `olho map`, reads the sheets with its own image tool, asks for close-ups with
   `olho window` (several ranges in one call, like the rounds) and `olho frame`, and answers with its own model.
2. **Who looks in `ask`, `find`, `diary` and `check`: any model.** `--backend auto` picks what is installed, in this
   order: `OLHO_BACKEND`; the Claude Code CLI; `ANTHROPIC_API_KEY`; `OLHO_BASE_URL` or `OPENAI_API_KEY`; the Codex CLI;
   the Antigravity CLI (`agy`); `OLHO_CMD`; the Anthropic SDK with an `ant auth login` profile.

| backend | how the images go | structured output |
|---|---|---|
| `cli` (`claude -p`) | inside the request (`stream-json`) | `--json-schema` |
| `api` (Anthropic SDK) | inside the request | `output_config.format` |
| `openai` (any OpenAI-compatible server: OpenAI, Gemini, OpenRouter, Ollama, LM Studio, vLLM) | inside the request, as data URLs | `response_format`; if the server refuses it, the schema goes in the prompt and the answer is checked |
| `codex` (`codex exec`, the user's ChatGPT or API login) | inside the request (`--image`) | `--output-schema` |
| `agy` (Antigravity CLI, the user's Google plan) | files in an empty folder, opened by the agent | `--json-schema` |
| `cmd` (`OLHO_CMD`, any other CLI) | files, passed by the template (`{images}`) | the schema goes in the prompt and the answer is checked |

Every answer is checked against the schema; one that fails goes back once with the error. Without a model given,
Claude backends use Sonnet 5.5 (Opus 5.5 for `find`) and the others use their own default model. The cost is known only
for the Claude backends; the others print it as unknown.

The agent CLIs run isolated where they allow it: an empty working folder, read-only sandbox (`codex`), no user
config (`codex --ignore-user-config`, `claude --setting-sources ""`), no session saved.

What other models taught the `ask` rounds (one test video, the same two questions, December 2026):

| what went wrong | what changed |
|---|---|
| A GPT model took the first blue note it saw for the one asked about and kept it after the close-up showed other text | every answer has `seen` (what the frames show at that instant); the next round checks it against the close-ups and asks for other candidates when it does not match |
| The same model asked for the same windows round after round | a window already seen is not drawn again; the whole map comes back with a note to look somewhere else |
| With Portuguese speech and Portuguese text on screen, Claude answered an English question in Portuguese and translated the question itself (13 runs of 14), even when told not to | the model first copies the question verbatim and names its language in English, then answers in it (3 of 3 in English) |
| Two questions started in the same second wrote over each other's sheets | each question gets its own folder |
| Every sheet was shrunk to 1568 px (the limit of older models) and the thin arrows vanished from the 160x90 thumbnails: 76% of the 125 events of a 19-min video found | sheets go whole up to 2576 px and 3.75 MP, the limit of current Claude models: 87% |

## Decisions

| decision | why |
|---|---|
| Default model: Sonnet 5.5 for `ask`, `diary` and `check`; Opus 5.5 for `find` | measured in the original project |
| Low effort by default | higher effort did not get more right once the right frames were in front of the model |
| 2 calls at a time for chunked commands | the machine it was built on had little RAM; `--workers` changes it |
| Cache in the user cache folder (`OLHO_CACHE` or `--cache-dir` to change) | the index is reused by every command and every question |
| ffmpeg and ffprobe from PATH | what any user has |
| The edit-reading command of the original (`efeitos`) is left out | it depends on code of the original project |
| No AI judge picks between answers | the rounds converge on the frames; the user checks the timestamps |

## Limits

- It does not hear: sound, music and sound effects are out. Speech only through the transcript.
- Small text is readable only in a window or a full-size frame, not in the map.
- The accuracy numbers come from two channels (an animated explainer channel and one heavily edited YouTube video).
