# How the numbers were measured

Everything in the first table of the README was measured on 5 Dec 2026 with this version of olho (0.1, commit
`6362b9e` and later). The two older numbers come from the project olho was built in and are marked as such.

## 125 events in a 19-minute video

- **Video:** a 19-minute animated video (characters cut out over painted backgrounds, narrated), made by an automated
  editor. It is not in this repository.
- **Answer key:** the edit's own project file, not a person. It lists every drawn mark (circle, arrow, strike or X,
  underline: 38), every transition that is not a hard cut (19 fades, 24 flashes, 1 spin: 44) and every photo that comes
  in inside a frame (43), each with the instant it starts. 125 events.
- **Request:** one `find` over the whole video, in 150-s pieces, 2 at a time, with this text:

  > these three kinds of event; start each description with its kind in capitals. MARK = a graphic mark drawn over the
  > picture to point at something: a circle around something, an arrow, an X or a strike over something, or an
  > underline (not an aura, beam, hit, speech balloon or frame). FADE, FLASH or SPIN = a scene change that is not a
  > hard cut: FADE when one image blends into the next or through black, FLASH when the screen flashes bright (white
  > or a color) for an instant, SPIN when the image spins or blurs spinning. PHOTO = a picture inside a visible frame
  > over the scene (a polaroid with a white border, a TV screen, a bordered photo); each entrance counts once.

- **Model:** Claude Opus 5.5 at low effort (the `find` default), through the `cli` backend.
- **One frame per second:** the same code, the same request, the same model and the same 160x90 sheets, but the index
  replaced by one frame per second (the frame on screen at every half second: 0.5, 1.5, 2.5 ...). Only the frames differ.
- **Scoring:** a line counts if it is of the right class (and, for a transition, the right kind) and within 1 s of an
  event of the key; each line matches one event at most. Lines that match nothing are counted as extra.

| | olho | one frame per second |
|---|---|---|
| marks | 33 / 38 | 31 / 38 |
| transitions | 38 / 44 | 2 / 44 |
| photos | 38 / 43 | 33 / 43 |
| **all** | **109 / 125 (87%)**, 7 extra | 66 / 125 (53%), 13 extra |
| time, list price | 46 s, US$0.43 | 37 s, US$0.27 |

Before the same day's fix (sheets were being shrunk to 1568 px before reaching the model, and thin arrows disappeared
from the thumbnails), olho found 95 and one frame per second 55.

## The needle

`python examples/needle/make_needle.py needle.mp4` makes the video: 16 slides of 15 s, bullets that come in one by one,
a progress bar and a drifting cursor. A red notification, "Deploy key: K7-ZEBRA-42", is on screen from 2:37.63 for 8
frames (0.27 s), between two whole seconds.

The question, to Claude Sonnet 5.5 (the `ask` default) with the `cli` backend: "Something pops up on screen for a split
second. When does it appear, and what exactly does it say?"

| | answer | rounds | time | list price |
|---|---|---|---|---|
| olho | 2:37.67, "Deploy key: K7-ZEBRA-42", confidence high | 2 | 10 s | US$0.020-0.035 |
| one frame per second (same pipeline) | "Not found ... No popup appears." | 3 | 27 s | US$0.13 |

## The needle against Gemini's own video understanding

Gemini takes a video in two ways: by default it samples one frame per second, and in its agentic mode
(`"processing": "agentic"` on the video, in the Interactions API) the model runs its own tools over the video before
it answers. Same needle video, same question and the same model on every row, `gemini-3.5-flash-lite`; olho reaches
it through Gemini's OpenAI-compatible endpoint with the `openai` backend. Run it yourself with
[`examples/needle/gemini_needle.py`](../examples/needle/gemini_needle.py) (`default`, `agentic` or `olho`).
Measured on 5 Dec 2026:

| | right | what it answered | tokens Gemini reported | time, request to answer |
|---|---|---|---|---|
| Gemini, default video input (one frame per second) | 0 of 3 | a "typo" or a "flash" at 0:26-0:29, on the Hiring slide | 15,892-15,921 | 11-32 s |
| Gemini, agentic video mode | 0 of 2 | when each bullet of the slides comes in; no popup | 102,123 (5 tool calls) and 1,171,470 (21 tool calls) | 23 s and 215 s |
| **olho, same model** | **5 of 5** | **2:37.67, "Deploy key: K7-ZEBRA-42"** | **about 4,400** | **9-11 s from scratch, indexing included** |

That is 23 to 264 times fewer tokens than the agentic mode, and 2 to 20 times faster. In olho's first round the model
sees a red mark in the map at about 2:37 and asks for that window; in the second it reads the text up close. Two of
the five olho runs started with no index (10.9 s through the CLI, 9.1 s through the script); the other three reused
it and spent 3.9-5.2 s in the model.

What this does not show: it is one test with the smallest Gemini model, a handful of runs. A bigger model may do
better on any row. Most of the agentic mode's tokens were billed as cached (1,036,676 of the 1,171,470), and cached
tokens cost less, so in dollars the gap is smaller than in tokens.

## Image tokens for a whole video

The needle video's map is one sheet of 2464x600 px: 1,936 image tokens, counted in 28x28-px patches (current Claude
models top out at about 4,784 tokens for a 3.75-MP image, which is that count). One 720p frame is 46x26 = 1,196
patches, so one frame per second of the same 4 minutes would be 240 images and about 287,000 tokens.

## Ten questions about a 25-minute video

A 25-minute review video (English, with subtitles) and ten questions about ten moments, worth 17 details (texts,
numbers, sides, what moves) and 11 instants. Asked all at once:

| | details right | instants within 0.5 s | time | list price |
|---|---|---|---|---|
| an agent opening frames itself, one tool call per image (30 Nov, Sonnet 5.5, medium effort) | 17 / 17 | 11 / 11 | 373 s, 92 turns | US$0.82 |
| olho, first version (30 Nov, prompts in Portuguese, an answer field per question) | 17 / 17 | 11 / 11 | 29 s, 2 calls | US$0.31 |
| **olho 0.1, this version** (5 Dec, `olho ask` with the ten questions in one text) | 13 / 17 | 8 / 11 | 107 s, 4 calls | US$0.77 |

This version missed two of the ten moments in its first look at the map (the ATK values and the helmet photo), and
placed one instant 1.2 s off. Its first look found 6 or 7 of the 10 places in four runs, with today's request and with
the one before it, so the gap is not one prompt change. The first version gave the model a separate answer field for
every question; a generic `ask` does not. Until that is closed: ask a few questions at a time.

## From the project olho was built in

Measured from 30 Nov to 1 Dec 2026 with the first version (prompts in Portuguese):

- **The edits of a 64-second heavily edited clip** (Claude Opus 5.5): 122 effects labeled frame by frame at 30 fps
  before any model under test saw them. One frame per second: 59 (48%), 93 s, US$0.40. Only the frames that change:
  115-117 (94-96%), 21 s, US$0.16. The command that reads edits stayed in that project; it is not in this package.
