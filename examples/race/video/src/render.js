/* The picture: cached world tiles under a moving aerial camera, cars with shadows and motion
 * blur, tyre smoke, overhead gantries, the pit crew and the camera drone. render(t) draws
 * frame t from scratch; the tile cache only saves time, it never changes what is drawn. */
(function (G) {
  "use strict";
  const RT = G.RaceTrack, SP = G.RaceSprites, RW = G.RaceWorld;
  const W = 1920, H = 1080;
  // tile resolutions, a factor of sqrt(2) apart: a tile is never shrunk below 0.7x, so plain
  // bilinear filtering is enough (mipmapped filtering of canvas sources costs 2.5x on this GPU)
  const LEVELS = [4, 5.657, 8, 11.314, 16, 22.627, 32];
  const TILE = 512, BORDER = 3, OVER = 2;
  const SHUTTER = 0.5 / 30; // 180-degree shutter, trailing: a frame shows [t - SHUTTER, t]
  const SUN = RW.SUN;
  const MAX_TILES = 120;

  function mipChain(src, basePPM, minPPM) {
    const chain = [{ c: src, ppm: basePPM }];
    let cur = src, ppm = basePPM;
    while (ppm / 2 >= minPPM) {
      const c = SP.canvas(Math.max(1, Math.round(cur.width / 2)), Math.max(1, Math.round(cur.height / 2)));
      const x = c.getContext("2d");
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = "high";
      x.drawImage(cur, 0, 0, c.width, c.height);
      ppm /= 2;
      chain.push({ c, ppm, sx: c.width / src.width });
      cur = c;
    }
    return chain;
  }
  function pickMip(chain, ppm) {
    let best = chain[0];
    for (const m of chain) if (m.ppm >= ppm * 0.98) best = m;
    return best;
  }

  function createRenderer(canvas, R, World, CAM) {
    const ctx = canvas.getContext("2d", { alpha: false });
    const T = R.T;
    const mk = () => {
      const c = SP.canvas(W, H);
      return [c, c.getContext("2d")];
    };
    const MARGIN = 80; // the ground is drawn this far past the frame so blur shifts never show an edge
    const wbuf = SP.canvas(W + 2 * MARGIN, H + 2 * MARGIN);
    const wctx = wbuf.getContext("2d", { alpha: false });
    const [shL, shCtx] = mk();
    const [carL, carCtx] = mk();
    const [ohsL, ohsCtx] = mk();
    const [ohL, ohCtx] = mk();
    for (const c of [ctx, wctx, shCtx, carCtx, ohsCtx, ohCtx]) {
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
    }
    wctx.imageSmoothingQuality = "low";

    // ---------------------------------------------------------------- sprites
    const cars = R.cars.map((car) => {
      const spr = SP.carSprite(car, "Oswald");
      const shd = SP.carShadow(spr);
      return {
        car,
        body: mipChain(spr.canvas, spr.ppm, 2),
        shadow: mipChain(shd.canvas, shd.ppm, 2),
        bw: spr.w / spr.ppm, bh: spr.h / spr.ppm,
        sw: shd.w / shd.ppm, shh: shd.h / shd.ppm,
      };
    });
    const smoke = SP.smokeSprite();
    const drone = SP.droneSprite();

    // ---------------------------------------------------------------- tile cache
    const cache = new Map();
    const pool = [];
    let tick = 0;
    let tilesMadeThisFrame = 0;
    function tile(level, ix, iy) {
      const key = level + ":" + ix + ":" + iy;
      let e = cache.get(key);
      if (!e) {
        const c = pool.pop() || SP.canvas(TILE + 2 * BORDER, TILE + 2 * BORDER);
        const x = c.getContext("2d");
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.globalAlpha = 1;
        x.globalCompositeOperation = "source-over";
        x.imageSmoothingEnabled = true;
        x.imageSmoothingQuality = "high";
        const m = TILE / level;
        const b = BORDER / level;
        const x0 = ix * m - b, y0 = iy * m - b;
        x.setTransform(level, 0, 0, level, -x0 * level, -y0 * level);
        RW.drawRegion(World, x, x0, y0, x0 + m + 2 * b, y0 + m + 2 * b, level);
        e = { c, used: 0 };
        cache.set(key, e);
        tilesMadeThisFrame++;
        if (cache.size > MAX_TILES) {
          let oldK = null, oldU = Infinity;
          for (const [k, v] of cache) if (v.used < oldU && k !== key) { oldU = v.used; oldK = k; }
          if (oldK) {
            pool.push(cache.get(oldK).c);
            cache.delete(oldK);
          }
        }
      }
      e.used = ++tick;
      return e.c;
    }

    // ---------------------------------------------------------------- spin decals and smoke
    const c22 = R.byNum[22];
    const spin = c22.sc.spin;
    const spinT0 = spin.t, spinT1 = spin.t + spin.dur;
    const marks = [];
    {
      // the four tyres' paths while the car slides (sampled at 120 Hz)
      const wheels = [[1.42, -0.86], [1.42, 0.86], [-1.48, -0.88], [-1.48, 0.88]];
      for (const [wx, wy] of wheels) {
        const pts = [];
        for (let t = spinT0; t <= spinT1 + 0.35; t += 1 / 120) {
          const st = R.carAt(c22, t);
          const c = Math.cos(st.h), s = Math.sin(st.h);
          pts.push([t, st.x + wx * c - wy * s, st.y + wx * s + wy * c]);
        }
        marks.push({ pts, rear: wx < 0 });
      }
    }
    const puffs = [];
    {
      const rnd = SP.mulberry32(4242);
      for (let t = spinT0 + 0.02; t <= spinT1 + 0.15; t += 1 / 45) {
        const st = R.carAt(c22, t);
        const st2 = R.carAt(c22, t + 1 / 120);
        const yaw = Math.abs(st2.h - st.h) * 120; // rad/s
        const inten = Math.min(1, 0.25 + yaw / 6) * (t > spinT1 ? Math.max(0, 1 - (t - spinT1) / 0.15) : 1);
        for (const [wx, wy] of [[-1.48, -0.88], [-1.48, 0.88], [1.42, -0.86]]) {
          if (wx > 0 && rnd() < 0.5) continue;
          const c = Math.cos(st.h), s = Math.sin(st.h);
          const px = st.x + wx * c - wy * s, py = st.y + wx * s + wy * c;
          puffs.push({
            t0: t,
            x: px, y: py,
            vx: (st2.x - st.x) * 120 * 0.35 + (rnd() - 0.5) * 3,
            vy: (st2.y - st.y) * 120 * 0.35 + (rnd() - 0.5) * 3,
            life: 1.9 + rnd() * 1.1,
            r0: 0.9 + rnd() * 0.5,
            r1: 4.2 + rnd() * 2.4,
            a: 0.5 * inten * (0.7 + rnd() * 0.5),
            rot: rnd() * Math.PI * 2,
          });
        }
      }
    }
    const WIND = [1.1, -0.4]; // m/s

    // ---------------------------------------------------------------- pit crew (car 11)
    const c11 = R.byNum[11];
    const pit = c11.pitInfo;
    const crewRest = [];
    const crewWork = [[1.42, -1.55], [1.42, 1.55], [-1.48, -1.6], [-1.48, 1.6], [3.15, 0], [-3.3, 0], [2.6, 1.9], [0.2, 1.75]];
    const crewPhase = SP.mulberry32(11);
    for (let i = 0; i < crewWork.length; i++) crewRest.push([(i - 3.5) * 1.25, 3.4 + (i % 2) * 0.5, crewPhase() * 6]);

    // ---------------------------------------------------------------- overhead structures
    const overhead = World.overhead.map((o) => {
      const len = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
      return Object.assign({}, o, { cx: (o.a[0] + o.b[0]) / 2, cy: (o.a[1] + o.b[1]) / 2, len, ang: Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0]) });
    });

    // ---------------------------------------------------------------- helpers
    function setCam(c, cam) {
      const m = CAM.matrix(cam);
      c.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    }
    function visibleBounds(cam, margin) {
      const c = Math.cos(cam.rot), s = Math.sin(cam.rot);
      const hw = W / 2 / cam.ppm + margin, hh = H / 2 / cam.ppm + margin;
      const ex = Math.abs(c) * hw + Math.abs(s) * hh, ey = Math.abs(s) * hw + Math.abs(c) * hh;
      return [cam.x - ex, cam.y - ey, cam.x + ex, cam.y + ey];
    }
    function onScreen(cam, x, y, r) {
      const p = CAM.project(cam, x, y);
      const rp = r * cam.ppm;
      return p[0] > -rp && p[0] < W + rp && p[1] > -rp && p[1] < H + rp;
    }
    function levelFor(ppm) {
      for (const l of LEVELS) if (l >= ppm * 0.999) return l;
      return LEVELS[LEVELS.length - 1];
    }

    function drawWorld(c, cam, t) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
      c.fillStyle = "#567a3c";
      c.fillRect(0, 0, W + 2 * MARGIN, H + 2 * MARGIN);
      const mm = CAM.matrix(cam);
      c.setTransform(mm[0], mm[1], mm[2], mm[3], mm[4] + MARGIN, mm[5] + MARGIN);
      const level = levelFor(cam.ppm);
      const m = TILE / level;
      const [x0, y0, x1, y1] = visibleBounds(cam, 4 + MARGIN / cam.ppm);
      const o = OVER / level;
      for (let iy = Math.floor(y0 / m); iy <= Math.floor(y1 / m); iy++) {
        for (let ix = Math.floor(x0 / m); ix <= Math.floor(x1 / m); ix++) {
          const tc = tile(level, ix, iy);
          c.drawImage(tc, BORDER - OVER, BORDER - OVER, TILE + 2 * OVER, TILE + 2 * OVER, ix * m - o, iy * m - o, m + 2 * o, m + 2 * o);
        }
      }
      // tyre marks left by the spin stay on the ground
      if (t > spinT0) {
        c.lineCap = "round";
        c.lineJoin = "round";
        for (const mk of marks) {
          c.beginPath();
          let n = 0;
          for (const [pt, x, y] of mk.pts) {
            if (pt > t) break;
            if (n === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
            n++;
          }
          if (n > 1) {
            c.strokeStyle = mk.rear ? "rgba(16,16,16,0.5)" : "rgba(16,16,16,0.3)";
            c.lineWidth = 0.34;
            c.stroke();
          }
        }
      }
    }

    function camMotionPx(a, b) {
      // how far a screen corner travels between two cameras
      let worst = 0;
      for (const [sx, sy] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H / 2]]) {
        // screen -> world with a, then world -> screen with b
        const c = Math.cos(a.rot), s = Math.sin(a.rot);
        const u = (sx - W / 2) / a.ppm, v = (sy - H / 2) / a.ppm;
        const wx = a.x + u * c - v * s, wy = a.y + u * s + v * c;
        const p = CAM.project(b, wx, wy);
        worst = Math.max(worst, Math.hypot(p[0] - sx, p[1] - sy));
      }
      return worst;
    }

    function drawCarSample(cctx, sctx, cs, cam, st, alpha) {
      const ppm = cam.ppm;
      // shadow on the ground, offset toward the south-east by the car's height
      const sm = pickMip(cs.shadow, ppm);
      setCam(sctx, cam);
      sctx.globalAlpha = alpha;
      sctx.translate(st.x + SUN[0] * 0.9, st.y + SUN[1] * 0.9);
      sctx.rotate(st.h);
      sctx.drawImage(sm.c, -cs.sw / 2, -cs.shh / 2, cs.sw, cs.shh);
      const bm = pickMip(cs.body, ppm);
      setCam(cctx, cam);
      cctx.globalAlpha = alpha;
      cctx.translate(st.x, st.y);
      cctx.rotate(st.h);
      cctx.drawImage(bm.c, -cs.bw / 2, -cs.bh / 2, cs.bw, cs.bh);
    }

    function drawOverheadSample(sctx, octx, cam, alpha) {
      for (const o of overhead) {
        if (!onScreen(cam, o.cx, o.cy, o.len)) continue;
        // shadow on the ground (and on the cars underneath)
        setCam(sctx, cam);
        sctx.globalAlpha = alpha;
        sctx.translate(o.cx + SUN[0] * o.height, o.cy + SUN[1] * o.height);
        sctx.rotate(o.ang);
        sctx.fillStyle = "rgba(0,0,0,0.42)";
        sctx.fillRect(-o.len / 2, -o.depth / 2, o.len, o.depth);
        if (o.label === "bridge") {
          sctx.fillRect(-o.len / 2 - 2, -o.depth / 2 - 1, 2.5, o.depth + 2);
        }
        // the structure seen from above
        setCam(octx, cam);
        octx.globalAlpha = alpha;
        octx.translate(o.cx, o.cy);
        octx.rotate(o.ang);
        const L2 = o.len / 2, D2 = o.depth / 2;
        if (o.label === "bridge") {
          octx.fillStyle = "#d9dcdf";
          octx.fillRect(-L2, -D2, o.len, o.depth);
          octx.fillStyle = "#b3b8bd";
          octx.fillRect(-L2, -D2, o.len, 0.35);
          octx.fillRect(-L2, D2 - 0.35, o.len, 0.35);
          octx.fillStyle = "#16181c";
          octx.fillRect(-9, -D2 + 0.45, 18, o.depth - 0.9);
          octx.fillStyle = "#ffffff";
          octx.font = "700 2.2px Oswald";
          octx.textAlign = "center";
          octx.textBaseline = "middle";
          octx.fillText("APEX SPRINT SERIES", 0, 0.08);
        } else {
          // truss gantry: two chords, diagonal lacing and light housings
          octx.fillStyle = "#2b2f35";
          octx.fillRect(-L2, -D2, o.len, 0.32);
          octx.fillRect(-L2, D2 - 0.32, o.len, 0.32);
          octx.strokeStyle = "#454a52";
          octx.lineWidth = 0.14;
          octx.beginPath();
          for (let x = -L2; x < L2 - 0.1; x += o.depth) {
            octx.moveTo(x, -D2);
            octx.lineTo(x + o.depth / 2, D2);
            octx.lineTo(x + o.depth, -D2);
          }
          octx.stroke();
          octx.fillStyle = "#1c1f23";
          octx.fillRect(-L2 - 0.6, -D2 - 0.4, 1.4, o.depth + 0.8);
          octx.fillRect(L2 - 0.8, -D2 - 0.4, 1.4, o.depth + 0.8);
          if (o.label === "start") {
            for (let k = 0; k < 5; k++) {
              octx.fillStyle = "#121315";
              octx.fillRect(-4.2 + k * 1.8, -0.55, 1.3, 1.1);
            }
          } else {
            // finish gantry: chequered top panel
            const cw = 0.9;
            for (let k = 0; k < 12; k++) {
              for (let j = 0; j < 2; j++) {
                octx.fillStyle = (k + j) % 2 ? "#f0f0ec" : "#141516";
                octx.fillRect(-5.4 + k * cw, -0.9 + j * 0.9, cw, 0.9);
              }
            }
          }
        }
      }
    }

    function drawCrew(c, cam, t) {
      if (!pit || t < 214 || t > 232) return;
      if (!onScreen(cam, World.garages[4].x, World.pitY, 40)) return;
      const box = R.carAt(c11, Math.max(pit.tStop, Math.min(pit.tGo, t)));
      const bx = box.x, by = box.y, h = 0;
      const arrive = RaceSmooth((t - (pit.tStop - 0.7)) / 0.8);
      const leave = RaceSmooth((t - (pit.tGo + 0.1)) / 0.9);
      const w = arrive * (1 - leave);
      setCam(c, cam);
      for (let i = 0; i < crewWork.length; i++) {
        const [rx, ry, ph] = crewRest[i];
        const [wx, wy] = crewWork[i];
        const restX = bx + rx, restY = by + ry;
        const jitter = w > 0.95 ? Math.sin(t * 9 + ph) * 0.06 : 0;
        const x = restX + (bx + wx - restX) * w + jitter;
        const y = restY + (by + wy - restY) * w;
        const face = w > 0.5 ? Math.atan2(by - y, bx - x) : -Math.PI / 2;
        c.save();
        c.translate(x, y);
        c.rotate(face);
        c.fillStyle = "rgba(0,0,0,0.32)";
        c.beginPath();
        c.ellipse(0.3, 0.25, 0.36, 0.28, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#1f5bd8";
        c.beginPath();
        c.ellipse(0, 0, 0.22, 0.34, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#0d1b3d";
        c.fillRect(-0.05, -0.34, 0.1, 0.68);
        c.fillStyle = "#f4f6f8";
        c.beginPath();
        c.arc(0.03, 0, 0.15, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      // the lollipop board held over the nose while the car is stationary
      if (w > 0.6) {
        c.save();
        c.translate(bx + 3.4, by + 1.3);
        c.fillStyle = "#e9edf2";
        c.beginPath();
        c.arc(0, 0, 0.26, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }
    function RaceSmooth(u) {
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      return u * u * (3 - 2 * u);
    }

    function drawSmoke(c, cam, t) {
      if (t < spinT0 || t > spinT1 + 4.5) return;
      setCam(c, cam);
      for (const p of puffs) {
        const age = t - p.t0;
        if (age < 0 || age > p.life) continue;
        const k = 1 - Math.exp(-age / 0.55);
        const x = p.x + p.vx * 0.55 * k + WIND[0] * age;
        const y = p.y + p.vy * 0.55 * k + WIND[1] * age;
        const r = p.r0 + (p.r1 - p.r0) * (1 - Math.exp(-age / 0.8));
        const a = p.a * Math.pow(1 - age / p.life, 1.6) * Math.min(1, age / 0.06);
        if (a < 0.005) continue;
        c.save();
        c.globalAlpha = a;
        c.translate(x, y);
        c.rotate(p.rot + age * 0.4);
        c.drawImage(smoke, -r, -r, 2 * r, 2 * r);
        c.restore();
      }
    }

    function drawDrone(c, t) {
      const D = CAM.DRONE;
      const f = t * 30;
      if (f < D.enter - 0.5 || f > D.exit + 0.5) return;
      const K = 3;
      const shut = D.shutter / 30;
      // shadow (soft, on the ground) then body, each averaged over the shutter
      for (const pass of ["shadow", "body"]) {
        const L = pass === "shadow" ? ohsCtx : ohCtx;
        L.setTransform(1, 0, 0, 1, 0, 0);
        L.globalAlpha = 1;
        L.globalCompositeOperation = "source-over";
        L.clearRect(0, 0, W, H);
        L.globalCompositeOperation = "lighter";
        for (let j = 0; j < K; j++) {
          const tau = t - shut * (j / (K - 1));
          const d = CAM.droneAt(tau);
          L.setTransform(1, 0, 0, 1, 0, 0);
          L.globalAlpha = 1 / K;
          if (pass === "shadow") {
            L.translate(d.sx, d.sy);
            L.rotate(d.heading);
            const s = D.scaleShadow;
            L.scale(s, s);
            L.globalAlpha = (1 / K) * 0.55;
            L.drawImage(drone.shadow, -drone.size / 2, -drone.size / 2);
          } else {
            L.translate(d.bx, d.by);
            L.rotate(d.heading);
            const s = D.scaleBody;
            L.scale(s, s);
            L.drawImage(drone.canvas, -drone.size / 2, -drone.size / 2);
          }
        }
        L.globalCompositeOperation = "source-over";
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = 1;
        c.drawImage(L.canvas, 0, 0);
      }
    }

    // vignette and a touch of aerial haze, built once
    const [vig, vctx] = mk();
    {
      const g = vctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 1.05);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.26)");
      vctx.fillStyle = g;
      vctx.fillRect(0, 0, W, H);
      const h = vctx.createLinearGradient(0, 0, 0, H);
      h.addColorStop(0, "rgba(190,205,220,0.05)");
      h.addColorStop(0.5, "rgba(190,205,220,0)");
      h.addColorStop(1, "rgba(190,205,220,0.035)");
      vctx.fillStyle = h;
      vctx.fillRect(0, 0, W, H);
    }

    let lastStats = {};
    const DBG = (G.__raceDbg = G.__raceDbg || {});
    function render(t) {
      tilesMadeThisFrame = 0;
      const si = CAM.shotIndexAt(t);
      const cam = CAM.at(si, t);
      const camP = CAM.at(si, t - SHUTTER);
      const mpx = camMotionPx(camP, cam);
      const Kw = DBG.kw1 ? 1 : Math.max(1, Math.min(6, Math.ceil(mpx / 3)));
      // 1. the ground: drawn once, then blurred by re-compositing it under the camera's own
      //    motion across the shutter (a pan, zoom or roll is an exact 2D transform of the image)
      drawWorld(wctx, cam, t);
      ctx.globalCompositeOperation = "source-over";
      ctx.imageSmoothingQuality = "low";
      if (Kw === 1) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.drawImage(wbuf, -MARGIN, -MARGIN);
      } else {
        const m0 = CAM.matrix(cam);
        const inv = new DOMMatrix([m0[0], m0[1], m0[2], m0[3], m0[4], m0[5]]).inverse();
        for (let i = 0; i < Kw; i++) {
          const tau = t - SHUTTER * (i / (Kw - 1));
          const mi = CAM.matrix(CAM.at(si, tau));
          const T2 = new DOMMatrix([mi[0], mi[1], mi[2], mi[3], mi[4], mi[5]]).multiply(inv);
          ctx.setTransform(T2);
          ctx.globalAlpha = 1 / (i + 1);
          ctx.drawImage(wbuf, -MARGIN, -MARGIN);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
      }
      ctx.imageSmoothingQuality = "high";
      // 2. cars and their shadows, each averaged over the shutter, in layers limited to the
      //    screen box the cars cover this frame
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      const jobs = [];
      for (const cs of cars) {
        const st = R.carAt(cs.car, t);
        const stP = R.carAt(cs.car, t - SHUTTER);
        if (!onScreen(cam, st.x, st.y, 6) && !onScreen(camP, stP.x, stP.y, 6)) continue;
        const a = CAM.project(cam, st.x, st.y), b = CAM.project(camP, stP.x, stP.y);
        let dh = st.h - stP.h;
        while (dh > Math.PI) dh -= 2 * Math.PI;
        while (dh < -Math.PI) dh += 2 * Math.PI;
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]) + Math.abs(dh) * 2.4 * cam.ppm;
        const K = Math.max(1, Math.min(10, Math.ceil(d / 2.5)));
        const r = 4.2 * cam.ppm + 12;
        bx0 = Math.min(bx0, a[0] - r, b[0] - r);
        by0 = Math.min(by0, a[1] - r, b[1] - r);
        bx1 = Math.max(bx1, a[0] + r, b[0] + r);
        by1 = Math.max(by1, a[1] + r, b[1] + r);
        jobs.push([cs, st, K]);
      }
      let carsDrawn = 0;
      if (jobs.length) {
        const rx = Math.max(0, Math.floor(bx0)), ry = Math.max(0, Math.floor(by0));
        const rw = Math.min(W, Math.ceil(bx1)) - rx, rh = Math.min(H, Math.ceil(by1)) - ry;
        if (rw > 0 && rh > 0) {
          for (const L of [shCtx, carCtx]) {
            L.setTransform(1, 0, 0, 1, 0, 0);
            L.globalAlpha = 1;
            L.globalCompositeOperation = "source-over";
            L.clearRect(rx, ry, rw, rh);
            L.globalCompositeOperation = "lighter";
          }
          for (const [cs, st, K] of jobs) {
            for (let j = 0; j < K; j++) {
              const tau = K === 1 ? t : t - SHUTTER * (j / (K - 1));
              const sj = K === 1 ? st : R.carAt(cs.car, tau);
              const cj = K === 1 ? cam : CAM.at(si, tau);
              drawCarSample(carCtx, shCtx, cs, cj, sj, 1 / K);
            }
            carsDrawn++;
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 0.62;
          ctx.drawImage(shL, rx, ry, rw, rh, rx, ry, rw, rh);
          ctx.globalAlpha = 1;
          ctx.drawImage(carL, rx, ry, rw, rh, rx, ry, rw, rh);
        }
      }
      // 3. pit crew and tyre smoke
      ctx.save();
      drawCrew(ctx, cam, t);
      ctx.restore();
      ctx.save();
      drawSmoke(ctx, cam, t);
      ctx.restore();
      // 4. overhead gantries and the bridge, with their shadows over the cars
      let anyOH = false;
      for (const o of overhead) if (onScreen(cam, o.cx, o.cy, o.len)) anyOH = true;
      if (anyOH) {
        for (const L of [ohsCtx, ohCtx]) {
          L.setTransform(1, 0, 0, 1, 0, 0);
          L.globalAlpha = 1;
          L.globalCompositeOperation = "source-over";
          L.clearRect(0, 0, W, H);
          L.globalCompositeOperation = "lighter";
        }
        for (let i = 0; i < Kw; i++) {
          const tau = Kw === 1 ? t : t - SHUTTER * (i / (Kw - 1));
          drawOverheadSample(ohsCtx, ohCtx, Kw === 1 ? cam : CAM.at(si, tau), 1 / Kw);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(ohsL, 0, 0);
        ctx.drawImage(ohL, 0, 0);
      }
      // 5. the camera drone (E7 only)
      drawDrone(ctx, t);
      // 6. lens: vignette and haze (one pre-rendered layer)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      if (!DBG.noPost) ctx.drawImage(vig, 0, 0);
      lastStats = { shot: CAM.shots[si].name, Kw, tiles: tilesMadeThisFrame, cache: cache.size, cars: carsDrawn };
      return lastStats;
    }

    return { render, stats: () => lastStats, cache };
  }

  G.RaceRender = { createRenderer, SHUTTER };
})(typeof window !== "undefined" ? window : globalThis);
