# The race: olho against one frame per second

A 4-minute broadcast of a fictional car race, made for this test: eight cars, eight laps, a position tower, a lap
counter, a mini-map, and ten scripted moments whose frames are known exactly. Six of them are brief: a race-control
notice on screen for 0.30 s, a yellow flag for 0.27 s, a speed-trap readout for 0.50 s, a drone that crosses the shot
in 0.23 s, a fastest-lap banner for 1 s and a team-radio caption for 0.33 s. Everything in it is original: the series,
the circuit, the teams and the sponsors are made up.

| id | on screen (video time) | what |
|---|---|---|
| E1 | 0:01.00-0:06.00 | start lights, one more every second; all out at 0:06.00 |
| E2 | 0:41.37, 9 frames | RACE CONTROL: "TRACK LIMITS · CAR 22 · LAP 1 TIME DELETED" |
| E3 | 1:12.00-1:14.00 | car 7 passes car 11 for second; the tower swaps them at 1:13.20 |
| E4 | 1:34.53, 8 frames | yellow flag in sector 2 (the S2 light and a chip "YELLOW FLAG · SECTOR 2") |
| E5 | 1:58.20, 15 frames | "SPEED TRAP · CAR 4 · 287.6 km/h" |
| E6 | 2:21.80-2:23.40 | car 22 spins at the hairpin |
| E7 | 2:47.07, 7 frames | a camera drone flies across the shot |
| E8 | 3:05.40, 30 frames | "FASTEST LAP · CAR 7 · 0:28.874" |
| E9 | 3:24.83, 10 frames | "CAR 11 RADIO: BOX, BOX, BOX THIS LAP" |
| E10 | 3:52.00-4:00 | chequered flag, then "WINNER · CAR 7 · +1.204 s" |

The exact first and last frame of each one is in [`events.json`](events.json), checked frame by frame on the
rendered file. The race clock in the broadcast shows race time, which is video time minus 6 s; the questions and the
key use video time.

## Run the comparison

Get `race.mp4` (720p, 37.5 MB) from [the release](https://github.com/GMR714/olho/releases/tag/race-video), or render it
(below). Then, with FFmpeg on PATH and olho installed:

```bash
# one frame per second against olho, same model: Claude Sonnet 5.5 through the Claude Code CLI
python examples/race/bench.py onefps race.mp4 --runs 3 --backend cli --out claude_sonnet_onefps.jsonl
python examples/race/bench.py olho   race.mp4 --runs 3 --backend cli --out claude_sonnet_olho.jsonl

# Gemini reading the video file itself against olho on the same Gemini model (GEMINI_API_KEY in the environment)
python examples/race/bench.py default race.mp4 --runs 3 --out gemini_flash_lite_default.jsonl
python examples/race/bench.py olho    race.mp4 --runs 3 --out gemini_flash_lite_olho.jsonl

python examples/race/grade.py *.jsonl
```

`onefps` is olho's own pipeline with the index replaced by the frame on screen at 0.5, 1.5, 2.5 s ...: same model,
same prompt, same sheets, only the frames differ. [`questions.json`](questions.json) holds the ten questions and the
key: the instant (within 1 s) and the text an answer must contain. [`results/`](results/) holds every answer of the
published runs, word for word; [`results/before/`](results/before/) the runs made before the fix the race exposed
(a big frame asked for by a time read off the map came from 33 ms before the banner).

## Render the video yourself

The video is an HTML composition rendered with [HyperFrames](https://github.com/heygen-com/hyperframes): a canvas
drawn as a pure function of time (seeded, so every render is the same) and the broadcast graphics on top.

```bash
cd examples/race/video
npx hyperframes@0.10.15 render --workers 1 --crf 18 -o renders/race_1080p.mp4
ffmpeg -i renders/race_1080p.mp4 -vf scale=1280:720:flags=lanczos -c:v libx264 -crf 23 -preset slow \
  -pix_fmt yuv420p -movflags +faststart -an renders/race.mp4
python tools/verify_events.py renders/race.mp4 ../events.json renders/verify   # every event, frame by frame
```

It needs Node, FFmpeg and an internet connection while it renders (the Oswald font comes from Google Fonts and GSAP
from jsDelivr). On a laptop it took 24 minutes. [`video/SPEC.md`](video/SPEC.md) has the numbers behind it: circuit,
camera, shots and motion blur.
