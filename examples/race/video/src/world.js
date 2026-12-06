/* Corvane Park, the place: everything that does not move, described in world metres and drawn
 * into cached tiles at the zoom the camera needs. Built once from the track and a fixed seed. */
(function (G) {
  "use strict";
  const RT = G.RaceTrack, SP = G.RaceSprites;
  const SUN = [0.62, 0.5]; // shadow offset per metre of height (toward south-east)

  // The circuit's furniture lines as pure numbers: corners, run-offs and the barrier laterals.
  // Shared by the painter and by node tools that check the layout for loops.
  function layout(R) {
    const T = R.T, L = T.L, n = T.n, hw = 6.5;
    const corners = [];
    {
      let inC = false, a = 0, sg = 0;
      for (let i = 0; i <= n; i++) {
        const k = T.k[i % n];
        const on = Math.abs(k) > 0.0105;
        if (on && !inC) { inC = true; a = i; sg = Math.sign(k); }
        else if ((!on || Math.sign(k) !== sg) && inC) {
          inC = false;
          if (i - a > 6) corners.push({ a, b: i, sg });
          if (on) { inC = true; a = i; sg = Math.sign(k); }
        }
      }
    }
    const kAbsMax = (a, b) => {
      let m = 0;
      for (let i = a; i <= b; i++) m = Math.max(m, Math.abs(T.k[((i % n) + n) % n]));
      return m;
    };
    const isNear = (s, tgt, d) => Math.abs(((s - tgt + L * 1.5) % L) - L / 2) < d;
    // distance, along each side's normal, to another part of the circuit: furniture on that side
    // must stop before the halfway line or it runs into the other part's
    const gapL = new Float64Array(n).fill(400), gapR = new Float64Array(n).fill(400);
    for (let i = 0; i < n; i++) {
      const px = T.x[i], py = T.y[i], nx = T.nx[i], ny = T.ny[i], tx = T.tx[i], ty = T.ty[i];
      for (let j = 0; j < n; j++) {
        let ds = Math.abs(i - j);
        ds = Math.min(ds, n - ds);
        if (ds < 70) continue;
        const dx = T.x[j] - px, dy = T.y[j] - py;
        const along = dx * nx + dy * ny, tang = dx * tx + dy * ty;
        if (Math.abs(tang) > Math.abs(along) * 0.7 + 6) continue;
        if (along > 0) gapL[i] = Math.min(gapL[i], along);
        else gapR[i] = Math.min(gapR[i], -along);
      }
    }
    const minSmooth = (a, h) => {
      const o = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let m = Infinity;
        for (let k = -h; k <= h; k++) m = Math.min(m, a[(i + k + n) % n]);
        o[i] = m;
      }
      return o;
    };
    const GL = minSmooth(gapL, 10), GR = minSmooth(gapR, 10);
    const gapAt = (side, s) => RT.sampleArr(T, side > 0 ? GL : GR, s);
    const runoffs = [];
    for (const c of corners) {
      const kmax = kAbsMax(c.a, c.b);
      const mid = (c.a + c.b) / 2;
      const ro = {
        s0: c.a - 2, s1: c.b + 26, side: -c.sg, c, kmax,
        depth: Math.max(10, Math.min(19, 7 + 260 * kmax)),
        kind: isNear(mid, 350, 30) || isNear(mid, 1056, 40) ? "asphalt" : "gravel",
      };
      // the last corner's outside is the pit entry road: no run-off there
      if (isNear(mid, 1295, 30)) ro.kind = "none";
      const depth = ro.depth;
      ro.wfn = ro.kind === "none" ? () => hw : (s) => {
        const a = Math.max(0, Math.min(1, (s - ro.s0) / 18));
        const b = Math.max(0, Math.min(1, (ro.s1 - s) / 24));
        const u = Math.min(a * a * (3 - 2 * a), b * b * (3 - 2 * b));
        return Math.min(hw + 2.2 + (depth - 2.2) * u, Math.max(hw + 2.4, gapAt(ro.side, s) / 2 - 4.5));
      };
      runoffs.push(ro);
    }
    // barrier laterals: widened behind run-offs, capped on the inside of corners (an offset
    // curve past the centre of curvature loops back on itself), smoothed, capped again
    const BASE = hw + 8.5;
    const bl = new Float64Array(n).fill(BASE), br = new Float64Array(n).fill(BASE);
    for (const ro of runoffs) {
      if (ro.kind === "none") continue;
      for (let s = Math.floor(ro.s0 - 4); s <= Math.ceil(ro.s1 + 4); s++) {
        const i = ((s % n) + n) % n;
        const need = ro.wfn(s) + 3.5;
        if (ro.side > 0) bl[i] = Math.max(bl[i], need);
        else br[i] = Math.max(br[i], need);
      }
    }
    // the cap uses the curvature smoothed over the neighbourhood the barrier spans
    const kS = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let k = -12; k <= 12; k++) {
        const v = T.k[(i + k + n) % n];
        if (Math.abs(v) > Math.abs(m)) m = v;
      }
      kS[i] = m;
    }
    const insideCap = (arr, side) => {
      const G2 = side > 0 ? GL : GR;
      for (let i = 0; i < n; i++) {
        const k = kS[i];
        if (Math.sign(k) === side && Math.abs(k) > 1e-4) arr[i] = Math.min(arr[i], 0.6 / Math.abs(k));
        arr[i] = Math.min(arr[i], Math.max(hw + 2.5, G2[i] / 2 - 1.0));
      }
    };
    const maxAvg = (a, h) => {
      const o = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let m = 0;
        for (let k = -h; k <= h; k++) m = Math.max(m, a[(i + k + n) % n]);
        o[i] = m;
      }
      return boxAvg(o, h);
    };
    const boxAvg = (a, h) => {
      const o = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = -h; k <= h; k++) s += a[(i + k + n) % n];
        o[i] = s / (2 * h + 1);
      }
      return o;
    };
    insideCap(bl, 1);
    insideCap(br, -1);
    let BL = maxAvg(bl, 8), BR = maxAvg(br, 8);
    for (let it = 0; it < 4; it++) {
      insideCap(BL, 1);
      insideCap(BR, -1);
      BL = boxAvg(BL, 5);
      BR = boxAvg(BR, 5);
    }
    insideCap(BL, 1);
    insideCap(BR, -1);
    return { corners, runoffs, BL, BR, hw, isNear, GL, GR };
  }

  function buildWorld(R) {
    const T = R.T, cfg = R.cfg, L = T.L, n = T.n;
    const hw = 6.5;
    const rnd = SP.mulberry32(20261206);
    const W = { items: [], cell: 32, index: new Map(), R, overhead: [], hw };
    let nextId = 0;
    function add(layer, x0, y0, x1, y1, draw) {
      const it = { id: nextId++, L: layer, x0, y0, x1, y1, draw };
      W.items.push(it);
      const c = W.cell;
      for (let gx = Math.floor(x0 / c); gx <= Math.floor(x1 / c); gx++)
        for (let gy = Math.floor(y0 / c); gy <= Math.floor(y1 / c); gy++) {
          const k = gx + "," + gy;
          let a = W.index.get(k);
          if (!a) W.index.set(k, (a = []));
          a.push(it);
        }
      return it;
    }
    function bboxOf(pts, pad) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of pts) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
      pad = pad || 0;
      return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    }
    function pathOf(pts, close) {
      const p = new Path2D();
      p.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
      if (close !== false) p.closePath();
      return p;
    }
    const P = (s, lat) => RT.pointAt(T, s, lat);
    const wrap = (s) => RT.wrapS(s, L);
    // polygon between two lateral functions over [s0, s1] (s1 may exceed L)
    function ribbonPts(s0, s1, la, lb, step) {
      step = step || 1;
      const a = [], b = [];
      const N = Math.max(1, Math.ceil((s1 - s0) / step));
      for (let i = 0; i <= N; i++) {
        const s = s0 + ((s1 - s0) * i) / N;
        a.push(P(s, typeof la === "function" ? la(s) : la));
        b.push(P(s, typeof lb === "function" ? lb(s) : lb));
      }
      return a.concat(b.reverse());
    }
    function ribbon(layer, s0, s1, la, lb, style, chunk) {
      chunk = chunk || 30;
      for (let c0 = s0; c0 < s1; c0 += chunk) {
        const c1 = Math.min(s1, c0 + chunk);
        const pts = ribbonPts(Math.max(s0, c0 - 0.6), Math.min(s1, c1 + 0.6), la, lb, 1);
        const path = pathOf(pts);
        const [x0, y0, x1, y1] = bboxOf(pts, 1);
        add(layer, x0, y0, x1, y1, (ctx, ppm) => style(ctx, path, ppm, c0));
      }
    }
    function polyline(s0, s1, lat, step) {
      const pts = [];
      const N = Math.max(1, Math.ceil((s1 - s0) / (step || 1)));
      for (let i = 0; i <= N; i++) {
        const s = s0 + ((s1 - s0) * i) / N;
        pts.push(P(s, typeof lat === "function" ? lat(s) : lat));
      }
      return pts;
    }
    function strokeLine(layer, s0, s1, lat, width, color, chunk, extra) {
      chunk = chunk || 40;
      for (let c0 = s0; c0 < s1; c0 += chunk) {
        const c1 = Math.min(s1, c0 + chunk + 0.5);
        const pts = polyline(c0, c1, lat, 1);
        const path = pathOf(pts, false);
        const [x0, y0, x1, y1] = bboxOf(pts, width + 2);
        add(layer, x0, y0, x1, y1, (ctx, ppm) => {
          ctx.lineWidth = width;
          ctx.strokeStyle = color;
          ctx.lineJoin = "round";
          ctx.stroke(path);
          if (extra) extra(ctx, path, ppm);
        });
      }
    }

    function mips(src, ppm) {
      const chain = [{ c: src, ppm }];
      let cur = src, p = ppm;
      while (p / 2 >= 1.5 && cur.width > 8) {
        const c = SP.canvas(Math.max(1, Math.round(cur.width / 2)), Math.max(1, Math.round(cur.height / 2)));
        const x = c.getContext("2d");
        x.imageSmoothingQuality = "high";
        x.drawImage(cur, 0, 0, c.width, c.height);
        p /= 2;
        chain.push({ c, ppm: p });
        cur = c;
      }
      return chain;
    }
    function pickMip(chain, ppm) {
      let best = chain[0];
      for (const m of chain) if (m.ppm >= ppm * 0.98) best = m;
      return best;
    }

    // ---------------------------------------------------------------- textures (patterns)
    const tex = {};
    tex.grain = SP.grainCanvas(256, 7, (r) => {
      const v = Math.floor(r * 255);
      return [v, v, v, 255];
    });
    tex.mottle = SP.noiseCanvas(256, 11, 5, 4, (v) => {
      const k = Math.floor(40 + v * 200);
      return [k, k, k, 255];
    });
    tex.grassFine = SP.noiseCanvas(256, 21, 4, 16, (v, i) => {
      const r2 = ((i * 2654435761) >>> 0) / 4294967296;
      const k = 0.82 + v * 0.3 + (r2 - 0.5) * 0.16;
      return [Math.floor(90 * k), Math.floor(128 * k), Math.floor(62 * k), 255];
    });
    tex.gravel = SP.grainCanvas(256, 31, (r, rr) => {
      const j = rr();
      const base = j < 0.14 ? 135 : j > 0.9 ? 245 : 195 + r * 35;
      return [Math.floor(base), Math.floor(base * 0.94), Math.floor(base * 0.84), 255];
    });
    const big = SP.noiseCanvas(256, 41, 5, 3, (v) => {
      const k = Math.floor(v * 255);
      return [k, k, k, 255];
    });
    tex.big = big;
    // dry, yellow-brown patches in the grass (alpha only where the noise is high)
    tex.dry = SP.noiseCanvas(256, 57, 5, 5, (v) => {
      const a = Math.max(0, Math.min(1, (v - 0.56) * 3.2));
      return [150, 138, 88, Math.floor(a * 255)];
    });
    // worn, darker grass close to fences and paths
    tex.patchy = SP.noiseCanvas(256, 63, 4, 8, (v) => {
      const a = Math.max(0, Math.min(1, (v - 0.5) * 2.5));
      return [48, 66, 30, Math.floor(a * 255)];
    });
    W.tex = tex;
    W.patterns = null; // created lazily per context

    let patSeq = 0;
    function pat(ctx, img, metresPerTexel, rot) {
      // world-anchored pattern; cache on the context
      ctx.__pats = ctx.__pats || new Map();
      const key = img.__id || (img.__id = "p" + ++patSeq);
      const k2 = key + ":" + metresPerTexel + ":" + (rot || 0);
      let p = ctx.__pats.get(k2);
      if (!p) {
        p = ctx.createPattern(img, "repeat");
        let m = new DOMMatrix().scale(metresPerTexel, metresPerTexel);
        if (rot) m = new DOMMatrix().rotate(rot).multiply(m);
        p.setTransform(m);
        ctx.__pats.set(k2, p);
      }
      return p;
    }
    W.pat = pat;

    // ---------------------------------------------------------------- the track surface
    const asphalt = (ctx, path, ppm) => {
      ctx.fillStyle = "#53575c";
      ctx.fill(path);
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.26;
      ctx.fillStyle = pat(ctx, tex.mottle, 0.55);
      ctx.fill(path);
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = pat(ctx, tex.big, 2.4);
      ctx.fill(path);
      ctx.globalCompositeOperation = "source-over";
      if (ppm >= 5) {
        ctx.globalAlpha = 0.12;
        ctx.globalCompositeOperation = "overlay";
        ctx.fillStyle = pat(ctx, tex.grain, ppm >= 10 ? 0.05 : 0.12);
        ctx.fill(path);
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.globalAlpha = 1;
    };
    ribbon(5, 0, L, -hw, hw, asphalt, 26);

    // rubbered racing line: a dark soft band along the line, stronger in braking zones
    const rl = R.rl;
    const rlAt = (s) => RT.sampleArr(T, rl, s);
    const vAt = (s) => RT.sampleArr(T, R.P.v, s);
    for (let c0 = 0; c0 < L; c0 += 24) {
      const c1 = Math.min(L, c0 + 24.6);
      const pts = polyline(c0, c1, rlAt, 1);
      const path = pathOf(pts, false);
      const [x0, y0, x1, y1] = bboxOf(pts, 4);
      add(6, x0, y0, x1, y1, (ctx) => {
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(18,18,20,0.17)";
        ctx.lineWidth = 3.6;
        ctx.stroke(path);
        ctx.strokeStyle = "rgba(12,12,14,0.2)";
        ctx.lineWidth = 1.7;
        ctx.stroke(path);
      });
    }
    for (const side of [1, -1]) {
      ribbon(6, 0, L, side * (hw - 1.4), side * (hw - 0.35), (ctx, path) => {
        ctx.fillStyle = "rgba(205,200,188,0.07)";
        ctx.fill(path);
      }, 40);
    }
    // braking-zone tyre marks: thin dark streaks before each slow corner
    {
      const r2 = SP.mulberry32(77);
      for (let i = 0; i < n; i++) {
        const v0 = R.P.v[i], v1 = R.P.v[(i + 8) % n];
        if (v1 < v0 - 4 && R.P.v[(i + 40) % n] < v0 * 0.75) {
          if (r2() > 0.35) continue;
          const s0 = i, len = 10 + r2() * 26;
          const off = (r2() - 0.5) * 2.2;
          for (const side of [-0.85, 0.85]) {
            const pts = polyline(s0, s0 + len, (s) => rlAt(s) + off + side + Math.sin(s * 0.7) * 0.05, 1);
            const path = pathOf(pts, false);
            const a = 0.05 + r2() * 0.08;
            const [x0, y0, x1, y1] = bboxOf(pts, 1);
            add(6, x0, y0, x1, y1, (ctx) => {
              ctx.strokeStyle = `rgba(10,10,10,${a})`;
              ctx.lineWidth = 0.28;
              ctx.stroke(path);
            });
          }
        }
      }
    }
    // repair patches
    for (let k = 0; k < 26; k++) {
      const s = rnd() * L, lat = (rnd() - 0.5) * 9, len = 3 + rnd() * 9, wid = 1.2 + rnd() * 2.4;
      const pts = ribbonPts(s, s + len, lat - wid / 2, lat + wid / 2, 1);
      const path = pathOf(pts);
      const [x0, y0, x1, y1] = bboxOf(pts, 0.5);
      const shadeA = rnd() < 0.5 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.07)";
      add(6, x0, y0, x1, y1, (ctx) => {
        ctx.fillStyle = shadeA;
        ctx.fill(path);
      });
    }

    // ---------------------------------------------------------------- corners: kerbs & run-off
    const LY = layout(R);
    const corners = LY.corners;
    W.corners = corners;
    const kerbBlocks = (s0, s1, side, w0, w1, layerA) => {
      // side: +1 left, -1 right; blocks 1.5 m long, alternating red/white
      const blocks = [];
      const len = 1.5;
      const N = Math.max(2, Math.round((s1 - s0) / len));
      for (let i = 0; i < N; i++) {
        const a = s0 + ((s1 - s0) * i) / N, b = s0 + ((s1 - s0) * (i + 1)) / N;
        const ramp = (s) => {
          const u = Math.min(1, Math.min(s - s0, s1 - s) / 6);
          return w0 + (w1 - w0) * u;
        };
        const pts = ribbonPts(a, b, (s) => side * (hw - 0.05), (s) => side * (hw + ramp(s)), 0.5);
        blocks.push([pathOf(pts), i % 2 === 0, pts]);
      }
      const all = blocks.flatMap((b) => b[2]);
      const [x0, y0, x1, y1] = bboxOf(all, 0.5);
      add(layerA || 7, x0, y0, x1, y1, (ctx) => {
        for (const [p, red] of blocks) {
          ctx.fillStyle = red ? "#c62a22" : "#ecebe6";
          ctx.fill(p);
        }
        // inner shade to give the kerb its raised edge
        ctx.lineWidth = 0.12;
        ctx.strokeStyle = "rgba(0,0,0,0.25)";
        for (const [p] of blocks) ctx.stroke(p);
      });
    };
    for (const c of corners) {
      const len = c.b - c.a;
      const inside = c.sg; // left turn (k>0): inside is left (+)
      const apexA = c.a + len * 0.2, apexB = c.b - len * 0.2;
      kerbBlocks(apexA - 3, apexB + 3, inside, 1.1, 1.1);
      kerbBlocks(c.a + len * 0.6, c.b + 12, -inside, 1.5, 1.5); // exit kerb, outside
      kerbBlocks(c.a - 10, c.a + len * 0.2, -inside, 1.1, 1.1); // entry kerb, outside
    }
    const runoffs = LY.runoffs;
    const isNear = LY.isNear;
    W.runoffs = runoffs;
    for (const ro of runoffs) {
      const depth = ro.depth;
      const wfn = ro.wfn;
      if (ro.kind === "none") continue;
      if (ro.kind === "asphalt") {
        ribbon(3, ro.s0, ro.s1, (s) => ro.side * (hw + 1.4), (s) => ro.side * wfn(s), (ctx, path) => {
          ctx.fillStyle = "#5f6367";
          ctx.fill(path);
          ctx.globalAlpha = 0.22;
          ctx.globalCompositeOperation = "multiply";
          ctx.fillStyle = pat(ctx, tex.mottle, 1.1);
          ctx.fill(path);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
        }, 16);
        // painted bands next to the kerb: green then blue-grey
        ribbon(4, ro.s0 + 4, ro.s1 - 6, (s) => ro.side * (hw + 1.4), (s) => ro.side * Math.min(wfn(s), hw + 4.4), (ctx, path) => {
          ctx.fillStyle = "#2e7a4c";
          ctx.fill(path);
        }, 16);
        ribbon(4, ro.s0 + 8, ro.s1 - 10, (s) => ro.side * Math.min(wfn(s), hw + 4.4), (s) => ro.side * Math.min(wfn(s), hw + 6.6), (ctx, path) => {
          ctx.fillStyle = "#3d5f86";
          ctx.fill(path);
        }, 16);
      } else {
        ribbon(3, ro.s0, ro.s1, (s) => ro.side * (hw + 2.0), (s) => ro.side * wfn(s), (ctx, path, ppm) => {
          ctx.fillStyle = "#b8ad97";
          ctx.fill(path);
          ctx.globalCompositeOperation = "multiply";
          ctx.globalAlpha = ppm >= 6 ? 0.55 : 0.3;
          ctx.fillStyle = pat(ctx, tex.gravel, ppm >= 10 ? 0.03 : 0.08);
          ctx.fill(path);
          ctx.globalAlpha = 0.25;
          ctx.fillStyle = pat(ctx, tex.mottle, 0.9);
          ctx.fill(path);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
          // darker rim where the stones meet the grass
          ctx.strokeStyle = "rgba(90,80,60,0.25)";
          ctx.lineWidth = 0.6;
          ctx.stroke(path);
        }, 16);
        // a few soft tracks from cars that went off
        for (let k = 0; k < 2; k++) {
          const off = hw + 4 + k * 3.5 + rnd() * 2;
          const a0 = ro.s0 + 10 + rnd() * 10, a1 = a0 + 14 + rnd() * 14;
          strokeLine(4, a0, Math.min(a1, ro.s1 - 8), (s) => ro.side * Math.min(off + (s - a0) * 0.18, wfn(s) - 1), 0.5, "rgba(105,92,70,0.22)", 40);
        }
      }
    }

    // ---------------------------------------------------------------- white lines
    strokeLine(7, 0, L, hw - 0.2, 0.32, "#efeee8", 40);
    strokeLine(7, 0, L, -(hw - 0.2), 0.32, "#efeee8", 40);

    // ---------------------------------------------------------------- pit lane
    const pitLat = (s) => R.pitLatAt(wrap(s));
    const pIn = cfg.pitIn[0];
    const pitEnd = cfg.pitOut[1] + L; // unwrap: pit road runs from pIn through 0 to pitOut[1]
    const pitHalf = (s) => {
      const u = wrap(s - pIn);
      const ramp = Math.min(1, u / 40, (pitEnd - pIn - u) / 30);
      return 1.8 + 4.2 * Math.max(0, ramp);
    };
    ribbon(5, pIn, pitEnd, (s) => pitLat(s) - pitHalf(s), (s) => pitLat(s) + pitHalf(s), (ctx, path) => {
      ctx.fillStyle = "#55595e";
      ctx.fill(path);
      ctx.globalAlpha = 0.14;
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = pat(ctx, tex.mottle, 1.1);
      ctx.fill(path);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }, 24);
    // pit lane lines: fast-lane divider and edges
    const laneS0 = cfg.pitLane[0], laneS1 = cfg.pitLane[1];
    strokeLine(7, laneS0, laneS1, cfg.pitLat - 0.6, 0.18, "rgba(240,240,236,0.85)", 40);
    strokeLine(7, pIn + 10, pitEnd - 8, (s) => pitLat(s) + pitHalf(s) - 0.25, 0.2, "rgba(240,240,236,0.8)", 40);
    strokeLine(7, pIn + 10, pitEnd - 8, (s) => pitLat(s) - pitHalf(s) + 0.25, 0.2, "rgba(240,240,236,0.8)", 40);
    // speed limit lines across the pit lane
    for (const s of [laneS0 + 4, laneS1 - 4]) {
      const a = P(s, cfg.pitLat - 6), b = P(s, cfg.pitLat + 6);
      add(7, Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1, (ctx) => {
        ctx.strokeStyle = "#f2f2ee";
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      });
    }

    // ---------------------------------------------------------------- grid, start and finish lines
    for (let g = 0; g < 8; g++) {
      const s = cfg.poleS - g * cfg.slotGap;
      const lat = g % 2 === 0 ? -cfg.gridLat : cfg.gridLat;
      const f = s + 2.9;
      const pts = [P(f - 1.1, lat - 1.45), P(f, lat - 1.45), P(f, lat + 1.45), P(f - 1.1, lat + 1.45)];
      const np = P(s + 4.6, lat);
      const hh = RT.headingAt(T, s);
      const [x0, y0, x1, y1] = bboxOf(pts.concat([np]), 3);
      add(7, x0, y0, x1, y1, (ctx) => {
        ctx.strokeStyle = "#efeee8";
        ctx.lineWidth = 0.24;
        ctx.lineJoin = "miter";
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < 4; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.stroke();
        ctx.save();
        ctx.translate(np[0], np[1]);
        ctx.rotate(hh + Math.PI / 2);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = "#efeee8";
        ctx.font = "700 1.5px Oswald";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(g + 1), 0, 0);
        ctx.restore();
      });
    }
    {
      // start line across the track just ahead of pole
      const s = cfg.poleS + 3;
      const a = P(s, -hw), b = P(s, hw);
      add(7, Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1, (ctx) => {
        ctx.strokeStyle = "#f2f1ec";
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      });
      // finish line: chequered band 1.6 m deep across the track
      const sf = cfg.finishS;
      const cells = [];
      const nC = 16, cw = (2 * hw) / nC;
      for (let i = 0; i < nC; i++)
        for (let j = 0; j < 2; j++) {
          const la = -hw + i * cw, lb = la + cw;
          const sa = sf - 0.8 + j * 0.8, sb = sa + 0.8;
          cells.push([pathOf([P(sa, la), P(sb, la), P(sb, lb), P(sa, lb)]), (i + j) % 2 === 0]);
        }
      const fp = [P(sf - 1, -hw), P(sf + 1, hw)];
      const [x0, y0, x1, y1] = bboxOf(fp, 3);
      add(7, x0, y0, x1, y1, (ctx) => {
        for (const [p, black] of cells) {
          ctx.fillStyle = black ? "#17181a" : "#f2f2ee";
          ctx.fill(p);
        }
      });
    }

    // ---------------------------------------------------------------- barriers
    const BL2 = LY.BL, BR2 = LY.BR;
    W.BL = BL2;
    W.BR = BR2;
    const blAt = (s) => RT.sampleArr(T, BL2, s), brAt = (s) => RT.sampleArr(T, BR2, s);
    const pitZone = (s) => {
      const u = wrap(s - (pIn - 8));
      return u < pitEnd - pIn + 8 + 10;
    };
    function barrierRun(sideSign, s0, s1, latFn, kind) {
      const chunk = 30;
      for (let c0 = s0; c0 < s1; c0 += chunk) {
        const c1 = Math.min(s1, c0 + chunk + 0.4);
        const pts = polyline(c0, c1, (s) => sideSign * latFn(s), 1);
        const path = pathOf(pts, false);
        const sh = pts.map(([x, y]) => [x + SUN[0] * 1.0, y + SUN[1] * 1.0]);
        const spath = pathOf(sh, false);
        const tyrePts = kind === "tyres" ? polyline(c0, c1, (s) => sideSign * (latFn(s) - 1.0), 1) : null;
        const tpath = tyrePts ? pathOf(tyrePts, false) : null;
        const bandPath = tyrePts ? pathOf(polyline(c0, c1, (s) => sideSign * (latFn(s) - 1.9), 1), false) : null;
        const [x0, y0, x1, y1] = bboxOf(pts, 3);
        add(8, x0, y0, x1, y1, (ctx) => {
          ctx.strokeStyle = "rgba(0,0,0,0.22)";
          ctx.lineWidth = kind === "wall" ? 1.2 : 0.7;
          ctx.stroke(spath);
        });
        add(9, x0, y0, x1, y1, (ctx, ppm) => {
          if (tpath) {
            ctx.strokeStyle = "#1a1b1d";
            ctx.lineWidth = 1.7;
            ctx.stroke(tpath);
            if (ppm >= 8) {
              ctx.setLineDash([0.5, 0.14]);
              ctx.strokeStyle = "#2a2c30";
              ctx.lineWidth = 1.3;
              ctx.stroke(tpath);
              ctx.setLineDash([]);
            }
            // conveyor-belt facing in front of the tyres
            ctx.strokeStyle = "#2f5fb3";
            ctx.lineWidth = 0.3;
            ctx.stroke(bandPath);
          }
          ctx.strokeStyle = kind === "wall" ? "#d4d2cb" : "#b4b9bf";
          ctx.lineWidth = kind === "wall" ? 0.8 : 0.34;
          ctx.stroke(path);
          if (ppm >= 8 && kind !== "wall") {
            ctx.setLineDash([0.16, 3.84]);
            ctx.strokeStyle = "#4e535a";
            ctx.lineWidth = 0.55;
            ctx.stroke(path);
            ctx.setLineDash([]);
          }
        });
        if (kind !== "wall") {
          const fpts = polyline(c0, c1, (s) => sideSign * (latFn(s) + 1.5), 1);
          const fpath = pathOf(fpts, false);
          add(9, x0 - 2, y0 - 2, x1 + 2, y1 + 2, (ctx, ppm) => {
            if (ppm < 5) return;
            ctx.strokeStyle = "rgba(55,60,66,0.5)";
            ctx.lineWidth = 0.1;
            ctx.stroke(fpath);
            if (ppm >= 10) {
              ctx.setLineDash([0.12, 2.88]);
              ctx.strokeStyle = "rgba(40,44,50,0.8)";
              ctx.lineWidth = 0.3;
              ctx.stroke(fpath);
              ctx.setLineDash([]);
            }
          });
        }
      }
    }
    const isTyreZone = (s, side) => runoffs.some((ro) => ro.kind !== "none" && ro.side === side && s >= ro.s0 + 6 && s <= ro.s1 - 2);
    {
      let s = 0;
      while (s < L) {
        const tz = isTyreZone(s, 1);
        let e = s;
        while (e < L && isTyreZone(e, 1) === tz) e += 2;
        barrierRun(1, s, Math.min(e, L) + 0.5, blAt, tz ? "tyres" : "armco");
        s = e;
      }
    }
    {
      let s = cfg.pitOut[1] + 10;
      const end = pIn - 4;
      while (s < end) {
        const tz = isTyreZone(s, -1);
        let e = s;
        while (e < end && isTyreZone(e, -1) === tz) e += 2;
        barrierRun(-1, s, Math.min(e, end) + 0.5, brAt, tz ? "tyres" : "armco");
        s = e;
      }
    }
    // pit wall between the track and the pit lane, on a concrete apron
    ribbon(4, -46, cfg.pitOut[0] + 8, -(hw + 0.4), -(hw + 4.1), (ctx, path) => {
      ctx.fillStyle = "#8d9093";
      ctx.fill(path);
    }, 30);
    barrierRun(-1, -40, cfg.pitOut[0] + 4, () => hw + 2.9, "wall");
    // the pit-wall stands where the teams' engineers sit
    for (let i = 0; i < 9; i++) {
      const s0 = 150 + (i - 4) * 24 - 3;
      const pts = ribbonPts(s0, s0 + 6, -(hw + 2.2), -(hw + 3.6), 1);
      const path = pathOf(pts);
      const [x0, y0, x1, y1] = bboxOf(pts, 2);
      add(10, x0, y0, x1, y1, (ctx) => {
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.save();
        ctx.translate(SUN[0] * 2.2, SUN[1] * 2.2);
        ctx.fill(path);
        ctx.restore();
        ctx.fillStyle = "#2b2f35";
        ctx.fill(path);
        ctx.strokeStyle = "#4b5059";
        ctx.lineWidth = 0.12;
        ctx.stroke(path);
      });
    }

    // ---------------------------------------------------------------- sponsor boards
    const BRANDS = [
      ["KORAVI", "#e8edf2", "#0b2f6b"],
      ["BRAXEN TYRES", "#121417", "#f2f2f2"],
      ["VARNELL", "#b3121f", "#ffffff"],
      ["QUELLO", "#ffffff", "#c2161d"],
      ["ZENTARO", "#0d5c46", "#f4f4f4"],
      ["FALKIR OIL", "#0e1f3d", "#f0f0f0"],
      ["ORVANE", "#f4f4f4", "#101418"],
      ["APEX SPRINT", "#16181c", "#ffffff"],
    ];
    W.BRANDS = BRANDS;
    function board(s, side, latFn, brand, len) {
      const lat = side * (latFn(s) - 0.9);
      const c = P(s, lat);
      const h = RT.headingAt(T, s);
      const [txt, bg, fg] = brand;
      add(9, c[0] - len, c[1] - len, c[0] + len, c[1] + len, (ctx, ppm) => {
        ctx.save();
        ctx.translate(c[0], c[1]);
        ctx.rotate(h + (side > 0 ? 0 : Math.PI));
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.fillRect(-len / 2 + 0.25, -0.3, len, 1.15);
        ctx.fillStyle = bg;
        ctx.fillRect(-len / 2, -0.55, len, 1.1);
        if (ppm >= 4) {
          ctx.fillStyle = fg;
          ctx.font = `700 0.78px Oswald`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const tw = ctx.measureText(txt).width;
          const sc = Math.min(1, (len - 0.6) / tw);
          ctx.scale(sc, 1);
          ctx.fillText(txt, 0, 0.04);
        }
        ctx.restore();
      });
    }
    {
      let bi = 0;
      for (let s = 10; s < L; s += 34) {
        if (rnd() < 0.3) continue;
        const brand = BRANDS[bi++ % BRANDS.length];
        board(s, 1, blAt, brand, 7.5 + rnd() * 3);
        const sR = s + 17;
        if (!pitZone(sR)) board(sR, -1, brAt, BRANDS[(bi + 3) % BRANDS.length], 7.5 + rnd() * 3);
      }
    }

    // ---------------------------------------------------------------- braking countdown boards
    for (const c of corners) {
      const v0 = RT.sampleArr(T, R.P.v, c.a - 60);
      if (v0 < 55) continue; // only after fast straights
      const side = -c.sg;
      for (const [d, bars] of [[150, 3], [100, 2], [50, 1]]) {
        const s0 = c.a - 6 - d;
        const lat = side > 0 ? blAt(s0) - 1.6 : -(brAt(s0) - 1.6);
        const p = P(s0, lat);
        const h = RT.headingAt(T, s0);
        add(9, p[0] - 3, p[1] - 3, p[0] + 3, p[1] + 3, (ctx) => {
          ctx.save();
          ctx.translate(p[0], p[1]);
          ctx.rotate(h);
          ctx.fillStyle = "rgba(0,0,0,0.3)";
          ctx.fillRect(-0.45 + 0.5, -1.2 + 0.4, 0.9, 2.4);
          ctx.fillStyle = "#f2f2ef";
          ctx.fillRect(-0.45, -1.2, 0.9, 2.4);
          ctx.fillStyle = "#16181b";
          for (let b = 0; b < bars; b++) ctx.fillRect(-0.45, -0.9 + b * 0.7, 0.9, 0.32);
          ctx.restore();
        });
      }
    }

    // ---------------------------------------------------------------- painted run-off logos
    function groundText(x, y, rot, size, txt, color, alpha, layer) {
      const w = txt.length * size * 0.62;
      add(layer || 4, x - w, y - w, x + w, y + w, (ctx, ppm) => {
        if (ppm < 2) return;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.font = `700 ${size}px Oswald`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(txt, 0, 0);
        ctx.restore();
      });
    }
    for (const ro of runoffs) {
      if (ro.kind !== "asphalt") continue;
      const sm = (ro.s0 + ro.s1) / 2;
      const p = P(sm, ro.side * (hw + 9.5));
      const h = RT.headingAt(T, sm);
      groundText(p[0], p[1], h + (ro.side > 0 ? 0 : Math.PI), 3.6, "KORAVI", "#f2f2ee", 0.5);
    }

    // ---------------------------------------------------------------- buildings, stands, paddock
    function box(layer, x, y, w, h, rot, drawFn) {
      const r = Math.hypot(w, h) / 2 + 1;
      add(layer, x - r, y - r, x + r, y + r, (ctx, ppm) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot || 0);
        drawFn(ctx, w, h, ppm);
        ctx.restore();
      });
    }
    function shadowBox(x, y, w, h, rot, height, alpha, layer) {
      // shadow of a box of the given height, as the box footprint swept toward the sun offset
      const dx = SUN[0] * height, dy = SUN[1] * height;
      const c = Math.cos(rot || 0), s = Math.sin(rot || 0);
      const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
      const all = corners.concat(corners.map(([u, v]) => [u + dx, v + dy]));
      // convex hull of the 8 points
      const hull = convexHull(all);
      const path = pathOf(hull);
      const [x0, y0, x1, y1] = bboxOf(hull, 1);
      add(layer || 8, x0, y0, x1, y1, (ctx) => {
        ctx.fillStyle = `rgba(8,14,10,${alpha || 0.38})`;
        ctx.fill(path);
      });
    }
    function convexHull(pts) {
      pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = [];
      for (const p of pts) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
        lower.push(p);
      }
      const upper = [];
      for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
        upper.push(p);
      }
      upper.pop();
      lower.pop();
      return lower.concat(upper);
    }
    W.shadowBox = shadowBox;

    function roof(ctx, w, h, ppm, base, seed) {
      const r = SP.mulberry32(seed);
      ctx.fillStyle = base;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      // panel seams
      if (ppm >= 4) {
        ctx.strokeStyle = "rgba(0,0,0,0.08)";
        ctx.lineWidth = 0.12;
        for (let x = -w / 2 + 3; x < w / 2; x += 3) {
          ctx.beginPath();
          ctx.moveTo(x, -h / 2);
          ctx.lineTo(x, h / 2);
          ctx.stroke();
        }
      }
      // rooftop units
      for (let k = 0; k < Math.floor(w / 9); k++) {
        const ux = -w / 2 + 3 + r() * (w - 8), uy = -h / 2 + 2 + r() * (h - 6), uw = 1.5 + r() * 3, uh = 1.2 + r() * 2;
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(ux + 0.5, uy + 0.4, uw, uh);
        ctx.fillStyle = r() < 0.5 ? "#c9cdd1" : "#a7adb3";
        ctx.fillRect(ux, uy, uw, uh);
      }
      ctx.strokeStyle = "rgba(0,0,0,0.3)";
      ctx.lineWidth = 0.25;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    }

    // pit building with garages along the pit lane (south side of the main straight)
    const pitY = P(150, cfg.pitLat)[1];
    W.pitY = pitY;
    const garageW = 24, nGar = 9;
    // car 11's garage (index 4) faces its pit box at s = 150
    const garageX0 = P(150, cfg.pitLat)[0] - 4 * garageW - garageW / 2;
    const garageOrder = [3, 7, 16, 9, 11, 4, 22, 31, 0];
    W.garages = [];
    for (let i = 0; i < nGar; i++) {
      const gx = garageX0 + i * garageW + garageW / 2;
      const num = garageOrder[i];
      const car = R.cars.find((c) => c.num === num);
      W.garages.push({ x: gx, num });
      // pit box marking on the working lane
      box(7, gx, pitY + 3.2, 10, 4.2, 0, (ctx) => {
        ctx.fillStyle = car ? car.c1 : "#777";
        ctx.globalAlpha = 0.22;
        ctx.fillRect(-5, -2.1, 10, 4.2);
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = "#efeee8";
        ctx.lineWidth = 0.15;
        ctx.strokeRect(-5, -2.1, 10, 4.2);
        ctx.globalAlpha = 1;
      });
      // garage apron and door
      box(10, gx, pitY + 7.2, garageW - 0.6, 2.4, 0, (ctx, w, h) => {
        ctx.fillStyle = "#3b3f45";
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = car ? car.c1 : "#6b7076";
        ctx.globalAlpha = 0.85;
        ctx.fillRect(-w / 2 + 0.8, -h / 2 + 0.3, w - 1.6, 0.6);
        ctx.globalAlpha = 1;
      });
    }
    const bldX = garageX0 + (nGar * garageW) / 2, bldW = nGar * garageW, bldH = 16, bldY = pitY + 8.4 + bldH / 2;
    shadowBox(bldX, bldY, bldW, bldH, 0, 9, 0.4);
    box(10, bldX, bldY, bldW, bldH, 0, (ctx, w, h, ppm) => roof(ctx, w, h, ppm, "#d5d6d3", 5));
    // race control tower at the east end of the pit building
    const towerX = garageX0 + bldW + 14, towerY = pitY + 15;
    shadowBox(towerX, towerY, 22, 26, 0, 24, 0.42);
    box(10, towerX, towerY, 22, 26, 0, (ctx, w, h, ppm) => {
      roof(ctx, w, h, ppm, "#c4c8cc", 9);
      ctx.fillStyle = "rgba(40,60,80,0.55)";
      ctx.fillRect(-w / 2, -h / 2, w, 2.4);
    });
    // paddock: asphalt apron behind the pit building with trucks and motorhomes
    const padY0 = bldY + bldH / 2 + 2, padY1 = padY0 + 72;
    add(2, garageX0 - 20, padY0, garageX0 + bldW + 40, padY1, (ctx) => {
      ctx.fillStyle = "#5f6368";
      ctx.fillRect(garageX0 - 20, padY0, bldW + 60, padY1 - padY0);
      ctx.globalAlpha = 0.12;
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = pat(ctx, tex.mottle, 1.4);
      ctx.fillRect(garageX0 - 20, padY0, bldW + 60, padY1 - padY0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    });
    for (let i = 0; i < nGar - 1; i++) {
      const gx = garageX0 + i * garageW + garageW / 2;
      const car = R.cars.find((c) => c.num === garageOrder[i]);
      for (const dx of [-5.5, 5.5]) {
        const tx = gx + dx, ty = padY0 + 14;
        shadowBox(tx, ty, 2.6, 16.5, 0, 4, 0.36);
        box(12, tx, ty, 2.6, 16.5, 0, (ctx, w, h) => {
          ctx.fillStyle = "#e9ebec";
          ctx.fillRect(-w / 2, -h / 2, w, h);
          ctx.fillStyle = car.c1;
          ctx.fillRect(-w / 2, -h / 2 + 2.6, w, 1.4);
          ctx.fillStyle = "#2a2d31";
          ctx.fillRect(-w / 2, h / 2 - 2.8, w, 2.8);
          ctx.strokeStyle = "rgba(0,0,0,0.25)";
          ctx.lineWidth = 0.1;
          ctx.strokeRect(-w / 2, -h / 2, w, h);
        });
      }
      // hospitality unit
      const hx = gx, hy = padY0 + 40;
      shadowBox(hx, hy, 14, 9, 0, 6, 0.36);
      box(12, hx, hy, 14, 9, 0, (ctx, w, h, ppm) => {
        ctx.fillStyle = "#f1f1ef";
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = car.c1;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(-w / 2, -h / 2, w, 1.2);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgba(0,0,0,0.2)";
        ctx.lineWidth = 0.12;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      });
    }

    // grandstands: seat rows with a crowd and a roof over the back rows
    function grandstand(cx, cy, w, h, rot, seats, roofFrac, seed, occupancy) {
      const r = SP.mulberry32(seed);
      const ppm = 20;
      const cw = Math.ceil(w * ppm), ch = Math.ceil(h * ppm);
      const c = SP.canvas(cw, ch);
      const x = c.getContext("2d");
      x.fillStyle = "#9a9ea2";
      x.fillRect(0, 0, cw, ch);
      const ROW = 0.8;
      const rows = Math.floor(h / ROW);
      const hair = ["#2a2019", "#1b1917", "#4a3524", "#6b4a2f", "#a98652", "#87837d", "#3a2c22", "#2a2019"];
      const cloth = ["#f1f1ee", "#e9e9e6", "#20242a", "#2b3442", "#5b6470", "#8a1f22", "#244a86", "#3f6b4a", "#c9c3b6", "#ff6a13", "#1f5bd8", "#6d6f73", "#151618", "#d24c3c"];
      const caps = ["#f4f4f2", "#c62a22", "#151618", "#244a86", "#ff6a13"];
      const occ = occupancy || 0.86;
      for (let i = 0; i < rows; i++) {
        const y = i * ROW * ppm;
        x.fillStyle = SP.shade(seats, (r() - 0.5) * 0.06 - (i % 2) * 0.05);
        x.fillRect(0, y, cw, 0.5 * ppm);
        x.fillStyle = "rgba(0,0,0,0.28)";
        x.fillRect(0, y + 0.5 * ppm, cw, 0.3 * ppm);
        for (let px = 0.3 * ppm; px < cw - 2; px += 0.5 * ppm) {
          // stairs every 18 m stay empty
          const m = px / ppm;
          if (m % 18 < 1.4) continue;
          if (r() > occ) continue;
          const ox = (r() - 0.5) * 0.12 * ppm, oy = (r() - 0.5) * 0.08 * ppm;
          const cx2 = px + ox, cy2 = y + 0.3 * ppm + oy;
          x.fillStyle = cloth[Math.floor(r() * cloth.length)];
          x.beginPath();
          x.ellipse(cx2, cy2 + 0.08 * ppm, 0.22 * ppm, 0.15 * ppm, 0, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = r() < 0.22 ? caps[Math.floor(r() * caps.length)] : hair[Math.floor(r() * hair.length)];
          x.beginPath();
          x.arc(cx2, cy2 - 0.02 * ppm, 0.11 * ppm, 0, Math.PI * 2);
          x.fill();
        }
      }
      // stairs
      for (let ax = 18 * ppm; ax < cw; ax += 18 * ppm) {
        x.fillStyle = "#adb0b3";
        x.fillRect(ax - 0.1 * ppm, 0, 1.2 * ppm, ch);
        x.fillStyle = "rgba(0,0,0,0.18)";
        for (let yy = 0; yy < ch; yy += 0.4 * ppm) x.fillRect(ax - 0.1 * ppm, yy, 1.2 * ppm, 1);
      }
      // a little grain so it reads as a photo, not a pattern
      const img = x.getImageData(0, 0, cw, ch);
      for (let i = 0; i < img.data.length; i += 4) {
        const k = (r() - 0.5) * 18;
        img.data[i] = Math.max(0, Math.min(255, img.data[i] + k));
        img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + k));
        img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + k));
      }
      x.putImageData(img, 0, 0);
      const chain = mips(c, ppm);
      const roofH = h * roofFrac;
      shadowBox(cx, cy, w, h, rot, 6, 0.32);
      box(10, cx, cy, w, h, rot, (ctx, ww, hh, ppmNow) => {
        ctx.drawImage(pickMip(chain, ppmNow).c, -ww / 2, -hh / 2, ww, hh);
      });
      if (roofFrac > 0) {
        // the roof's shadow falls on the front rows
        const c0 = Math.cos(rot), s0 = Math.sin(rot);
        const rcx = cx + (-(h - roofH) / 2) * -s0, rcy = cy + (-(h - roofH) / 2) * c0;
        shadowBox(rcx, rcy, w, roofH, rot, 7, 0.36, 10.5);
        box(11, cx, cy, w, h, rot, (ctx, ww, hh) => {
          const g = ctx.createLinearGradient(0, -hh / 2, 0, -hh / 2 + roofH);
          g.addColorStop(0, "#cfd3d6");
          g.addColorStop(1, "#e9ebec");
          ctx.fillStyle = g;
          ctx.fillRect(-ww / 2, -hh / 2, ww, roofH);
          ctx.strokeStyle = "rgba(0,0,0,0.16)";
          ctx.lineWidth = 0.14;
          for (let xx = -ww / 2 + 6; xx < ww / 2; xx += 6) {
            ctx.beginPath();
            ctx.moveTo(xx, -hh / 2);
            ctx.lineTo(xx, -hh / 2 + roofH);
            ctx.stroke();
          }
          ctx.fillStyle = "rgba(0,0,0,0.25)";
          ctx.fillRect(-ww / 2, -hh / 2 + roofH - 0.25, ww, 0.25);
        });
      }
    }
    W.grandstand = grandstand;
    // main grandstand on the north side of the main straight, facing the pits
    grandstand(-55, 160 - 32, 170, 22, 0, "#2c5aa0", 0.38, 101);
    // T1 grandstand (east of T1, facing west)
    grandstand(182, 158, 64, 16, -Math.PI / 2, "#9b2a2a", 0, 102);
    // hairpin grandstand
    grandstand(282, 40, 70, 18, -Math.PI / 2, "#2c5aa0", 0.3, 103);
    // finish-line grandstand on the west side, facing east
    grandstand(-372, 10, 90, 20, Math.PI / 2, "#3f4a55", 0.35, 104);
    // back-straight grandstand (north of the straight near T5)
    {
      const s = 985, p = P(s, -(hw + 30));
      grandstand(p[0], p[1], 64, 14, RT.headingAt(T, s), "#9b2a2a", 0, 105);
    }

    // ---------------------------------------------------------------- roads & parking
    function road(pts, width, color, layer) {
      const path = pathOf(pts, false);
      const [x0, y0, x1, y1] = bboxOf(pts, width);
      add(layer || 2, x0, y0, x1, y1, (ctx) => {
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.strokeStyle = color || "#6d7176";
        ctx.lineWidth = width;
        ctx.stroke(path);
      });
    }
    // service roads to the paddock and around the infield
    road([[-252, 200], [-252, 300]], 6, "#6d7176");
    road([[-260, 300], [-120, 300], [60, 300], [160, 300], [160, 230]], 6, "#6d7176");
    road([[-300, 230], [-300, 380]], 7, "#6d7176");
    // car park south of the paddock
    const lotX0 = -250, lotX1 = 120, lotY0 = 310, lotY1 = 372;
    add(2, lotX0, lotY0, lotX1, lotY1, (ctx) => {
      ctx.fillStyle = "#62666b";
      ctx.fillRect(lotX0, lotY0, lotX1 - lotX0, lotY1 - lotY0);
    });
    {
      const r = SP.mulberry32(303);
      const colors = ["#e9eaec", "#e9eaec", "#c7cbcf", "#9aa0a6", "#2b2e33", "#1b1d20", "#8a1d1d", "#1f4a8a", "#4d5d6b", "#d7d2c5"];
      const cars = [];
      for (let row = 0; row < 4; row++) {
        const y = lotY0 + 5 + row * 15;
        for (let x = lotX0 + 3; x < lotX1 - 3; x += 2.6) {
          if (r() < 0.22) continue;
          cars.push([x, y + (row % 2 ? 2.5 : -2.5), colors[Math.floor(r() * colors.length)]]);
        }
      }
      add(12, lotX0, lotY0, lotX1, lotY1, (ctx, ppm) => {
        ctx.strokeStyle = "rgba(240,240,236,0.5)";
        ctx.lineWidth = 0.12;
        for (let row = 0; row < 4; row++) {
          const y = lotY0 + 5 + row * 15;
          ctx.beginPath();
          ctx.moveTo(lotX0 + 2, y);
          ctx.lineTo(lotX1 - 2, y);
          ctx.stroke();
        }
        for (const [x, y, c] of cars) {
          ctx.fillStyle = "rgba(0,0,0,0.3)";
          ctx.fillRect(x - 0.75, y - 1.9, 1.85, 4.2);
          ctx.fillStyle = c;
          ctx.fillRect(x - 0.9, y - 2.05, 1.8, 4.1);
          if (ppm >= 6) {
            ctx.fillStyle = "rgba(20,30,40,0.6)";
            ctx.fillRect(x - 0.75, y - 1.0, 1.5, 0.8);
          }
        }
      });
    }

    // ---------------------------------------------------------------- infield: lake, helipad, ground logo
    {
      const lake = [];
      const cx = -170, cy = 60, rx = 46, ry = 26;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const k = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5 + 2);
        lake.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
      }
      const path = pathOf(lake);
      const [x0, y0, x1, y1] = bboxOf(lake, 4);
      add(2, x0, y0, x1, y1, (ctx) => {
        ctx.fillStyle = "#6f7f5a";
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = "rgba(120,110,80,0.6)";
        ctx.stroke(path);
        const g = ctx.createRadialGradient(cx - 10, cy - 6, 4, cx, cy, rx);
        g.addColorStop(0, "#3f6f78");
        g.addColorStop(1, "#2c5560");
        ctx.fillStyle = g;
        ctx.fill(path);
        ctx.globalAlpha = 0.18;
        ctx.globalCompositeOperation = "overlay";
        ctx.fillStyle = pat(ctx, tex.mottle, 0.6);
        ctx.fill(path);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      });
      // helipad
      box(4, 40, 70, 22, 22, 0, (ctx) => {
        ctx.fillStyle = "#6a6e73";
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#f1f0eb";
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#f1f0eb";
        ctx.fillRect(-3, -4, 1.2, 8);
        ctx.fillRect(1.8, -4, 1.2, 8);
        ctx.fillRect(-3, -0.6, 6, 1.2);
      });
      groundText(-46, 62, 0, 9, "CORVANE PARK", "#f3f2ec", 0.42, 4);
      // infield service road
      road([[-80, 140], [-80, 100], [-20, 100], [60, 96], [100, 72], [100, 46]], 3.6, "#7a7e82");
    }

    // ---------------------------------------------------------------- marshal posts
    for (const c of corners) {
      const s = (c.a + c.b) / 2;
      const side = -c.sg;
      const lat = side > 0 ? blAt(s) + 3 : -(brAt(s) + 3);
      const p = P(s + 10, lat);
      const h = RT.headingAt(T, s);
      shadowBox(p[0], p[1], 3, 2.2, h, 2.6, 0.35);
      box(10, p[0], p[1], 3, 2.2, h, (ctx, w, hh) => {
        ctx.fillStyle = "#f2f2ef";
        ctx.fillRect(-w / 2, -hh / 2, w, hh);
        ctx.fillStyle = "#e0571c";
        ctx.fillRect(-w / 2, -hh / 2, w, 0.5);
      });
    }

    // ---------------------------------------------------------------- the land around the circuit
    const inPoly = (px, py) => {
      let inside = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = T.x[i], yi = T.y[i], xj = T.x[j], yj = T.y[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    const facility = (x, y) =>
      (x > garageX0 - 40 && x < garageX0 + bldW + 80 && y > 140 && y < padY1 + 20) ||
      (x > lotX0 - 20 && x < lotX1 + 20 && y > lotY0 - 20 && y < lotY1 + 20) ||
      (x > -330 && x < 180 && y > 280 && y < 320);
    const grounds = (x, y) => inPoly(x, y) || RT.project(T, x, y).d < 95 || facility(x, y);
    const trees = [];
    const treeSprites = [];
    const hues = [[95, 32, 22], [105, 30, 20], [88, 28, 25], [120, 22, 19], [80, 30, 27], [100, 26, 24]];
    for (let i = 0; i < 12; i++) {
      const sp = SP.treeSprite(500 + i, 3.0 + (i % 4) * 0.9, hues[i % hues.length]);
      sp.chain = mips(sp.canvas, sp.ppm);
      sp.schain = mips(sp.shadow, sp.ppm);
      treeSprites.push(sp);
    }
    W.treeSprites = treeSprites;
    // a seamless canopy texture for woods seen from far away
    tex.canopy = (() => {
      const S = 256, ppmC = 10;
      const c = SP.canvas(S, S);
      const x = c.getContext("2d");
      x.fillStyle = "#34502a";
      x.fillRect(0, 0, S, S);
      const rr = SP.mulberry32(909);
      for (let k = 0; k < 260; k++) {
        const sp = treeSprites[Math.floor(rr() * treeSprites.length)];
        const px = rr() * S, py = rr() * S, sc = 0.7 + rr() * 0.5;
        const D = (sp.size / sp.ppm) * ppmC * sc;
        for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
          x.globalAlpha = 0.5;
          x.drawImage(sp.shadow, px + ox - D / 2 + 6, py + oy - D / 2 + 5, D, D);
          x.globalAlpha = 1;
          x.drawImage(sp.canvas, px + ox - D / 2, py + oy - D / 2, D, D);
        }
      }
      return c;
    })();
    {
      const r = SP.mulberry32(5150);
      const CELL = 112, X0 = -800, Y0 = -580, NX = 14, NY = 11;
      const V = [];
      for (let i = 0; i <= NX; i++) {
        V.push([]);
        for (let j = 0; j <= NY; j++) V[i].push([X0 + i * CELL + (r() - 0.5) * 56, Y0 + j * CELL + (r() - 0.5) * 56]);
      }
      const FIELD = [
        ["pasture", "#6c8c45", 0.3],
        ["crop", "#4f7832", 0.26],
        ["plowed", "#7a6852", 0.12],
        ["meadow", "#83885a", 0.1],
        ["forest", "#34502a", 0.22],
      ];
      for (let i = 0; i < NX; i++)
        for (let j = 0; j < NY; j++) {
          const q = [V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]];
          const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
          if (grounds(cx, cy) || q.some(([x, y]) => grounds(x, y))) continue;
          let u = r(), kind = FIELD[0];
          for (const fdef of FIELD) {
            if (u < fdef[2]) { kind = fdef; break; }
            u -= fdef[2];
          }
          const path = pathOf(q);
          const [x0, y0, x1, y1] = bboxOf(q, 3);
          const ang = Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]) + (r() < 0.5 ? 0 : Math.PI / 2);
          const tint = (r() - 0.5) * 0.1;
          const base = SP.shade(kind[1], tint);
          if (kind[0] === "forest") {
            const sh = q.map(([x, y]) => [x + SUN[0] * 14, y + SUN[1] * 14]);
            const spath = pathOf(sh);
            add(1, x0, y0, x1 + 12, y1 + 10, (ctx) => {
              ctx.fillStyle = "rgba(10,20,8,0.35)";
              ctx.fill(spath);
            });
            add(1.5, x0, y0, x1, y1, (ctx, ppm) => {
              ctx.fillStyle = W.pat(ctx, tex.canopy, 0.1);
              ctx.fill(path);
              ctx.globalCompositeOperation = "multiply";
              ctx.globalAlpha = 0.35;
              ctx.fillStyle = W.pat(ctx, tex.big, 1.3);
              ctx.fill(path);
              ctx.globalCompositeOperation = "source-over";
              ctx.globalAlpha = 1;
            });
            // a ragged edge of single trees
            for (let e = 0; e < 4; e++) {
              const a = q[e], b = q[(e + 1) % 4];
              const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
              for (let d = 0; d < len; d += 5 + r() * 4) {
                const f = d / len;
                trees.push([a[0] + (b[0] - a[0]) * f + (r() - 0.5) * 6, a[1] + (b[1] - a[1]) * f + (r() - 0.5) * 6, Math.floor(r() * treeSprites.length), 0.85 + r() * 0.45]);
              }
            }
            continue;
          }
          add(1, x0, y0, x1, y1, (ctx, ppm) => {
            ctx.fillStyle = base;
            ctx.fill(path);
            ctx.save();
            ctx.clip(path);
            const cxm = (x0 + x1) / 2, cym = (y0 + y1) / 2, R2 = Math.hypot(x1 - x0, y1 - y0) / 2 + 2;
            ctx.translate(cxm, cym);
            ctx.rotate(ang);
            if (ppm >= 6 && (kind[0] === "crop" || kind[0] === "plowed")) {
              ctx.fillStyle = kind[0] === "crop" ? "rgba(20,40,10,0.28)" : "rgba(60,45,30,0.35)";
              const step = kind[0] === "crop" ? 1.6 : 1.1;
              for (let yy = -R2; yy < R2; yy += step) ctx.fillRect(-R2, yy, 2 * R2, step * 0.45);
            } else if (kind[0] === "pasture" || kind[0] === "meadow") {
              // mower or baler tracks
              ctx.fillStyle = "rgba(255,255,220,0.05)";
              for (let yy = -R2; yy < R2; yy += 14) ctx.fillRect(-R2, yy, 2 * R2, 7);
            }
            ctx.restore();
            ctx.globalCompositeOperation = "multiply";
            ctx.globalAlpha = 0.3;
            ctx.fillStyle = W.pat(ctx, tex.big, 1.1);
            ctx.fill(path);
            ctx.globalCompositeOperation = "source-over";
            ctx.globalAlpha = kind[0] === "plowed" ? 0 : 0.45;
            ctx.fillStyle = W.pat(ctx, tex.dry, 0.7);
            ctx.fill(path);
            ctx.globalAlpha = 1;
            // field margin
            ctx.strokeStyle = "rgba(52,74,36,0.75)";
            ctx.lineWidth = 2.4;
            ctx.stroke(path);
          });
          // hedgerows along some edges
          for (let e = 0; e < 4; e++) {
            if (r() < 0.55) continue;
            const a = q[e], b = q[(e + 1) % 4];
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            for (let d = 4; d < len - 4; d += 6 + r() * 7) {
              const f = d / len;
              const tx = a[0] + (b[0] - a[0]) * f + (r() - 0.5) * 2, ty = a[1] + (b[1] - a[1]) * f + (r() - 0.5) * 2;
              if (grounds(tx, ty)) continue;
              trees.push([tx, ty, Math.floor(r() * treeSprites.length), 0.75 + r() * 0.45]);
            }
          }
        }
    }

    // ---------------------------------------------------------------- trees on the circuit grounds
    // clearance test: keep trees off the circuit, its run-offs and the built areas
    const blocked = (x, y) => {
      const pr = RT.project(T, x, y);
      const side = pr.lat >= 0 ? RT.sampleArr(T, W.BL, pr.s) : RT.sampleArr(T, W.BR, pr.s);
      if (Math.abs(pr.lat) < side + 12) return true;
      if (x > garageX0 - 30 && x < garageX0 + bldW + 70 && y > 150 && y < padY1 + 10) return true;
      if (x > lotX0 - 6 && x < lotX1 + 6 && y > lotY0 - 8 && y < lotY1 + 6) return true;
      if (Math.hypot((x + 170) / 54, (y - 60) / 34) < 1) return true;
      if (Math.abs(x - 40) < 18 && Math.abs(y - 70) < 18) return true;
      if (x > -150 && x < 50 && y > 102 && y < 148) return true; // main grandstand
      if (x > -100 && x < 10 && y > 52 && y < 72) return true; // painted name
      if (x > 160 && x < 205 && y > 120 && y < 200) return true;
      if (x > 268 && x < 300 && y > 0 && y < 82) return true;
      if (x < -355 && x > -390 && y > -40 && y < 60) return true;
      if (y > 292 && y < 306 && x < 170) return true; // south road
      return false;
    };
    {
      const r = SP.mulberry32(404);
      const clusters = [
        [0, 30, 28], [-60, 18, 22], [70, 118, 18], [-250, 128, 14], [-120, -8, 24], [-280, 30, 26], [60, 0, 20],
        [-210, 110, 12], [120, 100, 12], [-20, -15, 18],
        [-430, -140, 60], [-250, -130, 50], [-60, -120, 50], [120, -120, 50], [290, -60, 50], [330, 120, 50],
        [250, 240, 50], [-420, 150, 50], [-400, 290, 40], [200, 330, 40],
      ];
      for (const [cx, cy, rad] of clusters) {
        const count = Math.floor(rad * rad * 0.02);
        for (let i = 0; i < count; i++) {
          const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad;
          const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.8;
          if (blocked(x, y)) continue;
          if (trees.some((t) => Math.abs(t[0] - x) < 4.2 && Math.abs(t[1] - y) < 4.2 && Math.hypot(t[0] - x, t[1] - y) < 4.2)) continue;
          trees.push([x, y, Math.floor(r() * treeSprites.length), 0.8 + r() * 0.5]);
        }
      }
      for (let i = 0; i < 260; i++) {
        const x = -560 + r() * 1020, y = -330 + r() * 760;
        if (blocked(x, y) || !grounds(x, y)) continue;
        if (trees.some((t) => Math.abs(t[0] - x) < 9 && Math.abs(t[1] - y) < 9)) continue;
        trees.push([x, y, Math.floor(r() * treeSprites.length), 0.7 + r() * 0.5]);
      }
    }
    // tree lines behind the barriers of the back straight and the west side
    {
      const r = SP.mulberry32(808);
      for (const [s0, s1, side] of [[560, 1020, -1], [600, 1000, 1], [1100, 1150, -1]]) {
        for (let sx = s0; sx < s1; sx += 5 + r() * 6) {
          if (r() < 0.25) continue;
          const base = side > 0 ? blAt(sx) : brAt(sx);
          const lat = side * (base + 14 + r() * 16);
          const p = P(sx, lat);
          if (blocked(p[0], p[1])) continue;
          trees.push([p[0], p[1], Math.floor(r() * treeSprites.length), 0.8 + r() * 0.5]);
        }
      }
    }
    W.trees = trees;
    for (const [x, y, k, sc] of trees) {
      const sp = treeSprites[k];
      const R0 = (sp.size / sp.ppm / 2) * sc;
      const hgt = 9 * sc;
      const S = (sp.size / sp.ppm) * sc;
      const SS = (sp.shadow.width / sp.ppm) * sc;
      add(8, x - R0, y - R0, x + R0 + SUN[0] * hgt + 3, y + R0 + SUN[1] * hgt + 3, (ctx, ppm) => {
        ctx.globalAlpha = 0.42;
        ctx.drawImage(pickMip(sp.schain, ppm).c, x + SUN[0] * hgt - SS / 2, y + SUN[1] * hgt - SS / 2, SS, SS);
        ctx.globalAlpha = 1;
      });
      add(11, x - R0, y - R0, x + R0, y + R0, (ctx, ppm) => {
        ctx.drawImage(pickMip(sp.chain, ppm).c, x - S / 2, y - S / 2, S, S);
      });
    }

    // ---------------------------------------------------------------- overhead structures (drawn above cars)
    function overheadAcross(s, depth, color, height, label) {
      const a = P(s, -(hw + 3)), b = P(s, hw + 3);
      const h = RT.headingAt(T, s);
      W.overhead.push({ a, b, h, depth, color, height, label });
    }
    overheadAcross(cfg.poleS + 6, 2.4, "#30343a", 8, "start");
    overheadAcross(cfg.finishS + 2.2, 2.0, "#2d3136", 7, "finish");
    overheadAcross(78, 3.2, "#dfe1e3", 9, "bridge");

    // world-space bounds of the authored content
    W.bounds = [-560, -330, 460, 430];
    return W;
  }

  // ------------------------------------------------------------------ region drawing
  function drawRegion(W, ctx, x0, y0, x1, y1, ppm) {
    const tex = W.tex;
    // base grass
    ctx.fillStyle = "#5d8040";
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = W.pat(ctx, tex.grassFine, ppm >= 10 ? 0.06 : ppm >= 5 ? 0.12 : 0.3);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.globalAlpha = 1;
    // mowing stripes (bands 9 m wide, running east-west)
    const b0 = Math.floor(y0 / 18) * 18;
    ctx.fillStyle = "rgba(238,255,205,0.075)";
    for (let y = b0; y < y1; y += 18) ctx.fillRect(x0, y, x1 - x0, 9);
    ctx.fillStyle = "rgba(10,30,0,0.045)";
    for (let y = b0 + 9; y < y1; y += 18) ctx.fillRect(x0, y, x1 - x0, 9);
    // large-scale colour variation, dry patches
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = W.pat(ctx, tex.big, 1.6);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = W.pat(ctx, tex.mottle, 0.45);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = W.pat(ctx, tex.dry, 0.9);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = W.pat(ctx, tex.patchy, 0.35);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.globalAlpha = 1;
    // items
    const c = W.cell;
    const seen = new Set();
    const list = [];
    for (let gx = Math.floor(x0 / c); gx <= Math.floor(x1 / c); gx++)
      for (let gy = Math.floor(y0 / c); gy <= Math.floor(y1 / c); gy++) {
        const a = W.index.get(gx + "," + gy);
        if (!a) continue;
        for (const it of a) {
          if (seen.has(it.id)) continue;
          seen.add(it.id);
          if (it.x1 < x0 || it.x0 > x1 || it.y1 < y0 || it.y0 > y1) continue;
          list.push(it);
        }
      }
    list.sort((a, b) => a.L - b.L || a.id - b.id);
    for (const it of list) {
      ctx.save();
      it.draw(ctx, ppm);
      ctx.restore();
    }
  }

  G.RaceWorld = { buildWorld, drawRegion, layout, SUN };
})(typeof window !== "undefined" ? window : globalThis);
