/* Racing line and speed profile for the circuit: a minimum-curvature line inside the track
 * edges, and the fastest speed along it for a car with the grip, brakes and power below.
 * Everything is computed once, deterministically, from the track geometry. */
(function (G) {
  "use strict";

  const CAR = {
    gripA0: 16.8, // m/s^2 mechanical lateral grip
    gripC: 0.006, // downforce: extra lateral grip per (m/s)^2
    brakeB0: 18.0,
    brakeC: 0.0055,
    accMax: 13.0, // traction-limited acceleration at low speed
    vTop: 99.0, // m/s, where drag would cancel the drive
  };

  function accAt(v) {
    const q = v / CAR.vTop;
    return Math.max(0, CAR.accMax * (1 - q * q));
  }
  function brkAt(v) {
    return CAR.brakeB0 + CAR.brakeC * v * v;
  }

  // Minimum-curvature racing line: lateral offsets r[i] (+ = left of travel) that minimise the
  // summed squared second differences of the line, inside the track edges (multi-scale descent).
  function racingLine(T, margin) {
    const n = T.n;
    const r = new Float64Array(n);
    const lim = new Float64Array(n);
    for (let i = 0; i < n; i++) lim[i] = T.halfWidth[i] - margin;
    const cx = new Float64Array(n), cy = new Float64Array(n);
    const px = new Float64Array(n), py = new Float64Array(n);
    const passes = [
      [64, 900],
      [32, 900],
      [16, 900],
      [8, 700],
      [4, 500],
    ];
    for (const [k, iters] of passes) {
      const alpha = 0.06;
      for (let it = 0; it < iters; it++) {
        for (let i = 0; i < n; i++) {
          px[i] = T.x[i] + T.nx[i] * r[i];
          py[i] = T.y[i] + T.ny[i] * r[i];
        }
        for (let i = 0; i < n; i++) {
          const a = (i - k + n) % n, b = (i + k) % n;
          cx[i] = px[a] - 2 * px[i] + px[b];
          cy[i] = py[a] - 2 * py[i] + py[b];
        }
        for (let i = 0; i < n; i++) {
          const a = (i - k + n) % n, b = (i + k) % n;
          const gx = cx[a] - 2 * cx[i] + cx[b];
          const gy = cy[a] - 2 * cy[i] + cy[b];
          let v = r[i] - alpha * (gx * T.nx[i] + gy * T.ny[i]);
          if (v > lim[i]) v = lim[i];
          if (v < -lim[i]) v = -lim[i];
          r[i] = v;
        }
      }
    }
    const out = new Float64Array(n);
    const h = 3;
    for (let i = 0; i < n; i++) {
      let s = 0, w = 0;
      for (let k = -h; k <= h; k++) {
        const ww = h + 1 - Math.abs(k);
        s += r[(i + k + n) % n] * ww;
        w += ww;
      }
      out[i] = Math.max(-lim[i], Math.min(lim[i], s / w));
    }
    return out;
  }

  // Speed profile along the racing line, indexed like the centreline.
  // Returns per-index: lam (line segment length i->i+1), v (m/s), and the reference clock
  // tref (seconds from index 0 for a car on a flying lap).
  function speedProfile(T, rl) {
    const n = T.n;
    const lx = new Float64Array(n), ly = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      lx[i] = T.x[i] + T.nx[i] * rl[i];
      ly[i] = T.y[i] + T.ny[i] * rl[i];
    }
    const lam = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      lam[i] = Math.hypot(lx[j] - lx[i], ly[j] - ly[i]);
    }
    // curvature of the line from heading change over +-3 samples
    const kap = new Float64Array(n);
    const hd = (i) => {
      const a = (i - 1 + n) % n, b = (i + 1) % n;
      return Math.atan2(ly[b] - ly[a], lx[b] - lx[a]);
    };
    for (let i = 0; i < n; i++) {
      const a = (i - 3 + n) % n, b = (i + 3) % n;
      let d = hd(b) - hd(a);
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      let len = 0;
      for (let k = -3; k < 3; k++) len += lam[(i + k + n) % n];
      kap[i] = d / len;
    }
    // smooth curvature slightly
    const ks = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -3; k <= 3; k++) s += Math.abs(kap[(i + k + n) % n]);
      ks[i] = s / 7;
    }
    const vmax = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const k = ks[i];
      vmax[i] = k > CAR.gripC ? Math.min(CAR.vTop, Math.sqrt(CAR.gripA0 / (k - CAR.gripC))) : CAR.vTop;
    }
    const v = Float64Array.from(vmax);
    // start the passes from the slowest point
    let i0 = 0;
    for (let i = 1; i < n; i++) if (vmax[i] < vmax[i0]) i0 = i;
    for (let rep = 0; rep < 3; rep++) {
      // forward: acceleration
      for (let k = 0; k < n; k++) {
        const i = (i0 + k) % n, j = (i + 1) % n;
        const vv = Math.sqrt(v[i] * v[i] + 2 * accAt(v[i]) * lam[i]);
        if (vv < v[j]) v[j] = vv;
      }
      // backward: braking
      for (let k = 0; k < n; k++) {
        const j = (i0 - k + n) % n, i = (j - 1 + n) % n;
        const vv = Math.sqrt(v[j] * v[j] + 2 * brkAt(v[j]) * lam[i]);
        if (vv < v[i]) v[i] = vv;
      }
    }
    const tref = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tref[i + 1] = tref[i] + (2 * lam[i]) / (v[i] + v[j]);
    }
    return { lx, ly, lam, kap: ks, v, vmax, tref, lap: tref[n] };
  }

  // A car launched from rest at index i0 (fractional allowed via s0): integrate along the line,
  // capped by the flying profile. Returns arrays of (t, s) samples from launch until it merges
  // (its speed meets the flying profile and stays on it).
  function launch(T, P, s0, accScale) {
    const n = T.n;
    const out = { t: [0], s: [s0], v: [0] };
    let s = s0, v = 0, t = 0;
    const dt = 1 / 600;
    let merged = false;
    for (let step = 0; step < 600 * 40; step++) {
      const prof = G.RaceTrack.sampleArr(T, P.v, s);
      const a = accAt(v) * accScale;
      let nv = v + a * dt;
      if (nv >= prof) {
        nv = prof;
        if (!merged && step > 10) {
          merged = true;
        }
      }
      // ds along centreline parameter: line length per centreline step
      const lamRate = G.RaceTrack.sampleArr(T, P.lam, s) / T.step; // line metres per centreline metre
      s += ((v + nv) / 2) * dt / lamRate;
      v = nv;
      t += dt;
      out.t.push(t);
      out.s.push(s);
      out.v.push(v);
      if (merged) break;
    }
    return out;
  }

  G.RaceProfile = { CAR, accAt, brkAt, racingLine, speedProfile, launch };
})(typeof window !== "undefined" ? window : globalThis);
