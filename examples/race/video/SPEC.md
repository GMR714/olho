# Spec: Apex Sprint Series, round at Corvane Park

A 4:00 aerial broadcast of an 8-lap race between 8 fictional cars, built as a pure function of time:
`index.html` draws frame `t` from `src/` (race simulation, circuit, camera, compositor) and the
broadcast graphics are HTML. `../events.json` is the answer key; `tools/write_events.mjs` derives it from
the same sources, `tools/verify_events.py` checks a render against it.

## Numbers

- 1920x1080, 30 fps, 7200 frames, no audio. Frame n is shown at t = n/30 s.
- Circuit: 1326 m, 13 m wide, 8 corners (fillet polygon, `src/track.js`). Sun from the north-west:
  every shadow is offset (0.62, 0.50) m per metre of height toward the south-east.
- Cars: 4.8 x 2.0 m sprites drawn at 44 px/m with mip levels; reference lap 29.19 s; laps of
  28.87-28.98 s for the leaders, first lap partial (grid 404 m past the line).
- Lights out at 6.00 s. Car 7 crosses the line at 232.000 s, car 3 at 233.204 s.
- Camera: aerial, top-down. Follow shots 10.5-17.5 px/m, wide shots of the whole circuit
  2.9-3.0 px/m, a cut every 8-15 s. Target held at (1110, 540) px, clear of the tower.
  Centred Gaussian smoothing of the target (sigma 0.8-1.2 s); a 3 px helicopter float.
- Motion blur: 180-degree trailing shutter (a frame integrates [t - 1/60 s, t]); the ground is
  re-composited under the camera's sub-frame transforms (up to 6 samples), each car up to 10.
- Ground tiles: 512 px, levels 4 to 32 px/m a factor of sqrt(2) apart, never shrunk below 0.7x.
- Graphics: Oswald (SIL Open Font Licence; HyperFrames fetches it from Google Fonts at render
  time and embeds it), GSAP 3.15 from jsDelivr. Panels rgba(13,16,21,0.9),
  ink #f3f5f7, series red #d6262f. Yellow appears only in E4, purple only in E8, the words
  RACE CONTROL only in E2, a drone only in E7.

## Shots

| shot | frames | seconds | kind | px/m |
|---|---|---|---|---|
| grid | 0-299 | 0.0-10.0 | follow 3,11,7,4,16,9,22,31 | 13.6-17.0 |
| leaders-T1 | 300-629 | 10.0-21.0 | follow 3,11,7 | 11.3-13.0 |
| wide-1 | 630-929 | 21.0-31.0 | whole circuit | 2.9-3.0 |
| follow-22 | 930-1349 | 31.0-45.0 | follow 22,31,9 | 11.1-13.9 |
| leaders-back | 1350-1679 | 45.0-56.0 | follow 3,11,7 | 11.1-12.4 |
| finish-area | 1680-1919 | 56.0-64.0 | fixed on the finish line | 10.5-11.5 |
| battle-7-11 | 1920-2369 | 64.0-79.0 | follow 7,11 | 13.1-17.5 |
| leaders-lap4 | 2370-2699 | 79.0-90.0 | follow 3,7 | 12.0-12.5 |
| wide-2 | 2700-2999 | 90.0-100.0 | whole circuit | 2.9-3.0 |
| battle-16-9 | 3000-3359 | 100.0-112.0 | follow 16,9 | 12.9-15.9 |
| trap-4 | 3360-3719 | 112.0-124.0 | follow 4 | 12.0-12.9 |
| lead-fight | 3720-4079 | 124.0-136.0 | follow 7,3 | 13.1-16.5 |
| hairpin | 4080-4499 | 136.0-150.0 | fixed on the hairpin | 11.0-12.0 |
| wide-3 | 4500-4799 | 150.0-160.0 | whole circuit | 2.9-3.0 |
| leaders-drone | 4800-5159 | 160.0-172.0 | follow 7,3 | 11.5-13.0 |
| t6-t8 | 5160-5519 | 172.0-184.0 | fixed on T6-T8 | 10.5-11.5 |
| fastest-7 | 5520-5879 | 184.0-196.0 | follow 7 | 13.0-14.0 |
| wide-4 | 5880-6119 | 196.0-204.0 | whole circuit | 2.9-3.0 |
| radio-11 | 6120-6419 | 204.0-214.0 | follow 11 | 13.0 |
| pit-stop | 6420-6779 | 214.0-226.0 | car 11's pit box | 12.0-13.0 |
| finish | 6780-7199 | 226.0-240.0 | car 7, settling on the finish line | 12.0-14.5 |

## Events

See `../events.json` for the frames and `../README.md` for the test they serve.

## Re-render

```
npx hyperframes@0.10.15 render --browser-gpu --workers 1 --experimental-fast-capture --crf 18 -o renders/race_1080p.mp4
ffmpeg -i renders/race_1080p.mp4 -vf scale=1280:720:flags=lanczos -c:v libx264 -crf 23 -preset slow -pix_fmt yuv420p -movflags +faststart -an renders/race.mp4
node tools/write_events.mjs
python tools/verify_events.py renders/race.mp4 ../events.json renders/verify
python tools/contact_sheet.py renders/race_1080p.mp4 renders/overview.png
```

On a laptop with an AMD integrated GPU the render took 23 min 49 s (about 0.2 s a frame) and the
720p transcode 2 min 12 s.
