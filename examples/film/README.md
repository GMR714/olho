# The film: olho against one frame per second on a busy action film

Four minutes of [Tears of Steel](https://mango.blender.org), the Blender Foundation's open film: the second half,
where a memory is rebuilt on a canal bridge, a lab of neon screens tries to keep up, and soldiers fight robots in a
church. Cuts every few seconds, gunfire, lasers, a hologram, screens that change state, people in motion.

Twelve questions of four kinds, each one checked frame by frame on the excerpt:

| kind | what is asked | questions |
|---|---|---|
| brief moments | things on screen for half a second or less: a muzzle flash (2 frames), a laser streak (2 frames), a shock wave (2 frames), a close-up insert (12 frames, 0.5 s) | Q4, Q5, Q7, Q9 |
| people: motion and intent | what comes over a railing, what a soldier is getting ready to do, which way he goes down a rope and how he shoots | Q3, Q6, Q8 |
| machines and screens | a button pressed twice and what the console answers, lights going out on giant machines, a progress counter reaching 100% | Q1, Q10, Q11 |
| visual style | the hologram effect, the colour palette of each place | Q2, Q12 |

[`questions.json`](questions.json) holds the questions and the key: the instant (within 0.5 s for the brief moments,
1 s for the rest) and the words an answer must contain. [`events.json`](events.json) gives the first and last frame of
every event, and [`frames.py`](frames.py) makes a sheet of every frame in a range, to check any of them. [`results/`](results/)
holds every answer of the published runs, word for word.

## Results

Claude Sonnet 5.5 through the `cli` backend, three runs of the twelve, 6 Dec 2026 (commit `c2da2d1`):

| kind | one frame per second | olho |
|---|---|---|
| brief moments (Q4, Q5, Q7, Q9) | 4 / 12 | **12 / 12** |
| people: motion and intent (Q3, Q6, Q8) | 9 / 9 | **9 / 9** |
| machines and screens (Q1, Q10, Q11) | 9 / 9 | **9 / 9** |
| visual style (Q2, Q12) | 3 / 6 | **4 / 6** |
| **all** | **25 / 36** | **34 / 36** |
| per question | 22.2 s, US$0.042 list price | 23.9 s, US$0.067 list price |

The scorer ([`grade.py`](grade.py)) is automatic and generous to both sides. Read by hand it is 33 against 24: on the
palette question both described only the bridge in every run (one olho answer counted for a magenta overlay and warm
skin tones), and one of the four brief moments one frame per second got was a guess about a blast it said it could
not see. The other three were the shot, placed between two frames it had. [How it was measured](../../docs/BENCHMARKS.md#the-film).

## Run it

Get `tears_busy.mp4` (1080p, 147 MB, picture only) from [the release](https://github.com/GMR714/olho/releases/tag/film-video),
or cut it yourself from the Blender Foundation's file (frames 8315 to 14111 of the 1080p film):

```bash
curl -O https://download.blender.org/demo/movies/ToS/tears_of_steel_1080p.mov.zip   # sha256 d87a41de...b357a5
unzip tears_of_steel_1080p.mov.zip
ffmpeg -i tears_of_steel_1080p.mov -an -vf "select='between(n\,8315\,14111)',setpts=N/24/TB" -r 24 \
  -c:v libx264 -crf 20 -preset slow -pix_fmt yuv420p -movflags +faststart tears_busy.mp4
```

Then, with FFmpeg on PATH and olho installed:

```bash
python examples/film/bench.py onefps tears_busy.mp4 --runs 3 --backend cli --out claude_sonnet_onefps.jsonl
python examples/film/bench.py olho   tears_busy.mp4 --runs 3 --backend cli --out claude_sonnet_olho.jsonl
python examples/film/grade.py claude_sonnet_olho.jsonl claude_sonnet_onefps.jsonl
```

`onefps` is olho's own pipeline with the index replaced by the frame on screen at 0.5, 1.5, 2.5 s ...: same model,
same prompt, same sheets, same close-ups on request; only the frames differ. Any olho backend works (`--backend`).

## Credit

Tears of Steel (2012), (CC) Blender Foundation | [mango.blender.org](https://mango.blender.org), licensed
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The excerpt is frames 8315-14111 of the 1080p release,
picture only, re-encoded with H.264; nothing else was changed.
