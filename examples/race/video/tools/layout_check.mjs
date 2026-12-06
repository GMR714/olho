// Checks the barrier lines for loops and crossings, and writes the layout as JSON for a plot.
import { loadScripts } from "./load.mjs";
import { writeFileSync } from "node:fs";
const G = loadScripts(["track.js", "profile.js", "race.js", "sprites.js", "world.js"]);
const R = G.RaceSim.build();
const T = R.T, n = T.n;
const LY = G.RaceWorld.layout(R);
const P = (s, lat) => G.RaceTrack.pointAt(T, s, lat);
const line = (fn, s0 = 0, s1 = T.L) => { const o = []; for (let s = s0; s <= s1; s += 1) o.push(P(s, fn(s))); return o; };
const blAt = (s) => G.RaceTrack.sampleArr(T, LY.BL, s), brAt = (s) => G.RaceTrack.sampleArr(T, LY.BR, s);
const left = line(blAt), right = line((s) => -brAt(s));
function crossings(pts, name) {
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1]]);
  const hits = [];
  const inter = (a, b, c, d) => {
    const d1 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d2 = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const d3 = (d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0]);
    const d4 = (d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0]);
    return d1 * d2 < 0 && d3 * d4 < 0;
  };
  for (let i = 0; i < segs.length; i++) for (let j = i + 2; j < segs.length; j++) {
    if (i === 0 && j === segs.length - 1) continue;
    if (inter(segs[i][0], segs[i][1], segs[j][0], segs[j][1])) hits.push([i, j]);
  }
  console.log(`${name}: ${hits.length} self-crossings`, hits.slice(0, 10).map(([i, j]) => `s${i}/s${j}`).join(" "));
  return hits;
}
crossings(left, "left barrier");
crossings(right, "right barrier");
// barrier vs other parts of the track: min distance from a barrier point to the centreline elsewhere
for (const [name, pts, sign] of [["left", left, 1], ["right", right, -1]]) {
  let bad = [];
  pts.forEach((p, s) => {
    const pr = G.RaceTrack.project(T, p[0], p[1]);
    if (pr.d < 6.5 + 1.5) bad.push(s);
  });
  console.log(`${name} barrier points within 8 m of some centreline: ${bad.length}`, bad.slice(0, 12).join(","));
}
const out = {
  centre: line(() => 0), edgeL: line(() => 6.5), edgeR: line(() => -6.5), left, right,
  runoffs: LY.runoffs.filter((r) => r.kind !== "none").map((r) => ({ kind: r.kind, pts: line((s) => r.side * r.wfn(s), r.s0, r.s1) })),
};
writeFileSync(process.argv[2] || "layout.json", JSON.stringify(out));
