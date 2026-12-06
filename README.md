<div align="center">

<img src="docs/media/hero.png" alt="olho: agentic video understanding. 1.6 times more on-screen events found than one frame per second (87% vs 53%, same model). Up to 148 times fewer tokens than sending the frames: 4 minutes of slides in one image, 4 minutes of a busy action film in three. Open source, MIT, plug and play in any agent, any model." width="900">

# olho

### Agentic video understanding. Open source, plug and play.

**Your AI agent doesn't watch video. It samples one frame per second and guesses.** olho shows the model every frame
where something changes, laid out on a few contact sheets with the time on each one, and lets it zoom in on the
moments it wants. Answers come with exact timestamps. Any model, any agent.

</div>

- **1.6x more found:** 87% of the on-screen events in a real 19-minute video, against 53% for one frame per second.
  Same model, same prompt. Fades, flashes and spins: 38 of 44 against 2.
- **Up to 148x fewer tokens than the frames:** 4 minutes of slides fit in one image of 1,936 tokens (148x fewer than
  one 720p frame per second); 4 minutes of a busy action film in three images, 11,352 tokens (20x fewer).
- **Fast video:** four minutes of Tears of Steel, gunfire and lasers and a cut every few seconds. The moments on
  screen for half a second or less (a laser streak for 0.08 s, a close-up for 0.5 s): olho 12 of 12, one
  frame per second 4 of 12. Same model.
- **Ask about motion, intent, screens and style:** which way a soldier goes down a rope and how he shoots, what a
  console answers when a button is pressed, how a man turns into a hologram, step by step. [Use cases](#use-cases).
- **Plug and play:** `npx skills add GMR714/olho` puts it into 70+ coding agents. Claude, GPT, Gemini or a local
  model. MIT.

<div align="center">

[![License: MIT](https://img.shields.io/badge/license-MIT-00ff41?labelColor=000000)](LICENSE)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-00ff41?labelColor=000000)
[![Agent Skill](https://img.shields.io/badge/agent%20skill-npx%20skills%20add%20GMR714%2Folho-00ff41?labelColor=000000)](#use-it-from-your-agent)

<img src="docs/media/launch.gif" alt="The launch film, short: an action film sampled at one frame per second misses a laser streak that is on screen for 0.08 s between two samples; olho reads the whole film at 15 frames per second, finds it at 2:27.80 and shows it; questions about motion, intent, screens and style with their real answers; then agentic video understanding, 1.6 times more found, up to 148 times fewer tokens, and the install line." width="860">

[Português](README.pt-BR.md)

</div>

## Why

AI agents usually "watch" a video by pulling about one frame per second. That is also the default of
[Gemini's video input](https://ai.google.dev/gemini-api/docs/video-understanding), whose docs warn it "may miss details
in videos with rapid motion or quick scene changes". Whatever happens between two samples does not exist for the model.

olho reads the whole video without AI, at 15 frames per second, and keeps every frame where something new appears.
Four minutes of slides fit on one sheet, four minutes of an action film on three, a 19-minute video on about a dozen.
The model sees all of it in one request, asks to see the moments that matter up close, and answers with the instant it
read from the frames.

## Fast video

<img src="docs/media/x_film.png" alt="Between two samples, in the film: a laser streak on screen from 2:27.79 for 0.08 s, between the one-per-second samples at 2:27.5 and 2:28.5, and a close-up of a hand flipping a rifle's switch from 2:16.96 for 0.5 s, between 2:16.5 and 2:17.5. One frame per second: not there. olho: 2:27.80, a laser streak hits the robot; 2:17.00, his hand flips the rifle's switch. Footage: Tears of Steel, (CC) Blender Foundation." width="860">

[`examples/film`](examples/film) is the test: four minutes of [Tears of Steel](https://mango.blender.org), the Blender
Foundation's open film, from a memory rebuilt on a canal bridge to soldiers fighting robots in a church. Twelve
questions, each one checked frame by frame, asked three times with Claude Sonnet 5.5: olho against one frame per
second through the same pipeline.

| kind of question (three runs each) | one frame per second | olho |
|---|---|---|
| brief moments: a rifle shot, a laser streak, a shock wave (2 frames each), a close-up of 0.5 s | 4 of 12 | **12 of 12** |
| people: what comes over a railing, what a soldier gets ready to do, how he goes down a rope | 9 of 9 | **9 of 9** |
| machines and screens: a console that answers ERROR, lights going out, a counter reaching 100% | 9 of 9 | **9 of 9** |
| visual style: the hologram effect, the palette of each place | 3 of 6 | **4 of 6** |
| **all twelve** | **25 of 36** | **34 of 36** |

On what one frame per second sees as well, the people, the screens and the hologram, both got everything right.
The difference is the moments between two samples. olho saw the laser streak, the shock wave, the tracer that hits
the tower and the half-second close-up in every run, with the time. One frame per second got 4 of the 12: three by
placing the shot between two frames it had ("He fires between the 1:31.5 shot of him aiming and the cut to the tower
at 1:32.5, roughly 1:32") and one by guessing a blast it said it could not see. The palette question went wrong for
both: they described only the bridge (the one olho answer the scorer counted owes it to a magenta overlay and warm
skin tones). Read by hand, 33 against 24. olho showed more frames, so it cost 60% more (US$0.067 a question, list
price) and took about as long (24 s against 22 s).

## Use cases

Real answers from that test: olho with Claude Sonnet 5.5, the first of the three runs, word for word. Every answer of
every run is in [`examples/film/results`](examples/film/results).

**Motion.** *A soldier on a rope in front of the church organ fires his rifle. Is he going up or down the rope, and
with how many hands does he shoot?*

> He is sliding down the rope and shoots with one hand (his other hand grips the rope overhead). `[2:25.40, 2:26.20, 2:26.73]`

**Intent.** *On another balcony, from about 2:15 to 2:20, a soldier in a dark coat handles his rifle. What is he doing
with it, and what is he getting ready to do?*

> He is adjusting the rifle's controls: he flips or checks switches and indicator lights on the weapon's side, then
> fits or attaches a small round part or cylinder to it. He is arming the weapon to fire down at the targets in the
> hall below. `[2:15.67, 2:17.00, 2:18.33, 2:19.27]`

**Machines and screens.** *In the lab, a hand presses a big green button on a console, twice. What is written on the
button, and what does the console show after the second press? When does it change?*

> The button reads "PLAYBACK". After the second press the green panels turn red and show "ERROR!!!". The change begins
> at about 0:32.20 (first red ERROR!!! frame), after the second press starting around 0:31.53.

The panel starts turning red at 0:32.50 and is fully red at 0:32.83.

**Visual style.** *On the canal bridge, around 1:09, one of the two men stops being a person. Describe what happens to
the image, step by step, and what is standing there once it settles.*

> [...] (1) at 1:09.13 both are normal. (2) At 1:09.40 the right figure turns into a blue wireframe outline. (3) At
> 1:09.60-1:09.87 that outline spreads into translucent, low-poly polygonal shards that look like glassy wings [...]
> (4) At 1:10.00-1:10.27 the image washes out into a pale white-blue haze. (5) At 1:10.40-1:10.53 it becomes cyan
> glitch streaks, a digital smear. (6) At 1:10.67 the cyan fades and a machine appears. Once it settles (1:10.80
> onward) a huge dark metal robot with cables, hoses and pink graffiti stands where the person was.

The wireframe starts at 1:09.38, the cyan wave runs 1:10.46-1:10.71 and the robot is there from 1:10.71.

**A moment of half a second.** *In the middle of that balcony scene a close-up lasts only an instant. What does it
show, and when?*

> A close-up of the man's hand working the controls of a black mechanical gun or device, with a red indicator light, a
> green light and a small toggle switch. It lasts from about 2:17.00 to 2:17.40, before the shot returns to his face at
> 2:17.53.

On screen from 2:16.96 to 2:17.46. One frame per second, with the same model, described another shot.

Outside this test, in the project olho was built in, the same commands take an edit apart (every cut, fade, flash and
drawn mark with its instant: the 19-minute test below) and check a render for defects before it ships (`olho check`).

## Results

<img src="docs/media/x_bench.png" alt="olho finds 87% of 125 on-screen events in a real 19-minute animated video, one frame per second 53%. Transitions 38 of 44 against 2 of 44, drawn marks 33 of 38 against 31, framed photos 38 of 43 against 33. Same model, Claude Opus 5.5, same prompt, same contact sheets." width="860">

| same model, same prompt | one frame per second | olho |
|---|---|---|
| a 19-min animated video, 125 events timed from the edit's own project file (Claude Opus 5.5) | 66 found (53%) | **109 found (87%)** |
| the transitions in it (fades, flashes, spins) | 2 of 44 | **38 of 44** |
| [the film](examples/film): twelve questions about 4 busy minutes, three runs (Claude Sonnet 5.5) | 25 of 36 | **34 of 36** |
| [the race](examples/race): ten questions about a 4-min broadcast made for the test, three runs (Claude Sonnet 5.5) | 12 of 30 | **19 of 30** |
| a notification on screen for 0.27 s in a 4-min video ([make it yourself](examples/needle/make_needle.py)) | "Not found", 27 s | **2:37.67, text read**, 11 s |

Only the frames differ: one frame per second is olho's own pipeline fed the frame on screen at every half second.
Measured on 5 and 6 Dec 2026 with this version; how, and the tests where olho does worse, in
[docs/BENCHMARKS.md](docs/BENCHMARKS.md).

What it costs to show a model a whole 4-minute video:

| | images | image tokens |
|---|---|---|
| one frame per second, 720p | 240 | about 287,000 (221,720 for the film's 2.4:1 frames) |
| **olho's map**, slides | **1** | **1,936** (148x fewer) |
| **olho's map**, the race (something moves all the time) | **2** | **about 7,500** (38x fewer) |
| **olho's map**, the film (a cut every few seconds) | **3** | **11,352** (20x fewer) |

Then the model asks only for the seconds it needs up close.

Where olho does worse: it shows the model more frames, so with the same model it costs more per question (about 40-70%
more, list price) and takes about as long. And on the race, Gemini's smallest model reading the video file itself got
15 of 30 against olho's 6 of 30 on that same model: the race never stops moving, its map has 704 small thumbnails, and
a small model that sees every image at a fixed size cannot find a banner of a few pixels in them. Use a model that is
good with images. [The numbers](docs/BENCHMARKS.md).

## Try it

You need Python 3.10+ and [FFmpeg](https://ffmpeg.org/download.html) on PATH (`winget install Gyan.FFmpeg`,
`brew install ffmpeg`, `sudo apt install ffmpeg`).

```bash
uv tool install git+https://github.com/GMR714/olho      # or pipx install, or pip install
olho ask video.mp4 "When does the logo first appear?"
```

A real run, on the film:

```
$ olho ask tears_busy.mp4 "A big grey robot climbs up between the carved golden pillars. What hits it, and when?"
  round 1: 8 s, US$0.055, asked for 3 window(s) and 2 frame(s)
  round 2: 8 s, US$0.060, asked for 0 window(s) and 0 frame(s)
- A big grey robot climbs up between the carved golden pillars. What hits it, and when?
  A thin bright golden beam/streak (a shot fired by the man on the rope who is shooting a rifle) hits the climbing
  grey robot. It first appears at about 2:27.80 and a second beam streak is seen at about 2:28.33. The robot then
  tumbles and falls, crashing to the floor by about 2:29.5.  [2:27.80, 2:28.33] confidence medium
2 round(s), 15.7 s, US$0.115; sheets in …/olho/cache/olho-busy_tears_busy_…/ask_20261206_113124_…
```

The streak is on screen from 2:27.79 for two frames (0.08 s), and again at 2:28.04, 2:28.33 and 2:28.58.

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
  right. Ask a few at a time. A question in parts can come back with one part: on the film, "the palette of each of
  three places" came back with the bridge only, with olho and with one frame per second alike.

## Development

```bash
uv venv && uv pip install -e ".[dev,api]"
.venv/Scripts/python -m pytest -q      # or .venv/bin/python on macOS/Linux
claude plugin validate ./
```

## License

[MIT](LICENSE). If olho saves you time, a star helps other people find it.
