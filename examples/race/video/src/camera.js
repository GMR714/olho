/* The director: a list of shots and, for each, a camera path computed once from the race.
 * Follow shots smooth the target with a centred Gaussian (no lag on a steady car), so every
 * frame's camera is a pure function of time. Works in the page and in node tools. */
(function (G) {
  "use strict";
  const RT = G.RaceTrack;
  const HZ = 60; // camera samples per second
  const SCREEN_W = 1920, SCREEN_H = 1080;
  // where the action sits on screen: right of centre, clear of the tower on the left
  const ACTION = { x: 1110, y: 540, w: 1300, h: 760 };
  const D2R = Math.PI / 180;

  function smooth01(u) {
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    return u * u * (3 - 2 * u);
  }
  // keyframes [[t, v], ...] (or a plain number), smoothstep between keys
  function kf(keys, t) {
    if (typeof keys === "number") return keys;
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i], b = keys[i + 1];
      if (t < b[0]) return a[1] + (b[1] - a[1]) * smooth01((t - a[0]) / (b[0] - a[0]));
    }
    return keys[keys.length - 1][1];
  }
  function gauss(arr, sigmaSamples) {
    if (sigmaSamples <= 0) return arr.slice();
    const r = Math.ceil(sigmaSamples * 3);
    const w = [];
    let ws = 0;
    for (let k = -r; k <= r; k++) {
      const v = Math.exp(-(k * k) / (2 * sigmaSamples * sigmaSamples));
      w.push(v);
      ws += v;
    }
    const n = arr.length, out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, sw = 0;
      for (let k = -r; k <= r; k++) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        s += arr[j] * w[k + r];
        sw += w[k + r];
      }
      out[i] = s / sw;
    }
    return out;
  }

  // ------------------------------------------------------------------ the shot list
  // kind: follow (cars), fixed (center keys), wide (whole circuit), custom (target function)
  // rot: degrees of world heading that maps to screen-right. ppm: pixels per metre.
  function shotList(R) {
    const T = R.T;
    const P = (s, lat) => RT.pointAt(T, s, lat || 0);
    const fin = P(R.cfg.finishS, 0);
    const hairpin = [186, 44];
    return [
      { name: "grid", t0: 0, t1: 10, kind: "follow", cars: [3, 11, 7, 4, 16, 9, 22, 31], lead: 0.15, sigma: 0.9,
        ppm: [[0, 15.5], [5.8, 17], [8, 15], [10, 13.5]], rot: 0, fit: false, nudge: [[0, -7, 2], [6, 0, 0]] },
      { name: "leaders-T1", t0: 10, t1: 21, kind: "follow", cars: [3, 11, 7], lead: 0.35, sigma: 0.9,
        ppm: [[10, 13], [21, 12]], rot: [[10, -20], [21, -40]], fit: true },
      { name: "wide-1", t0: 21, t1: 31, kind: "fixed", center: [[21, -118, 50], [31, -112, 46]],
        ppm: [[21, 2.92], [31, 3.0]], rot: [[21, 23], [31, 25]] },
      { name: "follow-22", t0: 31, t1: 45, kind: "follow", cars: [22, 31, 9], weights: [2, 1, 0.6], lead: 0.35, sigma: 1.0,
        ppm: [[31, 13], [38, 14], [45, 13]], rot: [[31, 60], [37, 20], [45, 0]], fit: true },
      { name: "leaders-back", t0: 45, t1: 56, kind: "follow", cars: [3, 11, 7], lead: 0.3, sigma: 1.0,
        ppm: [[45, 11], [50, 12.5], [56, 11.5]], rot: [[45, 150], [49, 187], [56, 187]], fit: true },
      { name: "finish-area", t0: 56, t1: 64, kind: "fixed", center: [[56, fin[0] + 6, fin[1] - 10], [64, fin[0] + 4, fin[1] + 6]],
        ppm: [[56, 10.5], [64, 11.5]], rot: 90 },
      { name: "battle-7-11", t0: 64, t1: 79, kind: "follow", cars: [7, 11], lead: 0.3, sigma: 0.8,
        ppm: [[64, 13], [69, 15.5], [72, 17.5], [74.5, 17.5], [79, 14]], rot: [[64, 0], [69, 0], [72, -45], [79, -45]], fit: true },
      { name: "leaders-lap4", t0: 79, t1: 90, kind: "follow", cars: [3, 7], lead: 0.3, sigma: 1.0,
        ppm: [[79, 12], [90, 12.5]], rot: [[79, 187], [86, 160], [90, 120]], fit: true },
      { name: "wide-2", t0: 90, t1: 100, kind: "fixed", center: [[90, -110, 46], [100, -118, 50]],
        ppm: [[90, 3.0], [100, 2.92]], rot: [[90, 25], [100, 23]] },
      { name: "battle-16-9", t0: 100, t1: 112, kind: "follow", cars: [16, 9], lead: 0.3, sigma: 0.9,
        ppm: [[100, 14], [104, 16], [112, 13]], rot: [[100, 0], [103, 0], [106, -40], [112, -40]], fit: true },
      { name: "trap-4", t0: 112, t1: 124, kind: "follow", cars: [4], lead: 0.35, sigma: 1.0,
        ppm: [[112, 12], [118, 13], [124, 12]], rot: 187, fit: true },
      { name: "lead-fight", t0: 124, t1: 136, kind: "follow", cars: [7, 3], lead: 0.3, sigma: 0.8,
        ppm: [[124, 13], [127, 16.5], [130, 16.5], [136, 13]], rot: [[124, 0], [127.5, 0], [130.5, -45], [136, -45]], fit: true },
      { name: "hairpin", t0: 136, t1: 150, kind: "fixed", center: [[136, hairpin[0], hairpin[1]], [150, hairpin[0] + 6, hairpin[1] - 3]],
        ppm: [[136, 11.0], [150, 12.0]], rot: [[136, 0], [150, 3]] },
      { name: "wide-3", t0: 150, t1: 160, kind: "fixed", center: [[150, -124, 54], [160, -114, 50]],
        ppm: [[150, 2.88], [160, 2.98]], rot: [[150, 21], [160, 24]] },
      { name: "leaders-drone", t0: 160, t1: 172, kind: "follow", cars: [7, 3], lead: 0.3, sigma: 1.0,
        ppm: [[160, 13], [172, 12]], rot: [[160, 150], [164, 187], [172, 187]], fit: true },
      { name: "t6-t8", t0: 172, t1: 184, kind: "fixed", center: [[172, -276, 120], [184, -282, 126]],
        ppm: [[172, 10.5], [184, 11.5]], rot: [[172, 0], [184, -4]] },
      { name: "fastest-7", t0: 184, t1: 196, kind: "follow", cars: [7], lead: 0.35, sigma: 0.9,
        ppm: [[184, 14], [196, 13]], rot: [[184, 0], [186.5, 0], [189.5, -45], [196, -45]], fit: true },
      { name: "wide-4", t0: 196, t1: 204, kind: "fixed", center: [[196, -112, 48], [204, -118, 50]],
        ppm: [[196, 2.96], [204, 2.9]], rot: [[196, 24], [204, 22]] },
      { name: "radio-11", t0: 204, t1: 214, kind: "follow", cars: [11], lead: 0.3, sigma: 1.0,
        ppm: [[204, 13], [214, 13]], rot: [[204, 100], [208, 60], [214, 0]], fit: true },
      { name: "pit-stop", t0: 214, t1: 226, kind: "custom", target: "pit11", sigma: 1.2,
        ppm: [[214, 12], [226, 13]], rot: 0 },
      { name: "finish", t0: 226, t1: 240, kind: "custom", target: "finish7", sigma: 1.0,
        ppm: [[226, 12], [230, 12.5], [233, 14], [240, 14.5]], rot: [[226, 150], [240, 140]] },
    ];
  }

  // ------------------------------------------------------------------ build
  function buildCamera(R) {
    const T = R.T;
    const shots = shotList(R);
    const PAD = 3; // seconds of path computed beyond each end of a shot
    const fin = RT.pointAt(T, R.cfg.finishS, 0);

    function carPos(num, t) {
      const st = R.carAt(R.byNum[num], Math.max(0, Math.min(R.DURATION, t)));
      return st;
    }

    for (const sh of shots) {
      const ta = sh.t0 - PAD, tb = sh.t1 + PAD;
      const n = Math.round((tb - ta) * HZ) + 1;
      const X = new Float64Array(n), Y = new Float64Array(n), PPM = new Float64Array(n), ROT = new Float64Array(n);
      const FIT = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = ta + i / HZ;
        const tc = Math.max(sh.t0, Math.min(sh.t1, t)); // keyframes hold outside the shot
        let x = 0, y = 0;
        let rot = kf(sh.rot, tc) * D2R;
        let ppm = kf(sh.ppm, tc);
        let fitPPM = 1e9;
        if (sh.kind === "follow") {
          const ws = sh.weights || sh.cars.map(() => 1);
          let sw = 0, vx = 0, vy = 0;
          const pts = [];
          sh.cars.forEach((num, k) => {
            const st = carPos(num, t);
            x += st.x * ws[k];
            y += st.y * ws[k];
            vx += Math.cos(st.h) * st.v * ws[k];
            vy += Math.sin(st.h) * st.v * ws[k];
            sw += ws[k];
            pts.push([st.x, st.y]);
          });
          x /= sw;
          y /= sw;
          vx /= sw;
          vy /= sw;
          const lead = sh.lead || 0;
          x += vx * lead;
          y += vy * lead;
          if (sh.fit && pts.length > 1) {
            const c = Math.cos(rot), s = Math.sin(rot);
            let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
            for (const [px, py] of pts) {
              const u = (px - x) * c + (py - y) * s, v = -(px - x) * s + (py - y) * c;
              u0 = Math.min(u0, u); u1 = Math.max(u1, u);
              v0 = Math.min(v0, v); v1 = Math.max(v1, v);
            }
            const ext = Math.max(Math.abs(u0), Math.abs(u1)) * 2 + 18;
            const exv = Math.max(Math.abs(v0), Math.abs(v1)) * 2 + 14;
            fitPPM = Math.min(ACTION.w / ext, ACTION.h / exv);
          }
        } else if (sh.kind === "fixed") {
          const keys = sh.center;
          // interpolate centre keys [[t, x, y], ...]
          if (tc <= keys[0][0]) { x = keys[0][1]; y = keys[0][2]; }
          else if (tc >= keys[keys.length - 1][0]) { x = keys[keys.length - 1][1]; y = keys[keys.length - 1][2]; }
          else {
            for (let k = 0; k < keys.length - 1; k++) {
              const a = keys[k], b = keys[k + 1];
              if (tc < b[0]) {
                const u = (tc - a[0]) / (b[0] - a[0]);
                x = a[1] + (b[1] - a[1]) * u;
                y = a[2] + (b[2] - a[2]) * u;
                break;
              }
            }
          }
        } else if (sh.target === "pit11") {
          // the pit box of car 11, then the car as it leaves
          const st = carPos(11, t);
          const box = RT.pointAt(T, 150, R.cfg.pitLat + 2);
          const w = smooth01((t - 222.6) / 4.0);
          const near = smooth01((t - 214.5) / 4.5);
          const bx = box[0] + (st.x - box[0]) * (1 - near) * 0.65;
          const by = box[1] + (st.y - box[1]) * (1 - near) * 0.65;
          x = bx + (st.x + 18 - bx) * w;
          y = by + (st.y - 4 - by) * w;
        } else if (sh.target === "finish7") {
          const st = carPos(7, t);
          const w = smooth01((t - 228.4) / 2.8);
          const goal = [fin[0] + 2, fin[1] + 4];
          const lx = st.x + Math.cos(st.h) * st.v * 0.3, ly = st.y + Math.sin(st.h) * st.v * 0.3;
          x = lx + (goal[0] - lx) * w;
          y = ly + (goal[1] - ly) * w;
        }
        X[i] = x;
        Y[i] = y;
        PPM[i] = Math.min(ppm, fitPPM);
        ROT[i] = rot;
        FIT[i] = fitPPM;
      }
      const sig = (sh.sigma || 0) * HZ;
      sh.n = n;
      sh.ta = ta;
      sh.X = sh.kind === "fixed" ? X : gauss(X, sig);
      sh.Y = sh.kind === "fixed" ? Y : gauss(Y, sig);
      sh.PPM = sh.fit ? gauss(PPM, 0.9 * HZ) : PPM;
      sh.ROT = ROT;
      // screen offset: the target sits at ACTION.x,y instead of the centre; nudge keys in metres
      for (let i = 0; i < n; i++) {
        const t = ta + i / HZ;
        const tc = Math.max(sh.t0, Math.min(sh.t1, t));
        const ppm = sh.PPM[i], rot = sh.ROT[i];
        const ox = (ACTION.x - SCREEN_W / 2) / ppm, oy = (ACTION.y - SCREEN_H / 2) / ppm;
        const c = Math.cos(rot), s = Math.sin(rot);
        let dx = ox * c - oy * s, dy = ox * s + oy * c;
        if (sh.kind === "fixed") { dx = 0; dy = 0; }
        if (sh.nudge) {
          const nk = sh.nudge;
          const nx = kf(nk.map((k) => [k[0], k[1]]), tc), ny = kf(nk.map((k) => [k[0], k[2]]), tc);
          dx += nx;
          dy += ny;
        }
        sh.X[i] -= dx;
        sh.Y[i] -= dy;
      }
    }

    function shotIndexAt(t) {
      for (let i = shots.length - 1; i >= 0; i--) if (t >= shots[i].t0 - 1e-9) return i;
      return 0;
    }
    // helicopter float: slow, small, deterministic
    function floatAt(t) {
      const a = Math.sin(t * 0.83 + 1.3) * 0.6 + Math.sin(t * 1.91 + 0.4) * 0.3 + Math.sin(t * 3.7 + 2.2) * 0.1;
      const b = Math.sin(t * 0.67 + 2.9) * 0.6 + Math.sin(t * 2.33 + 1.1) * 0.3 + Math.sin(t * 4.1 + 0.7) * 0.1;
      const r = Math.sin(t * 0.51 + 0.2) * 0.7 + Math.sin(t * 1.37 + 1.9) * 0.3;
      return [a, b, r];
    }
    function at(si, t) {
      const sh = shots[si];
      const u = Math.max(0, Math.min(sh.n - 1.000001, (t - sh.ta) * HZ));
      const i = Math.floor(u), f = u - i;
      const lerp = (A) => A[i] + (A[i + 1] - A[i]) * f;
      const ppm = lerp(sh.PPM);
      const [fa, fb, fr] = floatAt(t);
      const amp = 3.2 / ppm; // about 3 px of drift
      return {
        x: lerp(sh.X) + fa * amp,
        y: lerp(sh.Y) + fb * amp,
        ppm,
        rot: lerp(sh.ROT) + fr * 0.0022,
        shot: si,
      };
    }
    // world -> screen
    function project(cam, x, y) {
      const c = Math.cos(cam.rot), s = Math.sin(cam.rot);
      const dx = x - cam.x, dy = y - cam.y;
      return [SCREEN_W / 2 + (dx * c + dy * s) * cam.ppm, SCREEN_H / 2 + (-dx * s + dy * c) * cam.ppm];
    }
    function matrix(cam) {
      const c = Math.cos(cam.rot), s = Math.sin(cam.rot);
      const a = cam.ppm * c, b = -cam.ppm * s, cc = cam.ppm * s, d = cam.ppm * c;
      return [a, b, cc, d, SCREEN_W / 2 - (a * cam.x + cc * cam.y), SCREEN_H / 2 - (b * cam.x + d * cam.y)];
    }

    // ---------------------------------------------------------------- the drone (E7)
    // A camera drone close to the helicopter crosses the frame; its shadow lies toward the sun's
    // shadow direction. The path is solved so body or shadow is on screen exactly from frame
    // 5012 to frame 5018 (with a trailing shutter of DRONE_SHUTTER frames).
    // drawn at scaleBody / scaleShadow of a 220 px sprite whose pixels reach 111 px from its centre;
    // rBody / rShadow are those reaches on screen plus a margin, for the visibility solve
    const DRONE = { f0: 5012, f1: 5018, shutter: 0.06, scaleBody: 1.16, scaleShadow: 1.06, rBody: 1.16 * 114, rShadow: 1.06 * 114 };
    {
      const tMid = 5015 / 30;
      const cam = at(shotIndexAt(tMid), tMid);
      // the sun's shadow direction (world 0.62, 0.5) on screen
      const c = Math.cos(cam.rot), s = Math.sin(cam.rot);
      const sx = 0.62 * c + 0.5 * s, sy = -0.62 * s + 0.5 * c;
      const sl = Math.hypot(sx, sy);
      const O = [(sx / sl) * 210, (sy / sl) * 210];
      // fly from the top-right to the lower-left, through the right half of the frame
      const dir = [-0.78, 0.62];
      const dl = Math.hypot(dir[0], dir[1]);
      const u = [dir[0] / dl, dir[1] / dl];
      const through = [1250, 470]; // the body passes here at mid-flight
      // An object at Q + u*k (k in px along the path) touches the screen while its bounding box
      // overlaps it: one interval of k per object; the drone is on screen over their union.
      function kRange(Q, r) {
        let k0 = -Infinity, k1 = Infinity;
        for (const [q, d, hi] of [[Q[0], u[0], SCREEN_W], [Q[1], u[1], SCREEN_H]]) {
          if (Math.abs(d) < 1e-9) {
            if (q + r <= 0 || q - r >= hi) return null;
            continue;
          }
          let a = (-r - q) / d, b = (hi + r - q) / d;
          if (a > b) [a, b] = [b, a];
          k0 = Math.max(k0, a);
          k1 = Math.min(k1, b);
        }
        return k0 < k1 ? [k0, k1] : null;
      }
      const kb = kRange(through, DRONE.rBody);
      const ks = kRange([through[0] + O[0], through[1] + O[1]], DRONE.rShadow);
      const K0 = Math.min(kb[0], ks[0]), K1 = Math.max(kb[1], ks[1]);
      // on screen from f = ENTER to f = EXIT (fractional frames). Frame 5011 samples up to 5011.0
      // and frame 5019 from 5018.94 (trailing shutter), so the first frame that shows it is 5012 and
      // the last is 5018, each with most of the drone or its shadow inside the picture
      const ENTER = 5011.06, EXIT = 5018.88;
      const v = (K1 - K0) / (EXIT - ENTER);
      DRONE.v = v;
      DRONE.shift = K0 - (ENTER - 5015) * v;
      DRONE.u = u;
      DRONE.through = through;
      DRONE.O = O;
      DRONE.enter = ENTER;
      DRONE.exit = EXIT;
      DRONE.kBody = kb;
      DRONE.kShadow = ks;
      DRONE.heading = Math.atan2(u[1], u[0]);
    }
    function droneAt(t) {
      // screen-space body centre and shadow centre at time t (fractional frames)
      const f = t * 30;
      const k = (f - 5015) * DRONE.v + DRONE.shift;
      const bx = DRONE.through[0] + DRONE.u[0] * k, by = DRONE.through[1] + DRONE.u[1] * k;
      return { bx, by, sx: bx + DRONE.O[0], sy: by + DRONE.O[1], heading: DRONE.heading };
    }

    return { shots, at, shotIndexAt, project, matrix, HZ, ACTION, DRONE, droneAt, kf };
  }

  G.RaceCamera = { buildCamera, smooth01 };
})(typeof window !== "undefined" ? window : globalThis);
