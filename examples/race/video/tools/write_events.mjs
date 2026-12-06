// Writes events.json, the answer key. Every number is derived from the sources that draw the
// video: clip windows from index.html, the spin and the finish from the race simulation, the
// drone from the camera module. Frame n is on screen at t = n / 30 s.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadScripts, root } from "./load.mjs";

const G = loadScripts(["track.js", "profile.js", "race.js", "camera.js"]);
const R = G.RaceSim.build();
const CAM = G.RaceCamera.buildCamera(R);
const FPS = 30;
const html = readFileSync(join(root, "index.html"), "utf8");

function clip(id) {
  const m = html.match(new RegExp(`id="${id}"[^>]*?data-start="([\\d.]+)"[^>]*?data-duration="([\\d.]+)"`));
  if (!m) throw new Error("clip not found: " + id);
  const start = +m[1], dur = +m[2];
  // shown while start <= t < start + dur, with t = n / FPS
  const first = Math.ceil(start * FPS - 1e-9);
  const last = Math.ceil((start + dur) * FPS - 1e-9) - 1;
  return { first, last };
}
const sec = (f) => +(f / FPS).toFixed(3);
const span = (first, last) => ({
  start_frame: first,
  end_frame: last,
  start_s: sec(first),
  end_s: sec(last + 1),
  last_frame_s: sec(last),
  duration_frames: last - first + 1,
});

const events = [];

// E1 start lights
{
  const lamps = [1, 2, 3, 4, 5].map((k) => clip("lamp" + k));
  const out = lamps[0].last + 1;
  events.push({
    id: "E1",
    kind: "start_lights",
    ...span(lamps[0].first, out - 1),
    text: null,
    description: "Start lights graphic at the top centre: one more red light every second (1 to 5), all five go out together and the race starts.",
    lights_on: lamps.map((l, i) => ({ light: i + 1, frame: l.first, s: sec(l.first) })),
    lights_out_frame: out,
    lights_out_s: sec(out),
  });
  for (const l of lamps) if (l.last !== out - 1) throw new Error("lamps must go out together");
}

// E2 race control
{
  const c = clip("rc");
  events.push({
    id: "E2",
    kind: "race_control_banner",
    ...span(c.first, c.last),
    label: "RACE CONTROL",
    text: "TRACK LIMITS · CAR 22 · LAP 1 TIME DELETED",
    description: "Race-control banner at the top centre, on screen for 9 frames while the camera follows car 22.",
  });
}

// E3 overtake and tower swap
{
  const c7 = R.byNum[7], c11 = R.byNum[11];
  let swap = null;
  for (let f = 1; f <= 240 * FPS; f++) {
    const a = R.order((f - 1) / FPS).map((c) => c.num), b = R.order(f / FPS).map((c) => c.num);
    if (a.indexOf(7) === 2 && b.indexOf(7) === 1 && b.indexOf(11) === 2) { swap = f; break; }
  }
  // the moment car 7's centre passes car 11's along the lap
  const tPass = (() => {
    let lo = 72, hi = 74;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (R.carAt(c7, m).D > R.carAt(c11, m).D) hi = m;
      else lo = m;
    }
    return hi;
  })();
  events.push({
    id: "E3",
    kind: "overtake",
    ...span(72 * FPS, 74 * FPS - 1),
    text: null,
    description: "Car 7 (orange) goes past car 11 (blue) on the inside between T1 and T2; the tower moves car 7 up to P2 (and car 11 down to P3) on the swap frame.",
    tower_swap_frame: swap,
    tower_swap_s: sec(swap),
    car7_ahead_on_track_from_s: +tPass.toFixed(4),
  });
}

// E4 yellow flag
{
  const c = clip("yflag");
  const s2 = clip("s2yellow"), map = clip("mapS2yellow");
  if (s2.first !== c.first || s2.last !== c.last || map.first !== c.first || map.last !== c.last) throw new Error("E4 parts disagree");
  events.push({
    id: "E4",
    kind: "yellow_flag",
    ...span(c.first, c.last),
    text: "YELLOW FLAG · SECTOR 2",
    description: "Yellow flag in sector 2: the S2 light of the mini-map turns yellow, the S2 stretch of the map turns yellow and a yellow chip appears above the map.",
    sector: 2,
  });
}

// E5 speed trap
{
  const c = clip("trap");
  const c4 = R.byNum[4];
  events.push({
    id: "E5",
    kind: "speed_trap",
    ...span(c.first, c.last),
    text: "SPEED TRAP · CAR 4 · 287.6 km/h",
    description: "Speed-trap readout at the lower left while the camera follows car 4 down the back straight.",
  });
}

// E6 spin
{
  const c22 = R.byNum[22];
  const sp = c22.sc.spin;
  // frames on which the car's yaw differs from the previous frame's because of the spin
  const yaw = (f) => R.carAt(c22, f / FPS).h;
  const t0f = Math.round(sp.t * FPS), t1f = Math.round((sp.t + sp.dur) * FPS);
  events.push({
    id: "E6",
    kind: "spin",
    start_frame: t0f + 1,
    end_frame: t1f,
    start_s: sec(t0f + 1),
    end_s: sec(t1f),
    duration_frames: t1f - t0f,
    text: null,
    description: "Car 22 (white and red) spins at the exit of the hairpin: a full turn with tyre smoke, ending in the run-off; it rejoins last. Frame start_frame is the first with the car rotated, end_frame the last frame of the rotation (smoke drifts on for about two more seconds).",
    rotation_starts_after_frame: t0f,
    rejoins_s: +sp.go.toFixed(2),
    yaw_deg_first_frames: [0, 1, 2, 3].map((k) => +(((yaw(t0f + k) - yaw(t0f)) * 180) / Math.PI).toFixed(1)),
  });
}

// E7 drone
{
  const D = CAM.DRONE;
  const W = 1920, H = 1080;
  const vis = (x, y, r) => x + r > 0 && x - r < W && y + r > 0 && y - r < H;
  const frames = [];
  for (let f = 4990; f <= 5040; f++) {
    let on = false;
    for (let j = 0; j <= 20; j++) {
      const tau = (f - (D.shutter * j) / 20) / FPS;
      const d = CAM.droneAt(tau);
      if (vis(d.bx, d.by, D.rBody) || vis(d.sx, d.sy, D.rShadow)) on = true;
    }
    if (on) frames.push(f);
  }
  events.push({
    id: "E7",
    kind: "drone",
    ...span(frames[0], frames[frames.length - 1]),
    text: null,
    description: "A camera drone (quadcopter body and its shadow) flies across the shot from the top right to the bottom left. It appears nowhere else in the video.",
  });
}

// E8 fastest lap
{
  const c = clip("fl");
  const c7 = R.byNum[7];
  const L = R.L;
  const cross = [];
  for (let k = 1; k <= 8; k++) cross.push(R.timeAtD(c7, k * L));
  events.push({
    id: "E8",
    kind: "fastest_lap_banner",
    ...span(c.first, c.last),
    text: "FASTEST LAP · CAR 7 · 0:28.874",
    description: "Purple fastest-lap banner at the lower left while the camera follows car 7.",
    lap_set: { lap: 6, ended_s: +cross[5].toFixed(3), time_s: +(cross[5] - cross[4]).toFixed(3) },
  });
}

// E9 team radio
{
  const c = clip("radio");
  events.push({
    id: "E9",
    kind: "team_radio_caption",
    ...span(c.first, c.last),
    text: "CAR 11 RADIO: BOX, BOX, BOX THIS LAP",
    description: "Team-radio caption at the lower left while the camera follows car 11; car 11 pits at the end of that lap.",
  });
}

// E10 finish
{
  const flag = clip("flag"), card = clip("winner");
  const c7 = R.byNum[7], c3 = R.byNum[3];
  const t7 = R.timeAtD(c7, 8 * R.L), t3 = R.timeAtD(c3, 8 * R.L);
  events.push({
    id: "E10",
    kind: "finish",
    ...span(flag.first, flag.last),
    text: "WINNER · CAR 7 · +1.204 s",
    description: "Chequered flag graphic at the top centre from the frame car 7 crosses the finish line; the winner card appears one second later and both stay to the end.",
    chequered_flag: span(flag.first, flag.last),
    winner_card: span(card.first, card.last),
    car7_crosses_line_s: +t7.toFixed(4),
    car3_crosses_line_s: +t3.toFixed(4),
    margin_s: +(t3 - t7).toFixed(3),
  });
}

const final = R.order(239.9).map((c) => c.num);
const out = {
  video: "renders/race.mp4",
  master: "renders/race_1080p.mp4",
  fps: FPS,
  duration_s: 240,
  frames: 240 * FPS,
  convention:
    "Frame n (0-based) is shown at t = n/30 s. start_frame/end_frame are the first and last frames on which the event is visible (inclusive); start_s = start_frame/30, end_s = (end_frame+1)/30 is the moment it leaves the screen, last_frame_s = end_frame/30. E3 and E6 are actions on track: their windows are the scripted span, with the exact swap or rotation frames given separately.",
  race: {
    series: "Apex Sprint Series (fictional)",
    circuit: "Corvane Park (fictional), 1326 m",
    laps: 8,
    lights_out_s: 6.0,
    winner: 7,
    winner_margin_s: 1.204,
    fastest_lap: { car: 7, lap: 6, time: "0:28.874" },
    final_order: final,
    cars: R.cars.map((c) => ({ number: c.num, code: c.code, colour: c.c1 })),
  },
  events,
};
writeFileSync(join(root, "..", "events.json"), JSON.stringify(out, null, 2) + "\n");
for (const e of events) console.log(`${e.id.padEnd(4)} frames ${e.start_frame}-${e.end_frame}  ${e.start_s}-${e.end_s ?? ""}  ${e.text || ""}`);
const e3 = events.find((e) => e.id === "E3");
console.log("E3 tower swap frame", e3.tower_swap_frame, e3.tower_swap_s, "on track", e3.car7_ahead_on_track_from_s);
console.log("E6", JSON.stringify(events.find((e) => e.id === "E6").yaw_deg_first_frames));
console.log("final order", final.join(","));
