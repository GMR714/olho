# Review

Checked on snapshots and on test renders of 70-74 s and 160-168 s before the full render; the
full-render checks are in `renders/verify/report.txt` (720p) and `renders/verify_1080p/report.txt`
(master), written by `tools/verify_events.py`.

## Final render: how each event was checked

Frames pulled with ffmpeg from both files: the frame before, the first, the last and the frame
after each event. Banners and lights are measured in a fixed region (share of pixels in the
graphic's colour); the actions on track and the drone were checked by eye on enlarged crops
(`renders/verify/onscreen_checks.png`, `e7_edges_1080p.png`, `e7_grid_1080p.png`).

Shares below are from the master; the 720p report shows the same zeros and the same switch frames.

| id | frames | before / first / last / after |
|---|---|---|
| E1 | 30-179, out at 180 | light k off on frame 30k-1, on at 30k; all five lit on 179, none on 180 |
| E2 | 1241-1249 | 0.00 / 0.78 / 0.78 / 0.00 (white text share) |
| E3 | 2160-2219, swap 2196 | tower P2 ARD on 2195, P2 SAV on 2196; car 7 ahead on track from 73.18 s |
| E4 | 2836-2843 | 0.00 / 0.60 / 0.60 / 0.00 (yellow share) |
| E5 | 3546-3560 | 0.00 / 1.00 / 1.00 / 0.00 (green bar) |
| E6 | 4254-4302 | 4253 straight, 4254 turned 18.6 degrees with smoke; same heading on 4302 and 4303; the last five frames of the turn (4298-4302) add only 2.5 degrees in all, so by eye it ends around 4297. Frame 4253 is the spin's first sample: the car's heading snaps from its path to the track heading there (1.8 degrees off its path, inside the normal 0-4 degree wobble), no smoke yet |
| E7 | 5012-5018 | 5011 empty; 5012 drone at the top edge (partly under the LIVE bug); 5013-5017 drone and shadow; 5018 shadow and a rotor at the bottom-left edge; 5019 empty |
| E8 | 5562-5591 | 0.00 / 0.78 / 0.78 / 0.00 (purple share) |
| E9 | 6145-6154 | 0.00 / 1.00 / 1.00 / 0.00 (blue bar) |
| E10 | flag 6960-7199, card 6990-7199 | flag 0.00 on 6959, 0.60 on 6960, still up on 7199; card 0.00 on 6989, 1.00 on 6990 |

Other order changes in the tower (frame: who moved): 273 (16 to P4), 1759 (9 to P5), 3043 (9 to P4),
3841 (7 takes the lead from 3), 4306 (22 drops to P8 after the spin), 6538-6687 (11 drops from P3
to P7 during its stop).

## Look

- Aerial top-down circuit with asphalt mottling, a rubbered racing line, braking marks and repair
  patches; red-white kerbs; mowing stripes and dry patches in the grass; gravel traps and painted
  asphalt run-offs sized to each corner; armco, tyre walls with belts and debris fences; sponsor
  boards for fictional brands (KORAVI, BRAXEN TYRES, VARNELL, QUELLO, ZENTARO, FALKIR OIL,
  ORVANE); grandstands with a crowd and roof shadows; pit lane with pit wall stands, garages,
  paddock trucks, car park; woods, hedgerows and fields outside; trees cast shadows south-east.
- Cars: top-down prototypes with livery, decals, roof numbers, headlights, shadows and motion blur
  (180-degree shutter); the ground blurs with camera motion.
- Fixed earlier: run-off areas were far too big; barrier lines looped on the inside of corners and
  where the hairpin's two straights face each other (now capped at the halfway line, checked by
  `tools/layout_check.mjs`: 0 self-crossings); a service road looped through T1-T2 (removed);
  sponsor boards read upside down on the north side; the drone was too blurred to recognise.

## Graphics

- Tower order is the order of the cars along the lap at that frame, so it always matches the
  track; intervals update at ten timing loops per lap and stay blank until the first loop after
  the grid. PIT shows while car 11 is in the pit road, WINNER and finishing gaps after the flag.
- Yellow is used only by E4, purple only by E8, the words RACE CONTROL only by E2.

## Known limits

- The race clock shows race time (video time minus 6 s); a viewer reading the clock instead of
  the video time is off by 6 s.
- Brief banners (E2, E4, E5, E9) are shorter than a comfortable reading time by design (the
  brief fixes their frames); `check` warns about it.
- Sponsor boards are drawn lying flat, as top-down racing graphics usually show them.
