/* Corvane Park: the circuit geometry, in metres (x east, y south, as on screen).
 * A pure function of the constants below: the same file runs in the page and in node tools. */
(function (G) {
  "use strict";

  // Corner apexes of the circuit as a polygon, in driving order, each with its fillet radius (m).
  // Driving direction is counterclockwise on screen: east along the main straight at the bottom.
  const CORNERS = [
    { id: "T1", x: 140, y: 160, r: 24 }, // heavy braking at the end of the main straight, left
    { id: "T2", x: 140, y: 62, r: 30 }, // right, onto the short run to the hairpin
    { id: "T3", x: 212, y: 62, r: 17 }, // the hairpin, first half
    { id: "T4", x: 212, y: 28, r: 17 }, // the hairpin, second half
    { id: "T5", x: -330, y: -40, r: 32 }, // end of the back straight, left
    { id: "T6", x: -330, y: 96, r: 24 }, // left
    { id: "T7", x: -252, y: 96, r: 24 }, // right
    { id: "T8", x: -252, y: 160, r: 40 }, // last corner, left onto the main straight
  ];

  const DS = 1.0; // spacing of the resampled centreline, metres

  function filletPath(corners) {
    const n = corners.length;
    const pts = [];
    const info = [];
    for (let i = 0; i < n; i++) {
      const p = corners[(i - 1 + n) % n];
      const c = corners[i];
      const q = corners[(i + 1) % n];
      let d1x = c.x - p.x, d1y = c.y - p.y;
      let d2x = q.x - c.x, d2y = q.y - c.y;
      const l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
      d1x /= l1; d1y /= l1; d2x /= l2; d2y /= l2;
      const cross = d1x * d2y - d1y * d2x; // >0: turning clockwise on screen (right turn)
      const dot = Math.max(-1, Math.min(1, d1x * d2x + d1y * d2y));
      const theta = Math.acos(dot);
      const t = c.r * Math.tan(theta / 2);
      const ax = c.x - d1x * t, ay = c.y - d1y * t;
      const bx = c.x + d2x * t, by = c.y + d2y * t;
      // centre of the arc: from A along the normal toward the inside of the turn
      const sgn = cross > 0 ? 1 : -1; // right turn: centre on the right of travel
      // right normal of d1 in y-down coords is (-d1y, d1x)
      const cx = ax + sgn * -d1y * c.r, cy = ay + sgn * d1x * c.r;
      info.push({ ax, ay, bx, by, cx, cy, theta, sgn, t, l1, l2 });
    }
    for (let i = 0; i < n; i++) {
      const a = info[i];
      const prev = info[(i - 1 + n) % n];
      // straight from previous arc end to this arc start
      const sx = prev.bx, sy = prev.by;
      const len = Math.hypot(a.ax - sx, a.ay - sy);
      const steps = Math.max(1, Math.ceil(len / 0.25));
      for (let k = 0; k < steps; k++) {
        pts.push([sx + ((a.ax - sx) * k) / steps, sy + ((a.ay - sy) * k) / steps]);
      }
      // arc
      const a0 = Math.atan2(a.ay - a.cy, a.ax - a.cx);
      const arcLen = corners[i].r * a.theta;
      const asteps = Math.max(2, Math.ceil(arcLen / 0.25));
      for (let k = 0; k < asteps; k++) {
        const ang = a0 + a.sgn * a.theta * (k / asteps);
        pts.push([a.cx + Math.cos(ang) * corners[i].r, a.cy + Math.sin(ang) * corners[i].r]);
      }
    }
    return { pts, info };
  }

  function cumulative(pts) {
    const s = new Float64Array(pts.length + 1);
    for (let i = 1; i <= pts.length; i++) {
      const a = pts[i - 1], b = pts[i % pts.length];
      s[i] = s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return s;
  }

  function resampleClosed(pts, ds) {
    const s = cumulative(pts);
    const L = s[pts.length];
    const n = Math.round(L / ds);
    const step = L / n;
    const x = new Float64Array(n), y = new Float64Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const target = i * step;
      while (s[j + 1] < target) j++;
      const a = pts[j], b = pts[(j + 1) % pts.length];
      const f = (target - s[j]) / (s[j + 1] - s[j] || 1);
      x[i] = a[0] + (b[0] - a[0]) * f;
      y[i] = a[1] + (b[1] - a[1]) * f;
    }
    return { x, y, L, step };
  }

  function smoothClosed(x, y, half) {
    const n = x.length;
    const ox = new Float64Array(n), oy = new Float64Array(n);
    // triangular kernel moving average
    let wsum = 0;
    for (let k = -half; k <= half; k++) wsum += half + 1 - Math.abs(k);
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0;
      for (let k = -half; k <= half; k++) {
        const w = half + 1 - Math.abs(k);
        const j = (i + k + n) % n;
        sx += x[j] * w;
        sy += y[j] * w;
      }
      ox[i] = sx / wsum;
      oy[i] = sy / wsum;
    }
    return { x: ox, y: oy };
  }

  // Heading (radians, screen convention: 0 = east, +pi/2 = south) and curvature (+ = left turn).
  function frame(x, y, step) {
    const n = x.length;
    const tx = new Float64Array(n), ty = new Float64Array(n), hd = new Float64Array(n), k = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n, b = (i + 1) % n;
      let dx = x[b] - x[a], dy = y[b] - y[a];
      const l = Math.hypot(dx, dy) || 1;
      tx[i] = dx / l;
      ty[i] = dy / l;
      hd[i] = Math.atan2(ty[i], tx[i]);
    }
    for (let i = 0; i < n; i++) {
      const a = (i - 2 + n) % n, b = (i + 2) % n;
      let d = hd[b] - hd[a];
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      k[i] = -d / (4 * step); // heading decreasing on screen = left turn = positive
    }
    return { tx, ty, hd, k };
  }

  function wrapS(s, L) {
    s %= L;
    return s < 0 ? s + L : s;
  }

  function build() {
    const { pts } = filletPath(CORNERS);
    let r = resampleClosed(pts, 0.5);
    const sm = smoothClosed(r.x, r.y, 14); // ~7 m triangular: easement into every corner
    r = resampleClosed(Array.from(sm.x, (v, i) => [v, sm.y[i]]), DS);
    const { x, y, L, step } = r;
    const n = x.length;
    const f = frame(x, y, step);
    // left normal in y-down coords: (ty, -tx)
    const nx = new Float64Array(n), ny = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      nx[i] = f.ty[i];
      ny[i] = -f.tx[i];
    }
    const T = { x, y, L, step, n, tx: f.tx, ty: f.ty, hd: f.hd, k: f.k, nx, ny, corners: CORNERS };
    T.halfWidth = new Float64Array(n).fill(6.5);
    return T;
  }

  // Interpolated sample of any per-index array at distance s (wrapping).
  function sampleArr(T, arr, s) {
    const u = wrapS(s, T.L) / T.step;
    const i = Math.floor(u), f = u - i;
    const a = arr[i % T.n], b = arr[(i + 1) % T.n];
    return a + (b - a) * f;
  }

  // Point at distance s with lateral offset lat (metres, + = left of travel).
  function pointAt(T, s, lat) {
    const u = wrapS(s, T.L) / T.step;
    const i = Math.floor(u) % T.n, f = u - Math.floor(u);
    const j = (i + 1) % T.n;
    const x = T.x[i] + (T.x[j] - T.x[i]) * f;
    const y = T.y[i] + (T.y[j] - T.y[i]) * f;
    const nx = T.nx[i] + (T.nx[j] - T.nx[i]) * f;
    const ny = T.ny[i] + (T.ny[j] - T.ny[i]) * f;
    const l = Math.hypot(nx, ny) || 1;
    return [x + (nx / l) * lat, y + (ny / l) * lat];
  }

  function headingAt(T, s) {
    const u = wrapS(s, T.L) / T.step;
    const i = Math.floor(u) % T.n, f = u - Math.floor(u);
    const j = (i + 1) % T.n;
    const tx = T.tx[i] + (T.tx[j] - T.tx[i]) * f;
    const ty = T.ty[i] + (T.ty[j] - T.ty[i]) * f;
    return Math.atan2(ty, tx);
  }

  // Nearest centreline distance for a world point (brute force with a hint window).
  function project(T, px, py, hint, win) {
    let best = -1, bd = Infinity;
    const n = T.n;
    if (hint == null) {
      for (let i = 0; i < n; i++) {
        const d = (T.x[i] - px) ** 2 + (T.y[i] - py) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    } else {
      const h = Math.round(wrapS(hint, T.L) / T.step);
      for (let k = -win; k <= win; k++) {
        const i = (h + k + n) % n;
        const d = (T.x[i] - px) ** 2 + (T.y[i] - py) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
    // refine on the segment
    const i = best, j = (best + 1) % n, h0 = (best - 1 + n) % n;
    const seg = (a, b) => {
      const ax = T.x[a], ay = T.y[a], bx = T.x[b], by = T.y[b];
      const vx = bx - ax, vy = by - ay;
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
      const qx = ax + vx * t, qy = ay + vy * t;
      return { d: (qx - px) ** 2 + (qy - py) ** 2, s: a * T.step + t * T.step };
    };
    const r1 = seg(i, j), r2 = seg(h0, i);
    const r = r1.d <= r2.d ? r1 : r2;
    // signed lateral (+ left)
    const s = r.s;
    const [cx, cy] = pointAt(T, s, 0);
    const k = Math.round(wrapS(s, T.L) / T.step) % n;
    const lat = (px - cx) * T.nx[k] + (py - cy) * T.ny[k];
    return { s: wrapS(s, T.L), lat, d: Math.sqrt(r.d) };
  }

  G.RaceTrack = { build, sampleArr, pointAt, headingAt, project, wrapS, CORNERS };
})(typeof window !== "undefined" ? window : globalThis);
