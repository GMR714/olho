---
name: olho
description: Watch and analyze a video file with the olho CLI instead of opening frames one by one. Use when asked to watch, review, summarize or answer questions about a video (a render, a screen recording, a YouTube download, a lecture, a game clip) - "what happens at 3:00", "when does X appear", "list every Y", "find the defects", "is Z on screen", "read the text on screen".
---

# olho: watch a whole video

olho indexes a video without AI (it keeps only the frames that bring something new, plus every cut and the moment the
screen settles) and lays the frames out as contact sheets, with the timestamp printed on each frame. You see the whole
video in a few images, then zoom in where it matters. Never extract and open frames one by one: it misses about a
third of what happens and costs several times more.

It works with any agent and any model. You can look at the sheets yourself (nothing to configure), or hand the
question to a model with `olho ask` (it finds one installed).

## Before the first command

Check that the tool is there: `olho --version`. If it is not, install it (ask the user first if your rules say so):

- `uv tool install git+https://github.com/GMR714/olho` (or `pipx install git+https://github.com/GMR714/olho`, or
  `pip install git+https://github.com/GMR714/olho`);
- FFmpeg must be on PATH (`ffmpeg -version`): `winget install Gyan.FFmpeg`, `brew install ffmpeg` or
  `sudo apt install ffmpeg`.

The model does not hear. If there are subtitles or a transcript, put them next to the video with the same name
(`talk.mp4` and `talk.en.srt`) or pass `--transcript FILE` (`.srt`, `.vtt`, YouTube `.json3`, or a JSON word list such
as Whisper's). For a YouTube video, `yt-dlp --write-auto-subs --sub-format json3` gets timed words.

## Way 1: look yourself (any agent that can open an image file)

1. `olho map VIDEO` prints the paths of the map sheets and of `speech.txt` (the speech with timestamps). Open every
   sheet with your image tool, and read `speech.txt`.
   - Thumbnails are in reading order (left to right, top to bottom), each with its time on top (`m:ss.d`).
   - Between two neighbors the screen stayed as in the first one.
   - A red time is a cut (the whole image changed); a green time means the screen settled there.
   - Small text and detail cannot be read on the map.
2. Decide which moments settle the answer, then ask for all of them in one command:
   `olho window VIDEO 1:10-1:16 2:44-2:52`. Each range becomes a close-up sheet (320x180 per frame, time with
   hundredths) of every frame that changed, plus the state it opens on. Keep ranges up to ~8 s, with 2 s before and
   3 s after the moment. If you do not know where something is, ask for more than one candidate.
3. To read small text, get full-size frames: `olho frame VIDEO 1:12.3 1:15.0`.
4. Answer from the close-ups, not from the map: the close-up wins when they disagree. The start of an event is the
   first frame where it appears. Stop when every answer is settled by what you saw.

The first command on a video builds the index (about 12 s for a 3-minute video) and caches it; later commands reuse
it.

## Way 2: hand it to a model

When the video is long, there are many questions, you need a full list of occurrences, or you cannot open images,
let olho run the rounds with a model. It sends the map, then the windows the model asks for, and answers with
timestamps:

| the user wants | run |
|---|---|
| questions answered, with timestamps | `olho ask VIDEO "question 1; question 2"` |
| every occurrence of something | `olho find VIDEO "what" [--start 2:00 --end 5:00]` |
| a running description of the whole video | `olho diary VIDEO` (later questions use it in place of the map) |
| to confirm a list up close, with exact instants | `olho check VIDEO LIST` (`--presence` if it is not a list of defects) |

Put every question in one `ask` (the map is read once for all of them). `find` times can be off by up to ~0.8 s;
`check` reads the exact instant. Measured with Claude Sonnet 5.5: 2 questions on a 3-minute video in 2 rounds, 15 s,
US$0.06-0.11; 17 questions on a 25-minute video in 29 s, US$0.31.

`--backend auto` finds a model in this order: `OLHO_BACKEND`; the Claude Code CLI (`claude`); `ANTHROPIC_API_KEY`;
`OLHO_BASE_URL` or `OPENAI_API_KEY` (any OpenAI-compatible server: OpenAI, Gemini, OpenRouter, Ollama, LM Studio,
vLLM); the Codex CLI (`codex`); the Antigravity CLI (`agy`); `OLHO_CMD`. Any other CLI works through a template:
`--cmd "mycli --image {images} --prompt-file {prompt_file}"` (without `{prompt_file}` the prompt goes on stdin; the
CLI must print the JSON answer). `--model` picks the model (`--backend openai` needs one, or `OLHO_MODEL`); without it,
Claude backends use Sonnet 5.5 (Opus 5.5 for `find`) and the others their own default. `--lang Portuguese` sets the
language of the answers (by default, the language of the question). `--json` prints the whole result.

If no backend is found, use Way 1.

## Report back

Give the user the answer with its timestamps (`1:15.3`), say the confidence when it is not high, and give the paths of
the sheets or lists you relied on so they can check. If a close-up shows something different from the answer, trust
the close-up and say so. olho cannot hear music or sound effects: say so if the question depends on them.
