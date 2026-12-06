// Prints each shot's camera at a few times and the drone solution.
import { loadScripts } from "./load.mjs";
const G = loadScripts(["track.js", "profile.js", "race.js", "camera.js"]);
const t0 = Date.now();
const R = G.RaceSim.build();
const t1 = Date.now();
const C = G.RaceCamera.buildCamera(R);
const t2 = Date.now();
console.log(`race ${t1 - t0} ms, camera ${t2 - t1} ms`);
for (const [i, sh] of C.shots.entries()) {
  const parts = [];
  for (const t of [sh.t0, (sh.t0 + sh.t1) / 2, sh.t1 - 0.01]) {
    const c = C.at(i, t);
    parts.push(`t${t.toFixed(1)} (${c.x.toFixed(0)},${c.y.toFixed(0)}) ppm ${c.ppm.toFixed(1)} rot ${(c.rot * 180 / Math.PI).toFixed(0)}`);
  }
  console.log(`${sh.name.padEnd(14)} ${parts.join(" | ")}`);
}
const D = C.DRONE;
console.log("drone", JSON.stringify({ v: D.v.toFixed(1), shift: D.shift.toFixed(1), O: D.O.map((x) => x.toFixed(0)), kb: D.kBody.map((x) => x.toFixed(0)), ks: D.kShadow.map((x) => x.toFixed(0)) }));
for (let f = 5010; f <= 5020; f++) {
  const d = C.droneAt(f / 30);
  console.log(f, d.bx.toFixed(0), d.by.toFixed(0), "shadow", d.sx.toFixed(0), d.sy.toFixed(0));
}
// how far off-screen are the cars of a follow shot? report worst case per shot
for (const [i, sh] of C.shots.entries()) {
  if (sh.kind !== "follow") continue;
  let worst = 0, wt = 0, wn = 0;
  for (let t = sh.t0; t < sh.t1; t += 1 / 30) {
    const cam = C.at(i, t);
    for (const n of sh.cars) {
      const st = R.carAt(R.byNum[n], t);
      const [sx, sy] = C.project(cam, st.x, st.y);
      const out = Math.max(420 - sx, sx - 1880, 60 - sy, sy - 1020, 0);
      if (out > worst) { worst = out; wt = t; wn = n; }
    }
  }
  console.log(`${sh.name}: worst out-of-action ${worst.toFixed(0)} px (car ${wn} at ${wt.toFixed(2)})`);
}
