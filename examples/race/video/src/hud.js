/* The broadcast graphics that change every frame: the tower (order, intervals, pit and finish
 * marks), the lap counter, the race clock, the mini-map dots and the chequered flag's wave.
 * The one-off banners are timed clips in index.html; nothing here decides when they show. */
(function (G) {
  "use strict";
  const RT = G.RaceTrack;
  const ROW_H = 40;

  function fmtClock(sec) {
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function create(R, opts) {
    const { cars, L, cfg } = R;
    const laps = cfg.laps;
    const FPS = R.FPS;
    const NF = R.DURATION * FPS;
    const $ = (id) => document.getElementById(id);

    // ---------------------------------------------------------------- precomputed race facts
    // order at every frame, and when each car last gained a place (for the row flash)
    const orderAt = [];
    const gainAt = {};
    for (const c of cars) gainAt[c.num] = [];
    let prev = null;
    for (let f = 0; f <= NF; f++) {
      const o = R.order(f / FPS).map((c) => c.num);
      orderAt.push(o);
      if (prev) {
        for (let k = 0; k < o.length; k++) {
          const was = prev.indexOf(o[k]);
          if (was > k) gainAt[o[k]].push(f);
        }
      }
      prev = o;
    }
    // timing loops every tenth of a lap; crossing times per car
    const LOOP = L / 10;
    const FIRST_LOOP = Math.floor(Math.max(...cars.map((c) => c.D[0])) / LOOP) + 1;
    const cross = {};
    for (const c of cars) {
      const arr = [];
      const Dmax = c.D[c.D.length - 1];
      for (let k = 0; k * LOOP <= Dmax; k++) arr.push(R.timeAtD(c, k * LOOP));
      cross[c.num] = arr;
    }
    const finishT = {};
    for (const c of cars) finishT[c.num] = R.timeAtD(c, laps * L);
    const winnerT = Math.min(...cars.map((c) => finishT[c.num]));
    const winner = cars.find((c) => finishT[c.num] === winnerT).num;

    function intervalText(num, aheadNum, t) {
      const st = R.carAt(R.byNum[num], t);
      if (st.flag & 1) return { txt: "PIT", cls: "pit" };
      if (finishT[num] <= t) {
        if (num === winner) return { txt: "WINNER", cls: "win" };
        return { txt: "+" + (finishT[num] - winnerT).toFixed(3), cls: "" };
      }
      if (aheadNum == null) return { txt: "LEADER", cls: "lead" };
      const j = Math.floor(st.D / LOOP);
      // no interval until the car has crossed the first timing loop beyond the grid
      if (t < cfg.lightsOut || j < FIRST_LOOP) return { txt: "", cls: "" };
      const tc = cross[num][j], ta = cross[aheadNum][j];
      let gap;
      if (tc != null && ta != null && ta <= tc && isFinite(tc - ta)) gap = tc - ta;
      else gap = t - R.timeAtD(R.byNum[aheadNum], st.D);
      if (!isFinite(gap) || gap < 0) gap = 0;
      return { txt: "+" + gap.toFixed(3), cls: "" };
    }

    // ---------------------------------------------------------------- DOM
    const rows = {};
    for (const c of cars) {
      const el = $("row-" + c.num);
      rows[c.num] = {
        el,
        gap: el.querySelector(".gap"),
        flash: el.querySelector(".flash"),
        last: { y: null, gap: null, cls: null, fl: null },
      };
    }
    const lapEl = $("lapNum");
    const clockEl = $("clock");
    const finalEl = $("finalLap");
    const flagMini = $("towerFlag");

    // mini-map: the circuit in world units, dots per car
    const map = $("mapSvg");
    const T = R.T;
    const pts = [];
    for (let s = 0; s < T.L; s += 4) {
      const p = RT.pointAt(T, s, 0);
      pts.push(p[0].toFixed(1) + "," + p[1].toFixed(1));
    }
    $("mapTrack").setAttribute("points", pts.join(" "));
    $("mapTrackEdge").setAttribute("points", pts.join(" "));
    const secPts = (s0, s1) => {
      const out = [];
      for (let s = s0; s <= s1 + 0.01; s += 4) {
        const p = RT.pointAt(T, s, 0);
        out.push(p[0].toFixed(1) + "," + p[1].toFixed(1));
      }
      return out.join(" ");
    };
    const S = opts.sectors; // [[s0, s1], ...] in centreline metres (s1 may exceed L)
    $("mapS2yellow").setAttribute("points", secPts(S[1][0], S[1][1]));
    // sector boundary ticks and the finish line
    const tick = (s, id) => {
      const a = RT.pointAt(T, s, 11), b = RT.pointAt(T, s, -11);
      const el = $(id);
      el.setAttribute("x1", a[0].toFixed(1));
      el.setAttribute("y1", a[1].toFixed(1));
      el.setAttribute("x2", b[0].toFixed(1));
      el.setAttribute("y2", b[1].toFixed(1));
    };
    tick(S[0][0], "mapFinish");
    tick(S[1][0], "mapTick2");
    tick(S[2][0], "mapTick3");
    // pit lane on the map
    {
      const pp = [];
      for (let s = cfg.pitIn[0]; s <= cfg.pitOut[1] + T.L; s += 4) {
        const lat = R.pitLatAt(RT.wrapS(s, T.L));
        if (isNaN(lat)) continue;
        const p = RT.pointAt(T, s, lat);
        pp.push(p[0].toFixed(1) + "," + p[1].toFixed(1));
      }
      $("mapPit").setAttribute("points", pp.join(" "));
    }
    const dots = {};
    for (const c of cars) dots[c.num] = $("dot-" + c.num);

    // chequered flag: a grid of cells displaced by a travelling wave
    const flagCells = [];
    const flagG = $("flagCells");
    const FC = 9, FR = 6, CW = 22, CH = 20;
    if (flagG) {
      const NS = "http://www.w3.org/2000/svg";
      for (let j = 0; j < FR; j++)
        for (let i = 0; i < FC; i++) {
          const p = document.createElementNS(NS, "polygon");
          p.setAttribute("fill", (i + j) % 2 ? "#f3f3f0" : "#121316");
          flagG.appendChild(p);
          flagCells.push([i, j, p]);
        }
    }
    function flagWave(t) {
      const ph = t * 7.5;
      const P = (i, j) => {
        const x = i * CW, y = j * CH;
        const amp = 1 + i * 1.1;
        return [x + Math.sin(ph - i * 0.7) * 0.8 * (i / FC) * 4, y + Math.sin(ph - i * 0.75) * amp];
      };
      for (const [i, j, p] of flagCells) {
        const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
        p.setAttribute("points", `${a[0].toFixed(1)},${a[1].toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)} ${d[0].toFixed(1)},${d[1].toFixed(1)}`);
      }
    }

    function update(t) {
      const f = Math.max(0, Math.min(NF, Math.round(t * FPS)));
      const order = orderAt[f];
      // lap counter and clock
      const lead = R.carAt(R.byNum[order[0]], t);
      const lap = Math.min(laps, Math.floor(lead.D / L) + 1);
      if (lapEl.textContent !== String(lap)) lapEl.textContent = String(lap);
      const finished = t >= winnerT;
      const clock = finished ? winnerT - cfg.lightsOut : Math.max(0, t - cfg.lightsOut);
      const ct = fmtClock(clock);
      if (clockEl.textContent !== ct) clockEl.textContent = ct;
      finalEl.style.opacity = lap === laps && !finished ? "1" : "0";
      flagMini.style.opacity = finished ? "1" : "0";
      // tower rows
      order.forEach((num, k) => {
        const r = rows[num];
        const y = k * ROW_H;
        if (r.last.y !== y) {
          r.el.style.transform = `translateY(${y}px)`;
          r.last.y = y;
        }
        const iv = intervalText(num, k === 0 ? null : order[k - 1], t);
        if (r.last.gap !== iv.txt) {
          r.gap.textContent = iv.txt;
          r.last.gap = iv.txt;
        }
        if (r.last.cls !== iv.cls) {
          r.gap.className = "gap " + iv.cls;
          r.last.cls = iv.cls;
        }
        // a short flash on the row of a car that just gained a place
        let fl = 0;
        for (const g of gainAt[num]) {
          if (g <= f && f - g < 36) fl = Math.max(fl, 1 - (f - g) / 36);
        }
        const fls = fl.toFixed(2);
        if (r.last.fl !== fls) {
          r.flash.style.opacity = fls;
          r.last.fl = fls;
        }
      });
      // mini-map dots
      for (const c of cars) {
        const st = R.carAt(c, t);
        const d = dots[c.num];
        d.setAttribute("transform", `translate(${st.x.toFixed(1)},${st.y.toFixed(1)})`);
      }
      if (t >= 231.9) flagWave(t);
    }

    return { update, orderAt, winner, winnerT, finishT };
  }

  G.RaceHUD = { create };
})(typeof window !== "undefined" ? window : globalThis);
