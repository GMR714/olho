// Prints corner positions along the lap and where the cars are, second by second.
import { loadScripts } from "./load.mjs";
const G = loadScripts(["track.js", "profile.js", "race.js"]);
const R = G.RaceSim.build();
const { T, L } = R;
for (const c of T.corners) {
  const pr = G.RaceTrack.project(T, c.x, c.y);
  console.log(`${c.id} apex-poly (${c.x},${c.y}) -> s=${pr.s.toFixed(0)} d=${pr.d.toFixed(1)}`);
}
// curvature runs
let runs = [], inC = false, a = 0;
for (let i = 0; i <= T.n; i++) {
  const on = Math.abs(T.k[i % T.n]) > 0.0105;
  if (on && !inC) { inC = true; a = i; }
  if (!on && inC) { inC = false; runs.push([a, i]); }
}
console.log("corner runs:", runs.map(([a, b]) => `${a}-${b}`).join(" "));
const nums = (process.env.CARS || "7,11,3,4,22,16,9,31").split(",").map(Number);
const t0 = +(process.env.T0 || 0), t1 = +(process.env.T1 || 240), dt = +(process.env.DT || 1);
for (let t = t0; t <= t1 + 1e-9; t += dt) {
  const ord = R.order(t).map((c) => c.num);
  const parts = nums.map((n) => {
    const st = R.carAt(R.byNum[n], t);
    return `${n}:${R.sOf(st.D).toFixed(0)}@${(st.v * 3.6).toFixed(0)}`;
  });
  const lead = R.carAt(R.order(t)[0], t);
  const lap = Math.min(8, Math.floor(lead.D / L) + 1);
  console.log(`t=${t.toFixed(2)} lap${lap} [${ord.join(",")}] ${parts.join(" ")}`);
}
