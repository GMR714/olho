/* The race: eight cars over eight laps, scripted so every answer-key event happens on the frame
 * the brief asks for. Each car follows the circuit's speed profile shifted in time (delta): a
 * car with a falling delta gains on the reference, so a pass is the instant two deltas cross.
 * Starts, the spin and the pit stop are integrated separately and rejoin the profile.
 * Everything below is computed once from constants, so any frame is a pure function of time. */
(function (G) {
  "use strict";
  const RT = G.RaceTrack, RP = G.RaceProfile;

  const FPS = 30;
  const DURATION = 240;

  const CARS = [
    { num: 3, code: "LIN", c1: "#0aa39a", c2: "#f2f5f7", c3: "#0b2a33" },
    { num: 11, code: "ARD", c1: "#1f5bd8", c2: "#f4f7fb", c3: "#0d1b3d" },
    { num: 7, code: "SAV", c1: "#ff6a13", c2: "#13233c", c3: "#f4f1ea" },
    { num: 4, code: "QUI", c1: "#1d9a49", c2: "#0f1913", c3: "#e9f2ea" },
    { num: 16, code: "KOR", c1: "#8e1b2c", c2: "#f1eee9", c3: "#2a0a10" },
    { num: 9, code: "HAL", c1: "#b6bec7", c2: "#15181c", c3: "#5b6470" },
    { num: 22, code: "DRA", c1: "#f4f4f4", c2: "#e0201f", c3: "#1a1a1a" },
    { num: 31, code: "TER", c1: "#ec4f97", c2: "#161616", c3: "#ffffff" },
  ];

  // Circuit furniture, in centreline metres (s). The main straight runs s = 0..300.
  const CFG = {
    finishS: 1088.0, // the finish line (timing line), on the west side after T5
    poleS: 166.0, // pole position slot on the main straight
    slotGap: 8.0,
    gridLat: 3.3,
    lightsOut: 6.0,
    laps: 8,
    pitLat: -16.5, // pit lane centre, metres right of the track centreline
    pitIn: [1265, 1326], // pit road leaves the track in the last corner
    pitLane: [20, 250], // straight part of the pit lane (s)
    pitOut: [250, 300], // pit exit road rejoins the track
    pitLimit: 22.2, // m/s, 80 km/h
    pitBoxLat: -19.5,
  };

  // Race script. keys: [time, delta] after the car's launch merges with the profile.
  // lat: [time, extra lateral offset] keys (metres, + = left of travel).
  const SCRIPT = {
    // P1 at the start, passed by car 7 into T1 at 2:08, second at the flag, 1.204 s behind.
    3: {
      grid: 1, react: 0.17, acc: 1.0,
      keys: [[30, -0.6], [58, -0.7], [87, -0.8], [100, -0.84], [116, -0.85], [122, -0.8], [126, -0.71], [128, -0.61],
        [129.5, -0.42], [131, -0.3], [136, -0.3], [145, -0.37], [174, -0.44], [203, -0.38], [233.204, -0.34], [240, -0.33]],
      finishAt: 233.204,
      lat: [[126.2, 0], [127.2, -0.8], [129.4, -3.6], [130.8, 0]],
    },
    // P2 until car 7 passes into T2 at 1:13.2; pits at the end of lap 7.
    11: {
      grid: 2, react: 0.22, mergeDelta: -0.13,
      keys: [[30, -0.22], [58, -0.3], [66, -0.31], [71.4, -0.27], [73.183, -0.12], [74.0, 0.05], [75.0, 0.2], [77, 0.25],
        [87, 0.35], [116, 0.75], [145, 1.15], [174, 1.45], [204.83, 1.75], [240, 2.2]],
      lat: [[71.5, 0], [72.3, 1.8], [73.0, 3.5], [75.6, 3.5], [77.4, 0]],
      pit: { lap: 7, boxS: 150, stop: 3.0, keys: [] },
    },
    // Starts P3, passes 11 at 1:13.2, takes the lead at 2:08, fastest lap on lap 6, wins at 3:52.000.
    7: {
      grid: 3, react: 0.15, mergeDelta: 0.29,
      keys: [[29, 0.27], [58.1, 0.01], [66, -0.03], [71.4, -0.03], [73.183, -0.12], [75, -0.17], [87.1, -0.25],
        [116.1, -0.51], [122, -0.56], [126, -0.59], [128, -0.61], [145.1, -0.77], [174.0, -1.08863], [203.0, -1.33],
        [232, -1.544], [240, -1.56]],
      finishAt: 232.0,
      lat: [[71.5, 0], [72.3, -5], [74.4, -5], [75.8, 0], [125.6, 0], [126.8, 6.5], [129.2, 6.5], [130.6, 0]],
    },
    // Bad start (16 and 9 get by), then the 287.6 km/h speed trap at 1:58.2.
    4: {
      grid: 4, react: 0.26, mergeDelta: 1.1,
      keys: [[30, 1.25], [50, 1.45], [58.6, 1.6], [60, 1.8], [62, 1.95], [87, 2.9], [100, 3.6], [118.05, 4.67],
        [130, 5.0], [145, 5.35], [175, 6.0], [205, 6.6], [240, 7.3]],
      lat: [[55.8, 0], [57.0, -2], [58.4, -4], [59.8, -4], [61, 0]],
    },
    16: {
      grid: 5, react: 0.19, mergeDelta: 0.7,
      keys: [[30, 0.9], [44, 0.95], [50, 1.0], [58, 1.25], [87, 1.9], [99.4, 2.25], [101.4, 2.35], [103, 2.6], [105, 2.8], [118, 3.1],
        [142, 3.6], [160, 4.1], [190, 4.9], [220, 5.7], [240, 6.1]],
      lat: [[100.0, 0], [100.8, -1.5], [101.6, -4.5], [103.0, -4.5], [104.2, 0]],
    },
    9: {
      grid: 6, react: 0.21, mergeDelta: 1.5,
      keys: [[30, 1.55], [44, 1.82], [50, 1.84], [55, 1.72], [58.6, 1.6], [60, 1.6], [62, 1.6], [87, 2.3], [97, 2.55], [99.4, 2.45],
        [101.4, 2.35], [103, 2.38], [105, 2.42], [118, 2.5], [142, 3.1], [160, 3.5], [190, 4.2], [220, 4.9], [240, 5.3]],
      lat: [[55.6, 0], [56.8, 6], [59.4, 6], [60.6, 0], [99.6, 0], [100.6, 6], [102.4, 6], [103.6, 0]],
    },
    // Spins at the hairpin exit from 2:21.80 to 2:23.40 and rejoins last.
    22: {
      grid: 7, react: 0.2, mergeDelta: 1.9,
      keys: [[30, 2.1], [58, 2.9], [87, 4.0], [118, 5.6], [4253 / 30, 6.62]],
      lat: [],
      spin: { t: 4253 / 30, dur: 4302 / 30 - 4253 / 30, dir: -1, turns: 1.0, latEnd: -10.5, go: 145.2, rejoin: 2.4,
        keys: [[200, 15.0], [240, 17.2]] },
    },
    31: {
      grid: 8, react: 0.23, mergeDelta: 2.3,
      keys: [[30, 2.5], [58, 3.4], [87, 4.6], [118, 6.4], [141.8, 7.55], [170, 8.2], [200, 8.9], [240, 9.6]],
      lat: [],
    },
  };

  const SAMPLE_HZ = 120;

  function smooth01(u) {
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    return u * u * (3 - 2 * u);
  }

  // Piecewise smoothstep through keys [[t, v], ...]; flat outside.
  function keyEval(keys, t) {
    if (!keys.length) return 0;
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i], b = keys[i + 1];
      if (t < b[0]) return a[1] + (b[1] - a[1]) * smooth01((t - a[0]) / (b[0] - a[0]));
    }
    return keys[keys.length - 1][1];
  }

  function build(script, cfg) {
    script = script || SCRIPT;
    cfg = Object.assign({}, CFG, cfg || {});
    const T = RT.build();
    const rl = RP.racingLine(T, 1.15);
    const P = RP.speedProfile(T, rl);
    const L = T.L, Tb = P.lap, n = T.n, step = T.step;
    const wrap = (s) => RT.wrapS(s, L);

    function trefAt(s) {
      const u = wrap(s) / step;
      const i = Math.floor(u), f = u - i;
      return P.tref[i] + (P.tref[i + 1] - P.tref[i]) * f;
    }
    function tcum(sAbs) {
      const lap = Math.floor(sAbs / L);
      return lap * Tb + trefAt(sAbs - lap * L);
    }
    const tF = tcum(cfg.finishS);
    const TrefD = (D) => tcum(cfg.finishS + D) - tF;
    function DofT(tau) {
      const target = tau + tF;
      const lap = Math.floor(target / Tb);
      const rem = target - lap * Tb;
      let lo = 0, hi = n;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (P.tref[mid] <= rem) lo = mid;
        else hi = mid;
      }
      const f = (rem - P.tref[lo]) / (P.tref[lo + 1] - P.tref[lo] || 1);
      const s = (lo + f) * step;
      return lap * L + s - cfg.finishS;
    }
    const vProf = (D) => RT.sampleArr(T, P.v, cfg.finishS + D);
    const lamRate = (D) => RT.sampleArr(T, P.lam, cfg.finishS + D) / step;
    const rlAt = (D) => RT.sampleArr(T, rl, cfg.finishS + D);
    const sOf = (D) => wrap(cfg.finishS + D);
    const Dfrom = (s, ref) => {
      // race distance of centreline s on the lap containing ref distance
      let D = wrap(s - cfg.finishS);
      const lapBase = Math.floor(ref / L) * L;
      D += lapBase;
      if (D < ref - L / 2) D += L;
      if (D > ref + L / 2) D -= L;
      return D;
    };

    // Integrate an acceleration run from (t0, D0, v0) until the speed meets the profile.
    function accelRun(t0, D0, v0, accScale, vCap) {
      const dt = 1 / 960;
      const out = [[t0, D0, v0]];
      let t = t0, D = D0, v = v0, moved = 0;
      for (let k = 0; k < 960 * 60; k++) {
        const prof = Math.min(vProf(D), vCap || 1e9);
        let nv = v + RP.accAt(v) * accScale * dt;
        let merged = false;
        if (nv >= prof) {
          nv = prof;
          merged = moved > 4;
        }
        const dD = ((v + nv) / 2) * dt / lamRate(D);
        D += dD;
        moved += dD;
        v = nv;
        t += dt;
        out.push([t, D, v]);
        if (merged && !vCap) break;
        if (vCap && nv >= vCap) break;
      }
      return out;
    }
    function runAt(run, t) {
      // linear interpolation inside an accelRun table (uniform dt)
      const t0 = run[0][0], dt = run.length > 1 ? run[1][0] - run[0][0] : 1;
      let i = Math.floor((t - t0) / dt);
      if (i < 0) return run[0];
      if (i >= run.length - 1) return run[run.length - 1];
      const a = run[i], b = run[i + 1], f = (t - a[0]) / (b[0] - a[0]);
      return [t, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }

    const cars = CARS.map((c) => Object.assign({}, c));
    const byNum = {};
    cars.forEach((c) => (byNum[c.num] = c));

    for (const car of cars) {
      const sc = script[car.num];
      car.sc = sc;
      const slotS = cfg.poleS - (sc.grid - 1) * cfg.slotGap;
      car.gridS = slotS;
      car.gridLat = sc.grid % 2 === 1 ? -cfg.gridLat : cfg.gridLat; // pole on the right, the line into T1
      car.D0 = wrap(slotS - cfg.finishS); // grid is past the finish line
      const tL = cfg.lightsOut + sc.react;
      let acc = sc.acc || 1;
      let run = accelRun(tL, car.D0, 0, acc);
      if (sc.mergeDelta != null) {
        // find the launch strength that puts this car at its scripted gap when it reaches T1
        let lo = 0.55, hi = 1.25;
        for (let it = 0; it < 26; it++) {
          acc = (lo + hi) / 2;
          run = accelRun(tL, car.D0, 0, acc);
          const l = run[run.length - 1];
          const dm = l[0] - TrefD(l[1]);
          if (dm > sc.mergeDelta) lo = acc;
          else hi = acc;
        }
      }
      car.acc = acc;
      const last = run[run.length - 1];
      car.launch = { t0: tL, run, tm: last[0], Dm: last[1] };
      car.deltaMerge = last[0] - TrefD(last[1]);
      let userKeys = (sc.keys || []).map((k) => k.slice());
      if (sc.finishAt != null) {
        // the car crosses the line for the last time exactly at finishAt
        const dFin = sc.finishAt - TrefD(cfg.laps * L);
        userKeys = userKeys.map((k) => (Math.abs(k[0] - sc.finishAt) < 1e-6 ? [k[0], dFin] : k));
      }
      car.keys = [[last[0], car.deltaMerge]].concat(userKeys.filter((k) => k[0] > last[0]));
      car.phases = [];
    }

    // Per-car sample tables at SAMPLE_HZ: D, lat, heading override (NaN = from motion), flags.
    const NS = DURATION * SAMPLE_HZ + 1;
    for (const car of cars) {
      const sc = car.sc;
      const D = new Float64Array(NS), lat = new Float64Array(NS), hov = new Float64Array(NS).fill(NaN);
      const flag = new Uint8Array(NS); // 1 = in pit lane, 2 = spinning, 4 = smoke source
      const latKeys = sc.lat || [];
      const deltaAt = (t) => keyEval(car.keys, t);
      // Optional special phases
      const spin = sc.spin || null;
      const pit = sc.pit || null;
      let relaunch = null, relaunchKeys = null, pitPlan = null;
      if (spin) {
        const ts = spin.t;
        const Ds = DofT(ts - deltaAt(ts));
        const eps = 1 / 240;
        const vs = (DofT(ts + eps - deltaAt(ts + eps)) - DofT(ts - eps - deltaAt(ts - eps))) / (2 * eps);
        const slide = (vs * spin.dur) / 2 * (spin.slideK || 1);
        const Dend = Ds + slide;
        const run = accelRun(spin.go, Dend, 0, car.acc * 0.92);
        const last = run[run.length - 1];
        relaunch = { Ds, vs, Dend, run, tm: last[0], Dm: last[1] };
        relaunchKeys = [[last[0], last[0] - TrefD(last[1])]].concat((spin.keys || []).filter((k) => k[0] > last[0]));
        car.spinInfo = relaunch;
      }
      if (pit) {
        // pit entry: the moment the car reaches the start of the pit road on lap pit.lap
        const DinTarget = Dfrom(cfg.pitIn[0], pit.lap * L - 60) ;
        // find time on the flow trajectory
        let lo = 0, hi = DURATION;
        for (let it = 0; it < 60; it++) {
          const mid = (lo + hi) / 2;
          if (DofT(mid - deltaAt(mid)) < DinTarget) lo = mid;
          else hi = mid;
        }
        const tIn = lo, DIn = DinTarget;
        const eps = 1 / 240;
        const vIn = (DofT(tIn + eps - deltaAt(tIn + eps)) - DofT(tIn - eps - deltaAt(tIn - eps))) / (2 * eps);
        const DlimIn = Dfrom(cfg.pitLane[0], DIn + 30);
        const Dbox = Dfrom(pit.boxS, DIn + 150);
        const DlimOut = Dfrom(cfg.pitLane[1], DIn + 300);
        // kinematic plan: brake to limit by DlimIn, cruise, brake to stop at Dbox, stop, go, cruise to DlimOut
        const bIn = 16, bBox = 9, aOut = 6.5, vl = cfg.pitLimit;
        const plan = [];
        let t = tIn, d = DIn, v = vIn;
        const dt = 1 / 960;
        while (d < Dbox - 0.02 && plan.length < 960 * 80) {
          const distToBox = Dbox - d;
          const vStopCap = Math.sqrt(2 * bBox * Math.max(distToBox, 0));
          const distToLim = DlimIn - d;
          const vLimCap = distToLim > 0 ? Math.sqrt(vl * vl + 2 * bIn * distToLim) : vl;
          let target = Math.min(vLimCap, vStopCap);
          let nv = v;
          if (v > target) nv = Math.max(target, v - (d < DlimIn ? bIn : bBox) * dt * 1.2);
          else nv = Math.min(target, v + 4 * dt);
          if (nv > target) nv = target;
          d += ((v + nv) / 2) * dt;
          v = nv;
          t += dt;
          plan.push([t, d, v]);
          if (v < 0.05 && distToBox < 0.6) break;
        }
        const tStop = t, Dstop = d;
        const tGo = tStop + pit.stop;
        t = tGo;
        v = 0;
        const plan2 = [];
        while (d < DlimOut) {
          const nv = Math.min(vl, v + aOut * dt);
          d += ((v + nv) / 2) * dt;
          v = nv;
          t += dt;
          plan2.push([t, d, v]);
        }
        const run = accelRun(t, d, v, car.acc);
        const last = run[run.length - 1];
        pitPlan = { tIn, DIn, vIn, plan, tStop, Dstop, tGo, plan2, run, tm: last[0], Dm: last[1], DlimIn, DlimOut, Dbox };
        relaunchKeys = [[last[0], last[0] - TrefD(last[1])]].concat((pit.keys || []).filter((k) => k[0] > last[0]));
        car.pitInfo = pitPlan;
      }
      const tablePick = (tab, t) => {
        // binary search on time in a [t, d, v] table
        let lo = 0, hi = tab.length - 1;
        if (t <= tab[0][0]) return tab[0];
        if (t >= tab[hi][0]) return tab[hi];
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (tab[mid][0] <= t) lo = mid;
          else hi = mid;
        }
        const a = tab[lo], b = tab[hi], f = (t - a[0]) / (b[0] - a[0]);
        return [t, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      };
      for (let k = 0; k < NS; k++) {
        const t = k / SAMPLE_HZ;
        let d, la = null;
        if (t < car.launch.t0) {
          d = car.D0;
        } else if (t < car.launch.tm) {
          d = runAt(car.launch.run, t)[1];
        } else if (spin && t >= spin.t) {
          const R = relaunch;
          if (t < spin.t + spin.dur) {
            const tau = t - spin.t;
            d = R.Ds + R.vs * tau - (R.vs * tau * tau) / (2 * spin.dur);
            d = R.Ds + (d - R.Ds) * (spin.slideK || 1);
            flag[k] |= 2;
          } else if (t < spin.go) {
            d = R.Dend;
          } else if (t < R.tm) {
            d = runAt(R.run, t)[1];
          } else {
            d = DofT(t - keyEval(relaunchKeys, t));
          }
        } else if (pit && t >= pitPlan.tIn) {
          const Q = pitPlan;
          if (t < Q.tStop) d = tablePick(Q.plan, t)[1];
          else if (t < Q.tGo) d = Q.Dstop;
          else if (t < Q.plan2[Q.plan2.length - 1][0]) d = tablePick(Q.plan2, t)[1];
          else if (t < Q.tm) d = runAt(Q.run, t)[1];
          else d = DofT(t - keyEval(relaunchKeys, t));
          flag[k] |= 1;
        } else {
          d = DofT(t - deltaAt(t));
        }
        D[k] = d;
        // lateral
        const s = sOf(d);
        let base = rlAt(d);
        if (t < car.launch.tm + 8) {
          // grid column blending into the racing line over the first 300 m
          const w = 1 - smooth01((d - car.D0) / 300);
          base = car.gridLat * w + base * (1 - w);
        }
        const lim = T.halfWidth[Math.floor(s / step) % n] - 1.15;
        lat[k] = Math.max(-lim, Math.min(lim, base + keyEval(latKeys, t)));
      }
      car.D = D;
      car.lat = lat;
      car.hov = hov;
      car.flag = flag;
      car.relaunchKeys = relaunchKeys;
    }

    // Spin: lateral slide and rotation for the spinning car.
    for (const car of cars) {
      const spin = car.sc.spin;
      if (!spin) continue;
      const R = car.spinInfo;
      const k0 = Math.round(spin.t * SAMPLE_HZ);
      const latStart = car.lat[k0];
      const kGo = Math.round(spin.go * SAMPLE_HZ);
      const kRe = Math.round((spin.go + spin.rejoin) * SAMPLE_HZ);
      for (let k = k0; k < NS; k++) {
        const t = k / SAMPLE_HZ;
        const tau = t - spin.t;
        const s = sOf(car.D[k]);
        const th = RT.headingAt(T, s);
        if (tau < spin.dur) {
          const u = tau / spin.dur;
          const e = 1 - Math.pow(1 - u, 2.2);
          car.lat[k] = latStart + (spin.latEnd - latStart) * smooth01(u * 1.15);
          car.hov[k] = th + spin.dir * spin.turns * 2 * Math.PI * e;
        } else if (k < kGo) {
          car.lat[k] = spin.latEnd;
          car.hov[k] = th + spin.dir * spin.turns * 2 * Math.PI;
        } else if (k < kRe) {
          const u = (k - kGo) / (kRe - kGo);
          const target = car.lat[k];
          car.lat[k] = spin.latEnd + (target - spin.latEnd) * smooth01(u);
        }
      }
    }

    // Pit lane lateral: follow the pit road geometry while flagged in the pit.
    const pitSpanIn = wrap(cfg.pitLane[0] - cfg.pitIn[0]);
    const pitSpanLane = cfg.pitLane[1] - cfg.pitLane[0];
    const pitSpanOut = cfg.pitOut[1] - cfg.pitOut[0];
    function pitLatAt(s) {
      // lateral of the pit road at centreline s (NaN where there is no pit road)
      const u = wrap(s - cfg.pitIn[0]);
      if (u <= pitSpanIn) return -6.2 + (cfg.pitLat + 6.2) * smooth01(u / pitSpanIn);
      if (u <= pitSpanIn + pitSpanLane) return cfg.pitLat;
      const v = u - pitSpanIn - pitSpanLane;
      if (v <= pitSpanOut) return cfg.pitLat + (-6.2 - cfg.pitLat) * smooth01(v / pitSpanOut);
      return NaN;
    }
    for (const car of cars) {
      if (!car.pitInfo) continue;
      const Q = car.pitInfo;
      for (let k = 0; k < NS; k++) {
        if (!(car.flag[k] & 1)) continue;
        const t = k / SAMPLE_HZ;
        const d = car.D[k];
        const s = sOf(d);
        let pl = pitLatAt(s);
        if (d < Q.DIn) pl = NaN;
        if (!isNaN(pl)) {
          // into the pit box: drift from the lane centre to the box line
          const dBox = Math.abs(d - Q.Dbox);
          if (dBox < 40) pl = pl + (cfg.pitBoxLat - cfg.pitLat) * (1 - smooth01(dBox / 40));
          // blend in from the racing line over the first metres of the pit road
          const into = d - Q.DIn;
          const w = smooth01(into / 45);
          car.lat[k] = car.lat[k] * (1 - w) + pl * w;
        } else {
          const after = d - Dfrom(cfg.pitOut[1], d);
          const w = smooth01(after / 60);
          car.lat[k] = -6.2 * (1 - w) + car.lat[k] * w;
          if (w >= 1) car.flag[k] &= ~1;
        }
      }
      // clear pit flag after full merge
    }

    // Positions in world space and headings
    for (const car of cars) {
      const X = new Float32Array(NS), Y = new Float32Array(NS), H = new Float32Array(NS), V = new Float32Array(NS);
      for (let k = 0; k < NS; k++) {
        const s = sOf(car.D[k]);
        const p = RT.pointAt(T, s, car.lat[k]);
        X[k] = p[0];
        Y[k] = p[1];
      }
      for (let k = 0; k < NS; k++) {
        const a = Math.max(0, k - 1), b = Math.min(NS - 1, k + 1);
        const dx = X[b] - X[a], dy = Y[b] - Y[a];
        const sp = Math.hypot(dx, dy) * SAMPLE_HZ / (b - a);
        V[k] = sp;
        if (!isNaN(car.hov[k])) H[k] = car.hov[k];
        else if (sp > 0.5) H[k] = Math.atan2(dy, dx);
        else H[k] = k > 0 ? H[k - 1] : RT.headingAt(T, sOf(car.D[k]));
      }
      // unwrap/smooth headings slightly
      car.X = X;
      car.Y = Y;
      car.H = H;
      car.V = V;
    }

    // Helpers for the renderer and the graphics
    function sampleIdx(t) {
      const u = Math.max(0, Math.min(NS - 1, t * SAMPLE_HZ));
      const i = Math.min(NS - 2, Math.floor(u));
      return [i, u - i];
    }
    function carAt(car, t) {
      const [i, f] = sampleIdx(t);
      const lerp = (arr) => arr[i] + (arr[i + 1] - arr[i]) * f;
      let h0 = car.H[i], h1 = car.H[i + 1];
      let dh = h1 - h0;
      while (dh > Math.PI) dh -= 2 * Math.PI;
      while (dh < -Math.PI) dh += 2 * Math.PI;
      return {
        x: lerp(car.X),
        y: lerp(car.Y),
        h: h0 + dh * f,
        v: lerp(car.V),
        D: lerp(car.D),
        lat: lerp(car.lat),
        flag: car.flag[i],
      };
    }
    function order(t) {
      const list = cars.map((c) => ({ car: c, D: carAt(c, t).D }));
      list.sort((a, b) => b.D - a.D);
      return list.map((e) => e.car);
    }
    // time at which a car first reaches race distance d (on its sample table)
    function timeAtD(car, d) {
      const D = car.D;
      let lo = 0, hi = NS - 1;
      if (D[hi] < d) return Infinity;
      // D is non-decreasing
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (D[mid] < d) lo = mid;
        else hi = mid;
      }
      const f = (d - D[lo]) / (D[hi] - D[lo] || 1);
      return (lo + f) / SAMPLE_HZ;
    }

    return {
      T, rl, P, L, Tb, cfg, cars, byNum, FPS, DURATION, SAMPLE_HZ,
      TrefD, DofT, sOf, Dfrom, vProf, carAt, order, timeAtD, keyEval, pitLatAt,
    };
  }

  G.RaceSim = { build, CARS, CFG, SCRIPT, FPS, DURATION, keyEval, smooth01 };
})(typeof window !== "undefined" ? window : globalThis);
