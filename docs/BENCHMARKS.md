# How the numbers were measured

Everything here was measured on 5 and 6 Dec 2026 with this version of olho (0.1): the film and the race with commit
`c2da2d1`, the rest just before it (that fix only changes which full-size frames `ask` and `frame` show). The older numbers at the
end come from the project olho was built in and are marked as such. Where olho does worse, it is here too.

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

olho was slower and dearer here: it shows the model more frames. Before the same day's fix (sheets were being shrunk
to 1568 px before reaching the model, and thin arrows disappeared from the thumbnails), olho found 95 and one frame per
second 55.

## The film

[`examples/film`](../examples/film) holds everything but the video, which is in
[the release](https://github.com/GMR714/olho/releases/tag/film-video):

- **Video:** four minutes of Tears of Steel (2012), the Blender Foundation's open film (CC BY 3.0): frames 8315-14111
  of the 1080p release, picture only, 1920x800, 24 fps. The second half of the film: a memory rebuilt on a canal
  bridge, a lab of neon screens, soldiers fighting robots in a church, with a cut every few seconds. Its map is 3 sheets.
- **Questions:** twelve, of four kinds: four brief moments (a rifle shot, a laser streak and a shock wave on screen
  for 2 frames each, a close-up of 12 frames, 0.5 s), three about people (motion and intent), three about machines and
  screens, two about the visual style. Every event was checked frame by frame on the excerpt
  ([`events.json`](../examples/film/events.json)).
- **Scoring:** an answer is right when it has the words the key requires ([`questions.json`](../examples/film/questions.json))
  and, where the key has an instant, a time within 0.5 s for the brief moments and 1 s for the rest. As in the race,
  the scorer is automatic and generous: any time close enough counts, even in a hedged answer.
- **Model:** Claude Sonnet 5.5 at low effort (the `ask` default), through the `cli` backend; one question per `ask`,
  the twelve in order, three runs.
- **One frame per second:** olho's pipeline with the index replaced by the frame on screen at 0.5, 1.5, 2.5 s ...:
  same prompt, same sheets, same close-ups when the model asks for them.

| kind | one frame per second | olho |
|---|---|---|
| brief moments (Q4, Q5, Q7, Q9) | 4 / 12 | **12 / 12** |
| people: motion and intent (Q3, Q6, Q8) | 9 / 9 | **9 / 9** |
| machines and screens (Q1, Q10, Q11) | 9 / 9 | **9 / 9** |
| visual style (Q2, Q12) | 3 / 6 | **4 / 6** |
| **all** | **25 / 36** | **34 / 36** |
| per question | 22.2 s, US$0.042 list price | 23.9 s, US$0.067 list price |

Read by hand:

- **The brief moments.** olho saw every one of them in every run, with the time: the laser streak at 2:27.80 (on
  screen 2:27.79-2:27.88), the shock wave at 2:02.27 (2:02.29-2:02.38), the close-up from 2:17.00 to 2:17.40-2:17.45
  (2:16.96-2:17.46). For the shot it saw the tracer hit the tower at 1:32.27 (on screen 1:32.29-1:32.38) and put the
  shot at 1:32.13-1:32.27, not on the muzzle flash at 1:32.00; the key's half second takes it. One frame per second
  got the shot in all three runs by placing it between two frames it had, the shock wave once by guessing ("the gun
  seems to send out a bright blast or beam ... I can't see a clear projectile"), and the laser and the close-up never:
  it described the man on the rope, and another shot.
- **The palette.** Both described only the bridge in every run. The scorer counted one olho answer, for a magenta text
  overlay and warm skin tones; read by hand it is 0 of 3 for both. With that and the guessed shock wave out, the
  totals are 33 and 24.
- **Cost and time.** olho US$0.067 a question against US$0.042 (list price; on a Claude subscription the subscription
  is what gets spent), 23.9 s against 22.2 s, the index 5.5 s from an empty cache.

## The race

[`examples/race`](../examples/race) holds everything: a 4-minute aerial broadcast of a fictional car race made for this
test (rendered from HTML with HyperFrames, sources included), ten questions, and an answer key read frame by frame from
the render. Six of the ten moments are brief: a race-control notice on screen for 0.30 s, a yellow flag for 0.27 s, a
speed-trap readout for 0.50 s, a drone crossing the shot in 0.23 s, a fastest-lap banner for 1 s, a team-radio caption
for 0.33 s. An answer is right when it gives the instant within 1 s (the overtake: from its start to the swap in the
tower) and the text or the car the question asks for. The scorer ([`grade.py`](../examples/race/grade.py)) is
automatic and generous: any time within 1 s counts, even inside a hedged answer, which helps every side on the start
lights ("from 0:07 to 0:08", "still lit at 0:05.50" both count). [`examples/race/results`](../examples/race/results)
has every answer word for word, to check by hand.

The race also showed two bugs, fixed in commit `c2da2d1` before the runs below: a big frame asked for by a time read
off the map ("1:34.5" for the frame at 1:34.533) was decoded 33 ms before the yellow flag came in, and a narrower look
inside a window already seen ended the rounds instead of showing the frames full size. The runs from before the fix
are in [`results/before`](../examples/race/results/before): olho 18 of 30 and one frame per second 13 of 30 on Claude,
olho 3 of 30 on Gemini.

### Against one frame per second, same model

Claude Sonnet 5.5 (the `ask` default) through the `cli` backend; one frame per second is olho's own pipeline with the
index replaced by the frame on screen at 0.5, 1.5, 2.5 s ..., as above. Ten questions, three runs each:

| same model, same questions | right | the yellow flag and the team radio | time per answer | list price per answer |
|---|---|---|---|---|
| one frame per second | 12 / 30 | 0 / 6 | 23.2 s (median 18.4) | US$0.058 |
| **olho** | **19 / 30** | **6 / 6** | 25.0 s (median 22.6) | US$0.082 |

Both sides got the start, the spin, the fastest lap and the winner. olho got the two moments that fall between two
samples (the yellow flag, 0.27 s, and the team radio, 0.33 s) in every run, with the sector and the words, and the
overtake and the speed trap once each; one frame per second got none of those. Neither found the race-control notice
(one frame per second had it on a sample and still answered with the fastest-lap banner) nor the drone, which olho's
index did not keep. olho shows more frames, so it cost 40% more and took about as long.

### Against Gemini's own video input, same model

Gemini takes the video file itself (Files API, one frame per second, 66 tokens a frame here); olho reaches the same
model, `gemini-3.5-flash-lite`, through Gemini's OpenAI-compatible endpoint. Ten questions, three runs each:

| same model, same questions | right | tokens per answer | time per answer | before the first question |
|---|---|---|---|---|
| **Gemini, its own video input** | **15 / 30** | 15,882 | 2.2 s (median 1.9) | 15.4 s to upload 37.5 MB and process it |
| olho | 6 / 30 | 5,552 | 7.2 s (median 7.1) | 10.0 s to index |

olho lost this one. Gemini answered five questions right in every run (the start, the race-control notice, the speed
trap, the fastest lap and the winner): their banners happened to be on screen at a sampled instant, and the model reads
them from its own video frames. It missed the moments between two samples and the overtake. olho got the winner, the
yellow flag twice and the start once: the index kept nine of the ten moments (not the drone), but the model did not
find them in the map. The busy race needs 704 thumbnails of 112x63 on two sheets, Gemini 3 gives every image the same 1,120 tokens
whatever its size, and a banner becomes a line of a few pixels; the model read the times on the sheets but asked for
the wrong windows (most often the winner card at the end) and confused the cars. In one run before the fix with
thumbnails twice as big (eight sheets, about 12,000 tokens an answer,
[`experiment_flash_lite_olho_bigger_map.jsonl`](../examples/race/results/experiment_flash_lite_olho_bigger_map.jsonl))
it got 4 of 10. Small overlays over footage that never stops moving are olho's weak spot today, more so with a small
model. Gemini also caches a video it has already seen (on the needle, a repeat question was served 12,938 of its 15,892
tokens from the cache), and cached tokens cost less, so in dollars the gap in tokens is smaller than it looks.

## The needle

`python examples/needle/make_needle.py needle.mp4` makes the video: 16 slides of 15 s, bullets that come in one by one,
a progress bar and a drifting cursor. A red notification, "Deploy key: K7-ZEBRA-42", is on screen from 2:37.63 for 8
frames (0.27 s), between two whole seconds.

The question: "Something pops up on screen for a split second. When does it appear, and what exactly does it say?"

| | answer | rounds | time | cost |
|---|---|---|---|---|
| olho, Claude Sonnet 5.5 (`cli`) | 2:37.67, "Deploy key: K7-ZEBRA-42", confidence high | 2 | 10 s | US$0.020-0.035 list price |
| one frame per second (same pipeline) | "Not found ... No popup appears." | 3 | 27 s | US$0.13 list price |
| Gemini's own video input, `gemini-3.5-flash-lite` | a "typo", a "flash" or a "glitch" at 0:26-0:29, on the Hiring slide, in 4 of 4 runs | 1 | 5.6-32 s | about 15,900 tokens |
| olho, `gemini-3.5-flash-lite` | 2:37.67, the text read, in 5 of 5 runs | 2 | 9-11 s from scratch | about 4,400 tokens |

The slides change little, so the needle's map is one sheet with room for each thumbnail, and the red popup stands out
in it. [`examples/needle/gemini_needle.py`](../examples/needle/gemini_needle.py) runs the two Gemini rows.

## Image tokens for a whole video

The needle video's map is one sheet of 2464x600 px: 1,936 image tokens, counted in 28x28-px patches (current Claude
models top out at about 4,784 tokens for a 3.75-MP image, which is that count). One 720p frame is 46x26 = 1,196
patches, so one frame per second of the same 4 minutes would be 240 images and about 287,000 tokens. The race, where
something moves all the time, needs two sheets of 2464x1200: about 7,500 tokens, still 38 times fewer than the frames.
The film, with a cut every few seconds, needs three: 11,352 tokens. One frame per second of its 241 s at 720p
(1280x534, 46x20 = 920 patches a frame) would be 241 images and 221,720 tokens, 20 times more.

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
