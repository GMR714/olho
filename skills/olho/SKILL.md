---
name: olho
description: Watch and analyze a video file with the olho CLI instead of opening frames one by one. Use when asked to watch, review, summarize or answer questions about a video (a render, a screen recording, a YouTube download, a lecture, a game clip) - "what happens at 3:00", "when does X appear", "list every Y", "find the defects", "is Z on screen", "read the text on screen".
---

# olho: watch a whole video

olho indexes a video without AI (it keeps only the frames that bring something new, plus cuts and the moment the
screen settles) and lays the frames out as contact sheets, with the timestamp printed on each frame. You see the whole
video in a few images, then zoom in where it matters. Never extract and open frames one by one: it misses about a
third of what happens and costs several times more.

## Before the first command

Check that the tool is there: `olho --version`. If it is not:

- `uv tool install git+https://github.com/GMR714/olho` (or `pipx install git+https://github.com/GMR714/olho`,
  or `pip install git+https://github.com/GMR714/olho`);
- FFmpeg must be on PATH (`ffmpeg -version`). On Windows: `winget install Gyan.FFmpeg`; on macOS: `brew install
  ffmpeg`; on Debian/Ubuntu: `sudo apt install ffmpeg`.

The model does not hear. If the user has subtitles or a transcript, put them next to the video with the same name
(`talk.mp4` and `talk.en.srt`) or pass `--transcript FILE` (`.srt`, `.vtt`, YouTube `.json3`, or a JSON word list such
as Whisper's). For a YouTube video, `yt-dlp --write-auto-subs --sub-format json3` gets timed words.

## Pick the command

| the user wants | run | measured |
|---|---|---|
| a question answered, with timestamps | `olho ask VIDEO "question 1; question 2"` | 2 questions, 3-min video: 2 rounds, 15 s, US$0.06-0.11; 17 questions, 25-min video: 29 s, US$0.31 |
| every occurrence of something | `olho find VIDEO "what"` | one call per ~150 s of video |
| a running description of the whole video | `olho diary VIDEO` | one call per ~60 s; a 19-min video read in chunks: US$0.16 (Sonnet), US$0.30 (Opus) |
| to confirm a list of findings up close | `olho check VIDEO LIST` (`--presence` if the list is not of defects) | one call per 14 items |
| to look with your own eyes | `olho map VIDEO`, then `olho window` / `olho frame` | no model call; index and map of a 3-min video: 12 s |

Prices are list prices at low effort; on a Claude subscription the CLI backend spends the subscription instead. Every
command prints what it cost.

### Questions: `olho ask`

Put every question in one call (separate them with `;` or new lines): the first round reads the map once for all of
them. It prints each answer with its timestamps and confidence, and the folder with the sheets it used. Round 1 sees
the whole map and asks for windows; round 2+ sees those windows up close and corrects itself. If `olho diary` was run
before, the questions use the diary in place of the map (`--no-diary` to force the map).

### Lists: `olho find` then `olho check`

`olho find VIDEO "every time the score changes"` writes one line per occurrence (`m:ss.d what`) to a `.txt` and a
`.json` in the cache folder. Times there can be off by up to ~0.8 s. To confirm each line and read the exact instant,
run `olho check VIDEO "every time the score changes"` (the same words, or the path of the `.json`). For defect hunting
(`olho find VIDEO "visual defects: cut text, covered faces, glitches"`), `check` keeps only the confirmed ones, worst
first. For lists that are not defects (moves in a fight, appearances of a character), add `--presence`.
`--start` and `--end` (seconds or m:ss) limit `find` to a range and write a separate list.

### Looking yourself: `olho map`, `olho window`, `olho frame`

When you need to see the video yourself (to judge style, compare with a reference, or answer something the rounds got
wrong):

1. `olho map VIDEO` prints the paths of the map sheets and of `speech.txt`. Read the sheets with your image tool.
   Thumbnails are in reading order (left to right, top to bottom), each with its time on top. Between two neighbors
   the screen stayed as in the first one. A red time is a cut (the whole image changed); a green time means the screen
   settled there.
2. `olho window VIDEO 1:12 1:19` writes a close-up sheet (320x180 per frame, time with hundredths) of every changed
   frame in that range, plus the state it opens on. Keep windows short (up to ~8 s) to read motion and exact instants.
3. `olho frame VIDEO 1:15.3` writes one full-size frame, to read small text.

The first command on a video builds the index (a few seconds per minute of video, faster on an NVIDIA GPU) and caches
it; later commands reuse it.

## Options that matter

- `--backend cli|api|auto`: `cli` runs Claude Code (`claude -p`) with the user's login; `api` uses the Anthropic SDK
  (`pip install "olho[api]"`, `ANTHROPIC_API_KEY` or `ant auth login`). `auto` picks `cli` when `claude` is installed.
- `--model`: Sonnet 5.5 by default (Opus 5.5 for `find`, which was measured to need it).
- `--lang Portuguese`: the language of the answers (default: the language of the question; English for the diary).
- `--json`: the whole result as JSON, for scripts.
- `--cache-dir` or `OLHO_CACHE`: where indexes, sheets and results go.

## Report back

Give the user the answer with its timestamps (`1:15.3`), say the confidence when it is not high, and give the paths of
the sheets or lists you relied on so they can check. If a window shows something different from the answer, trust the
window and say so. olho cannot hear music or sound effects: say so if the question depends on them.
