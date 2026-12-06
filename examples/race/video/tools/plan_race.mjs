// Race planner: runs the race script and prints laps, passes, gaps and contact warnings.
import { loadScripts } from "./load.mjs";

const G = loadScripts(["track.js", "profile.js", "race.js"]);
const R = G.RaceSim.build();
const { cars, L, Tb, cfg } = R;
const fmt = (x, d = 3) => (x === Infinity ? "inf" : x.toFixed(d));
console.log(`L=${fmt(L, 1)} Tb=${fmt(Tb)} finishS=${cfg.finishS}`);
for (const c of cars) {
  console.log(`#${c.num} acc ${c.acc.toFixed(3)} grid ${c.sc.grid} D0=${fmt(c.D0, 1)} TrefD(D0)=${fmt(R.TrefD(c.D0))} merge t=${fmt(c.launch.tm)} D=${fmt(c.launch.Dm, 1)} delta=${fmt(c.deltaMerge)}`);
}
// lap crossings
const lapTimes = {};
let best = { t: 1e9 };
for (const c of cars) {
  const xs = [];
  for (let k = 1; k <= cfg.laps; k++) xs.push(R.timeAtD(c, k * L));
  const laps = xs.map((x, i) => (i === 0 ? x - cfg.lightsOut : x - xs[i - 1]));
  lapTimes[c.num] = laps;
  laps.forEach((l, i) => { if (i > 0 && l < best.t && isFinite(l)) best = { t: l, car: c.num, lap: i + 1, end: xs[i] }; });
  console.log(`#${String(c.num).padStart(2)} cross ${xs.map((x) => fmt(x, 2)).join(" ")}`);
  console.log(`     laps ${laps.map((x) => fmt(x, 3)).join(" ")}`);
}
console.log("fastest lap", JSON.stringify(best));
// order changes at frame resolution
let prev = null;
const changes = [];
for (let f = 0; f <= 240 * 30; f++) {
  const t = f / 30;
  const ord = R.order(t).map((c) => c.num).join(",");
  if (ord !== prev) { if (prev) changes.push([f, t, ord]); prev = ord; }
}
console.log("order changes:");
for (const [f, t, o] of changes) {
  const lead = R.order(t)[0];
  const lap = Math.min(cfg.laps, Math.floor(R.carAt(lead, t).D / L) + 1);
  const st = R.order(t).map((c) => R.sOf(R.carAt(c, t).D).toFixed(0));
  console.log(`  f${f} t=${fmt(t, 3)} lap${lap}  ${o}   s:${st.join(',')}`);
}
// contacts
const hits = [];
for (let f = 0; f <= 240 * 30; f += 1) {
  const t = f / 30;
  const st = cars.map((c) => R.carAt(c, t));
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = st[i], b = st[j];
    const dx = b.x - a.x, dy = b.y - a.y;
    const ca = Math.cos(a.h), sa = Math.sin(a.h);
    const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
    if (Math.abs(lx) < 5.0 && Math.abs(ly) < 2.3) hits.push([f, cars[i].num, cars[j].num, lx.toFixed(1), ly.toFixed(1)]);
  }
}
const grouped = [];
const open = {};
for (const h of hits) {
  const key = h[1] + "-" + h[2];
  const g = open[key];
  if (g && h[0] - g.f1 <= 2) g.f1 = h[0];
  else { const ng = { a: h[1], b: h[2], f0: h[0], f1: h[0], ex: h.slice(3) }; grouped.push(ng); open[key] = ng; }
}
console.log(`contacts: ${grouped.length}`);
for (const g of grouped.slice(0, 40)) console.log(`  #${g.a}-#${g.b} f${g.f0}-${g.f1} (t ${fmt(g.f0 / 30, 2)}-${fmt(g.f1 / 30, 2)}) local ${g.ex}`);
// where is each car at probe times
const probes = (process.env.PROBES || "").split(",").filter(Boolean).map(Number);
for (const t of probes) {
  const parts = R.order(t).map((c) => {
    const st = R.carAt(c, t);
    return `#${c.num}@s${fmt(R.sOf(st.D), 0)}(${fmt(st.v * 3.6, 0)})`;
  });
  console.log(`t=${t}: ${parts.join(" ")}`);
}

// event checks
const c4 = R.byNum[4], c22 = R.byNum[22], c11 = R.byNum[11], c7 = R.byNum[7], c3 = R.byNum[3];
const trapS = 909.8;
for (let k = 0; k < 8; k++) {
  const d = R.Dfrom(trapS, k * L + 500);
  const t = R.timeAtD(c4, d);
  if (t > 100 && t < 130) console.log(`car 4 at trap s=${trapS} on lap ${k + 1}: t=${t.toFixed(3)} speed=${(R.carAt(c4, t).v * 3.6).toFixed(1)} km/h`);
}
const sp = c22.sc.spin.t;
console.log(`car 22 at spin start t=${sp.toFixed(4)}: s=${R.sOf(R.carAt(c22, sp).D).toFixed(1)} v=${(R.carAt(c22, sp).v * 3.6).toFixed(1)}`);
console.log(`car 11 at 204.83: s=${R.sOf(R.carAt(c11, 204.83).D).toFixed(1)}; pit in t=${c11.pitInfo.tIn.toFixed(2)} stop ${c11.pitInfo.tStop.toFixed(2)}-${c11.pitInfo.tGo.toFixed(2)} merge ${c11.pitInfo.tm.toFixed(2)}`);
console.log(`car 7 finish t=${R.timeAtD(c7, 8 * L).toFixed(4)}  car 3 finish t=${R.timeAtD(c3, 8 * L).toFixed(4)}`);
console.log(`car 22 relaunch merge t=${c22.spinInfo.tm.toFixed(2)} delta=${(c22.relaunchKeys[0][1]).toFixed(2)}`);
