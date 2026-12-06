// Finds the rotation, zoom and centre at which the whole circuit fits beside the tower and the map.
import { loadScripts } from "./load.mjs";
const G = loadScripts(["track.js", "profile.js", "race.js"]);
const R = G.RaceSim.build();
const { T } = R;
const pts = [];
for (let s = 0; s < T.L; s += 4) for (const lat of [-12, 0, 12]) pts.push(G.RaceTrack.pointAt(T, s, lat));
for (let s = 0; s < 300; s += 4) pts.push(G.RaceTrack.pointAt(T, s, -32)); // pit lane and garages edge
const avoid = JSON.parse(process.env.AVOID || "[[40,40,400,470],[1460,810,1880,1040]]");
const screen = [24, 24, 1896, 1056];
function fits(rot, ppm, cx, cy) {
  const c = Math.cos(-rot), s = Math.sin(-rot);
  for (const [x, y] of pts) {
    const dx = x - cx, dy = y - cy;
    const sx = 960 + (dx * c - dy * s) * ppm, sy = 540 + (dx * s + dy * c) * ppm;
    if (sx < screen[0] || sx > screen[2] || sy < screen[1] || sy > screen[3]) return false;
    for (const [a, b, e, f] of avoid) if (sx > a && sx < e && sy > b && sy < f) return false;
  }
  return true;
}
let best = [];
for (let deg = -40; deg <= 40; deg += 2) {
  const rot = (deg * Math.PI) / 180;
  for (let ppm = 3.6; ppm >= 2.2; ppm -= 0.05) {
    let found = null;
    for (let cx = -200; cx <= 80 && !found; cx += 4) for (let cy = -40; cy <= 160 && !found; cy += 4) if (fits(rot, ppm, cx, cy)) found = [cx, cy];
    if (found) { best.push([deg, +ppm.toFixed(2), found]); break; }
  }
}
best.sort((a, b) => b[1] - a[1]);
console.log(best.slice(0, 12).map((b) => JSON.stringify(b)).join("\n"));
