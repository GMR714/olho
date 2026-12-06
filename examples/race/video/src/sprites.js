/* Procedural textures and sprites, all generated once from seeds: noise, grain, cars seen from
 * above, trees, smoke puffs and the camera drone. Browser only. */
(function (G) {
  "use strict";

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  // Tileable fractal value noise in [0,1], size x size.
  function valueNoise(size, seed, octaves, baseCells) {
    const out = new Float32Array(size * size);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) {
      const cells = baseCells << o;
      const rnd = mulberry32(seed * 977 + o * 131);
      const lat = new Float32Array(cells * cells);
      for (let i = 0; i < lat.length; i++) lat[i] = rnd();
      const step = size / cells;
      for (let y = 0; y < size; y++) {
        const gy = y / step, iy = Math.floor(gy), fy = gy - iy;
        const sy = fy * fy * (3 - 2 * fy);
        const y0 = iy % cells, y1 = (iy + 1) % cells;
        for (let x = 0; x < size; x++) {
          const gx = x / step, ix = Math.floor(gx), fx = gx - ix;
          const sx = fx * fx * (3 - 2 * fx);
          const x0 = ix % cells, x1 = (ix + 1) % cells;
          const a = lat[y0 * cells + x0], b = lat[y0 * cells + x1];
          const c = lat[y1 * cells + x0], d = lat[y1 * cells + x1];
          out[y * size + x] += amp * (a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy);
        }
      }
      total += amp;
      amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
  }

  function noiseCanvas(size, seed, octaves, cells, map) {
    const n = valueNoise(size, seed, octaves, cells);
    const c = canvas(size, size);
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < n.length; i++) {
      const [r, g, b, a] = map(n[i], i);
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = a;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function grainCanvas(size, seed, map) {
    const rnd = mulberry32(seed);
    const c = canvas(size, size);
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const [r, g, b, a] = map(rnd(), rnd);
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = a;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function hexToRgb(h) {
    const v = parseInt(h.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function shade(h, f) {
    const [r, g, b] = hexToRgb(h);
    const k = (x) => Math.max(0, Math.min(255, Math.round(f >= 0 ? x + (255 - x) * f : x * (1 + f))));
    return `rgb(${k(r)},${k(g)},${k(b)})`;
  }

  // ---------------------------------------------------------------------------------------
  // A closed-cockpit sprint prototype seen from straight above, nose pointing +x.
  // Drawn at PPM pixels per metre; body 4.8 m x 2.0 m.
  const CAR_PPM = 44;
  const CAR_L = 4.8, CAR_W = 2.0;

  function carSprite(car, font) {
    const pad = 0.5;
    const w = Math.ceil((CAR_L + pad * 2) * CAR_PPM), h = Math.ceil((CAR_W + pad * 2) * CAR_PPM);
    const c = canvas(w, h);
    const x = c.getContext("2d");
    x.translate(w / 2, h / 2);
    x.scale(CAR_PPM, CAR_PPM);
    const L = CAR_L, W = CAR_W;
    // tyres (visible outboard of the arches)
    x.fillStyle = "#141414";
    const tyre = (cx, cy) => {
      x.beginPath();
      x.roundRect(cx - 0.36, cy - 0.17, 0.72, 0.34, 0.08);
      x.fill();
    };
    tyre(1.42, -0.86);
    tyre(1.42, 0.86);
    tyre(-1.48, -0.88);
    tyre(-1.48, 0.88);
    // body outline path
    const body = new Path2D();
    body.moveTo(L / 2, 0);
    body.bezierCurveTo(L / 2, -0.42, 2.25, -0.62, 1.95, -0.8);
    body.bezierCurveTo(1.75, -0.98, 1.05, -0.98, 0.85, -0.82);
    body.bezierCurveTo(0.5, -0.74, -0.6, -0.78, -0.95, -0.86);
    body.bezierCurveTo(-1.15, -1.0, -1.95, -1.0, -2.1, -0.86);
    body.bezierCurveTo(-2.3, -0.8, -L / 2, -0.75, -L / 2, -0.55);
    body.lineTo(-L / 2, 0.55);
    body.bezierCurveTo(-L / 2, 0.75, -2.3, 0.8, -2.1, 0.86);
    body.bezierCurveTo(-1.95, 1.0, -1.15, 1.0, -0.95, 0.86);
    body.bezierCurveTo(-0.6, 0.78, 0.5, 0.74, 0.85, 0.82);
    body.bezierCurveTo(1.05, 0.98, 1.75, 0.98, 1.95, 0.8);
    body.bezierCurveTo(2.25, 0.62, L / 2, 0.42, L / 2, 0);
    body.closePath();
    // base livery colour with a soft cylindrical shading across the width
    const g = x.createLinearGradient(0, -W / 2, 0, W / 2);
    g.addColorStop(0, shade(car.c1, -0.38));
    g.addColorStop(0.22, shade(car.c1, -0.05));
    g.addColorStop(0.5, shade(car.c1, 0.12));
    g.addColorStop(0.78, shade(car.c1, -0.05));
    g.addColorStop(1, shade(car.c1, -0.42));
    x.fillStyle = g;
    x.fill(body);
    x.save();
    x.clip(body);
    // livery: two stripes and a contrasting nose band
    x.fillStyle = car.c2;
    x.globalAlpha = 0.95;
    x.fillRect(-L / 2, -0.17, L, 0.1);
    x.fillRect(-L / 2, 0.07, L, 0.1);
    x.beginPath();
    x.moveTo(L / 2 + 0.1, -1);
    x.lineTo(1.85, -1);
    x.lineTo(1.55, 1);
    x.lineTo(L / 2 + 0.1, 1);
    x.closePath();
    x.globalAlpha = 0.85;
    x.fill();
    x.globalAlpha = 1;
    // sidepod accents
    x.fillStyle = car.c3;
    x.globalAlpha = 0.55;
    x.fillRect(-1.6, -0.98, 1.8, 0.16);
    x.fillRect(-1.6, 0.82, 1.8, 0.16);
    x.globalAlpha = 1;
    // sponsor decals on the sidepods and fenders (abstract marks, no real brands)
    const dr = mulberry32(car.num * 131 + 7);
    for (const sy of [-1, 1]) {
      x.fillStyle = car.c2;
      x.globalAlpha = 0.9;
      x.fillRect(-1.45, sy > 0 ? 0.5 : -0.72, 0.95, 0.22);
      x.fillStyle = dr() < 0.5 ? "#f4f4f2" : "#16181b";
      x.globalAlpha = 0.85;
      x.fillRect(1.55, sy > 0 ? 0.52 : -0.7, 0.42, 0.18);
      x.fillRect(-2.05, sy > 0 ? 0.48 : -0.66, 0.36, 0.18);
      x.globalAlpha = 1;
    }
    // fender highlights: the bodywork bulges over each wheel
    for (const [fx, fy] of [[1.42, -0.62], [1.42, 0.62], [-1.48, -0.64], [-1.48, 0.64]]) {
      const fg = x.createRadialGradient(fx - 0.1, fy - 0.08, 0.02, fx, fy, 0.5);
      fg.addColorStop(0, "rgba(255,255,255,0.22)");
      fg.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = fg;
      x.fillRect(fx - 0.55, fy - 0.5, 1.1, 1.0);
    }
    // edge darkening for volume
    const e = x.createLinearGradient(-L / 2, 0, L / 2, 0);
    e.addColorStop(0, "rgba(0,0,0,0.35)");
    e.addColorStop(0.12, "rgba(0,0,0,0)");
    e.addColorStop(0.9, "rgba(0,0,0,0)");
    e.addColorStop(1, "rgba(0,0,0,0.3)");
    x.fillStyle = e;
    x.fillRect(-L / 2, -1, L, 2);
    x.restore();
    // canopy / windscreen
    const glass = new Path2D();
    glass.moveTo(1.15, 0);
    glass.bezierCurveTo(1.12, -0.45, 0.75, -0.58, 0.2, -0.56);
    glass.lineTo(-0.55, -0.5);
    glass.bezierCurveTo(-0.75, -0.3, -0.75, 0.3, -0.55, 0.5);
    glass.lineTo(0.2, 0.56);
    glass.bezierCurveTo(0.75, 0.58, 1.12, 0.45, 1.15, 0);
    glass.closePath();
    const gg = x.createLinearGradient(1.1, -0.5, -0.6, 0.5);
    gg.addColorStop(0, "#5b6b7a");
    gg.addColorStop(0.35, "#1a2129");
    gg.addColorStop(1, "#0b0e12");
    x.fillStyle = gg;
    x.fill(glass);
    // reflection streak on the glass
    x.save();
    x.clip(glass);
    x.fillStyle = "rgba(220,235,255,0.28)";
    x.beginPath();
    x.moveTo(1.0, -0.5);
    x.lineTo(0.75, -0.5);
    x.lineTo(0.35, 0.5);
    x.lineTo(0.6, 0.5);
    x.closePath();
    x.fill();
    x.restore();
    // roof number panel, behind the windscreen
    x.save();
    x.translate(-0.18, 0);
    x.fillStyle = "#f6f6f2";
    x.beginPath();
    x.roundRect(-0.33, -0.33, 0.66, 0.66, 0.08);
    x.fill();
    x.fillStyle = car.num === 22 ? "#d81f1f" : "#111317";
    x.font = `700 0.56px ${font}`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    // upright when the car travels left to right on screen
    const label = String(car.num);
    const tw = x.measureText(label).width;
    const sx = Math.min(1, 0.58 / tw);
    x.scale(sx, 1);
    x.fillText(label, 0, 0.03);
    x.restore();
    // engine cover line and rear wing
    x.strokeStyle = "rgba(0,0,0,0.35)";
    x.lineWidth = 0.03;
    x.beginPath();
    x.moveTo(-0.7, 0);
    x.lineTo(-2.0, 0);
    x.stroke();
    x.fillStyle = "#111";
    x.fillRect(-2.42, -0.98, 0.22, 1.96);
    x.fillStyle = car.c2;
    x.fillRect(-2.38, -0.92, 0.12, 1.84);
    x.fillStyle = "#0d0d0d";
    x.fillRect(-2.46, -1.0, 0.3, 0.08);
    x.fillRect(-2.46, 0.92, 0.3, 0.08);
    // headlights and tail lights
    x.fillStyle = "rgba(235,244,255,0.95)";
    x.beginPath();
    x.ellipse(2.12, -0.56, 0.16, 0.07, -0.5, 0, Math.PI * 2);
    x.ellipse(2.12, 0.56, 0.16, 0.07, 0.5, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#c0161b";
    x.fillRect(-2.39, -0.78, 0.05, 0.34);
    x.fillRect(-2.39, 0.44, 0.05, 0.34);
    // front splitter
    x.fillStyle = "rgba(10,10,10,0.8)";
    x.beginPath();
    x.moveTo(2.4, -0.42);
    x.lineTo(2.44, 0);
    x.lineTo(2.4, 0.42);
    x.lineTo(2.32, 0.42);
    x.lineTo(2.36, 0);
    x.lineTo(2.32, -0.42);
    x.closePath();
    x.fill();
    // mirrors
    x.fillStyle = shade(car.c1, -0.2);
    x.fillRect(0.55, -0.98, 0.16, 0.12);
    x.fillRect(0.55, 0.86, 0.16, 0.12);
    // specular highlight along the top
    const sp = x.createLinearGradient(0, -0.2, 0, 0.2);
    sp.addColorStop(0, "rgba(255,255,255,0)");
    sp.addColorStop(0.5, "rgba(255,255,255,0.16)");
    sp.addColorStop(1, "rgba(255,255,255,0)");
    x.save();
    x.clip(body);
    x.fillStyle = sp;
    x.fillRect(-2.2, -0.2, 4.4, 0.4);
    x.restore();
    // thin dark outline
    x.strokeStyle = "rgba(0,0,0,0.45)";
    x.lineWidth = 0.035;
    x.stroke(body);
    return { canvas: c, ppm: CAR_PPM, w, h, body };
  }

  function carShadow(spr) {
    const c = canvas(spr.w + 40, spr.h + 40);
    const x = c.getContext("2d");
    x.filter = "blur(7px)";
    x.translate(20 + spr.w / 2, 20 + spr.h / 2);
    x.scale(spr.ppm, spr.ppm);
    x.fillStyle = "rgba(0,0,0,0.85)";
    x.beginPath();
    x.roundRect(-2.45, -1.02, 4.9, 2.04, 0.5);
    x.fill();
    return { canvas: c, ppm: spr.ppm, w: c.width, h: c.height };
  }

  // ---------------------------------------------------------------------------------------
  // Trees: round canopies with lumpy edges and a light side toward the sun (north-west).
  const TREE_PPM = 20;
  function treeSprite(seed, radius, hue) {
    const rnd = mulberry32(seed);
    const R = radius * TREE_PPM;
    const s = Math.ceil(R * 2.6);
    const c = canvas(s, s);
    const x = c.getContext("2d");
    const cx = s / 2, cy = s / 2;
    const blobs = [];
    const n = 7 + Math.floor(rnd() * 6);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * R * 0.55;
      blobs.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.45 + rnd() * 0.35)]);
    }
    const base = hue;
    for (const [bx, by, br] of blobs) {
      const g = x.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
      g.addColorStop(0, `hsl(${base[0]},${base[1]}%,${base[2] + 14}%)`);
      g.addColorStop(0.55, `hsl(${base[0]},${base[1]}%,${base[2] + 2}%)`);
      g.addColorStop(1, `hsl(${base[0] + 4},${base[1] + 4}%,${base[2] - 9}%)`);
      x.fillStyle = g;
      x.beginPath();
      x.arc(bx, by, br, 0, Math.PI * 2);
      x.fill();
    }
    // leaf speckle
    const img = x.getImageData(0, 0, s, s);
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i + 3] === 0) continue;
      const k = (rnd() - 0.5) * 34;
      img.data[i] = Math.max(0, Math.min(255, img.data[i] + k));
      img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + k));
      img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + k * 0.6));
    }
    x.putImageData(img, 0, 0);
    // shadow silhouette
    const sh = canvas(s + 24, s + 24);
    const y = sh.getContext("2d");
    y.filter = "blur(7px)";
    y.globalAlpha = 1;
    y.drawImage(c, 12, 12);
    y.globalCompositeOperation = "source-in";
    y.filter = "none";
    y.fillStyle = "rgba(10,20,8,0.95)";
    y.fillRect(0, 0, sh.width, sh.height);
    return { canvas: c, shadow: sh, ppm: TREE_PPM, size: s, R: radius };
  }

  // Soft smoke puff (white-grey), alpha falls off smoothly.
  function smokeSprite() {
    const s = 128;
    const c = canvas(s, s);
    const x = c.getContext("2d");
    const rnd = mulberry32(99);
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * 18;
      const g = x.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 40);
      g.addColorStop(0, "rgba(236,236,232,0.42)");
      g.addColorStop(0.6, "rgba(226,226,222,0.18)");
      g.addColorStop(1, "rgba(220,220,216,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, s, s);
    }
    return c;
  }

  // Quadcopter camera drone from above, arms on the diagonals, rotor discs blurred.
  function droneSprite() {
    const s = 220;
    const c = canvas(s, s);
    const x = c.getContext("2d");
    x.translate(s / 2, s / 2);
    const arm = 70;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const ax = Math.cos(a) * arm, ay = Math.sin(a) * arm;
      x.strokeStyle = "#1d1f22";
      x.lineWidth = 9;
      x.lineCap = "round";
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(ax, ay);
      x.stroke();
      // rotor disc
      const g = x.createRadialGradient(ax, ay, 4, ax, ay, 38);
      g.addColorStop(0, "rgba(40,42,46,0.85)");
      g.addColorStop(0.25, "rgba(70,74,80,0.35)");
      g.addColorStop(0.92, "rgba(90,94,100,0.28)");
      g.addColorStop(1, "rgba(90,94,100,0)");
      x.fillStyle = g;
      x.beginPath();
      x.arc(ax, ay, 38, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#101113";
      x.beginPath();
      x.arc(ax, ay, 8, 0, Math.PI * 2);
      x.fill();
    }
    // body
    x.fillStyle = "#26292d";
    x.beginPath();
    x.roundRect(-30, -22, 60, 44, 12);
    x.fill();
    x.fillStyle = "#3a3e44";
    x.beginPath();
    x.roundRect(-22, -15, 44, 30, 8);
    x.fill();
    // gimbal camera (front)
    x.fillStyle = "#0b0c0d";
    x.beginPath();
    x.arc(34, 0, 9, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#6c7a88";
    x.beginPath();
    x.arc(36, -2, 3, 0, Math.PI * 2);
    x.fill();
    // nav lights
    x.fillStyle = "#ff3b30";
    x.beginPath();
    x.arc(-26, -18, 3.5, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#30d158";
    x.beginPath();
    x.arc(-26, 18, 3.5, 0, Math.PI * 2);
    x.fill();
    const sh = canvas(s, s);
    const y = sh.getContext("2d");
    y.filter = "blur(3px)";
    y.drawImage(c, 0, 0);
    y.globalCompositeOperation = "source-in";
    y.filter = "none";
    y.fillStyle = "rgba(0,0,0,0.9)";
    y.fillRect(0, 0, s, s);
    return { canvas: c, shadow: sh, size: s };
  }

  G.RaceSprites = {
    mulberry32, canvas, valueNoise, noiseCanvas, grainCanvas, hexToRgb, shade,
    carSprite, carShadow, treeSprite, smokeSprite, droneSprite, CAR_PPM, CAR_L, CAR_W, TREE_PPM,
  };
})(typeof window !== "undefined" ? window : globalThis);
