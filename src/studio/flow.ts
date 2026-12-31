/** Moving air on a globe: streamlines worked out once, with light running along them, so any moment can be drawn on its own. */
import type { Globe } from "./globe";
import { alpha } from "./broadcast";
import { rng } from "./sky/kit";

/** One level of global wind, metres per second on a regular grid from the north pole and Greenwich. */
export type WindGrid = { lat0: number; dlat: number; lon0: number; dlon: number; ny: number; nx: number; u: number[]; v: number[]; valid: string };
export function windAt(w: WindGrid, lon: number, lat: number): [number, number] {
  const x = (((lon - w.lon0) % 360) + 360) % 360 / w.dlon, y = Math.min(w.ny - 1.001, Math.max(0, (lat - w.lat0) / w.dlat)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, i1 = (i + 1) % w.nx, k = j * w.nx, m = k + w.nx, p = i % w.nx;
  const s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), at = (g: number[]) => (g[k + p] * (1 - s) + g[k + i1] * s) * (1 - t) + (g[m + p] * (1 - s) + g[m + i1] * s) * t;
  return [at(w.u), at(w.v)];
}
export type Stream = { pts: Float32Array; speed: Float32Array; n: number; phase: number };

/** `count` streamlines, most of them where the air moves fastest. `reach` is how many degrees a 50 m/s wind runs. */
export function streams(w: WindGrid, count: number, o: { floor: number; reach?: number; steps?: number; seed?: number }): Stream[] {
  const r = rng(o.seed ?? 3), out: Stream[] = [], steps = o.steps ?? 64, top = Math.max(...w.u.map((u, i) => Math.hypot(u, w.v[i]))), step = (o.reach ?? 46) / 50 / steps;
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    let lon = r() * 360 - 180, lat = Math.asin(r() * 1.94 - 0.97) * 57.2958;
    const [u0, v0] = windAt(w, lon, lat), s0 = Math.hypot(u0, v0);
    if (s0 < o.floor * (0.5 + r() * 0.5) || r() > 0.12 + 0.88 * (s0 / top) ** 1.2) continue;
    const pts = new Float32Array(steps * 2), speed = new Float32Array(steps);
    let n = 0;
    for (; n < steps; n++) {
      const [u, v] = windAt(w, lon, lat), s = Math.hypot(u, v);
      if (s < o.floor * 0.4 || Math.abs(lat) > 86) break;
      pts[n * 2] = lon; pts[n * 2 + 1] = lat; speed[n] = s;
      // Two half steps keep tight curves true.
      const c = Math.cos(lat * 0.01745), ml = lon + (u * step * 0.5) / c, mt = lat + v * step * 0.5, [u2, v2] = windAt(w, ml, mt);
      lon += (u2 * step) / Math.cos(mt * 0.01745); lat += v2 * step;
    }
    if (n > 12) out.push({ pts, speed, n, phase: r() });
  }
  return out;
}

/** Draws the light running along every stream at time `t`, colored by speed. */
export function drawStreams(g: CanvasRenderingContext2D, globe: Globe, list: Stream[], t: number, o: { u: number; bands: { from: number; color: string }[]; lift: (speed: number) => number; width?: number; pace?: number; tail?: number; a?: number }) {
  const tail = o.tail ?? 18, B = 4, paths = o.bands.map(() => Array.from({ length: B }, () => new Path2D())), heads = o.bands.map(() => new Path2D());
  for (const s of list) {
    const run = s.n + tail, head = (t * (o.pace ?? 26) + s.phase * run) % run, from = Math.max(0, Math.floor(head - tail)), to = Math.min(s.n - 1, Math.floor(head));
    let px = 0, py = 0, on = false;
    for (let i = from; i <= to; i++) {
      const p = globe.project(s.pts[i * 2], s.pts[i * 2 + 1], o.lift(s.speed[i]));
      if (p.front && on) {
        let c = 0;
        while (c + 1 < o.bands.length && s.speed[i] >= o.bands[c + 1].from) c++;
        const q = paths[c][Math.min(B - 1, Math.max(0, Math.floor(((i - (head - tail)) / tail) * B)))];
        q.moveTo(px, py);
        q.lineTo(p.x, p.y);
        if (i === to && head < s.n) heads[c].rect(p.x - 1.1 * o.u, p.y - 1.1 * o.u, 2.2 * o.u, 2.2 * o.u);
      }
      px = p.x; py = p.y; on = p.front;
    }
  }
  g.save();
  g.lineCap = "round";
  g.globalCompositeOperation = "lighter";
  o.bands.forEach((b, c) => {
    const w = (o.width ?? 1.6) * (0.8 + c * 0.22) * o.u;
    for (let i = 0; i < B; i++) {
      g.strokeStyle = alpha(b.color, ((i + 1) / B) ** 1.5 * 0.85 * (o.a ?? 1));
      g.lineWidth = w * (0.6 + (0.6 * i) / B);
      g.stroke(paths[c][i]);
    }
    g.fillStyle = `rgba(255,255,255,${0.85 * (o.a ?? 1)})`;
    g.fill(heads[c]);
  });
  g.restore();
}

/** The wind's speed painted as a soft world map for the globe to wear. */
export function speedMap(w: WindGrid, bands: { from: number; color: string }[], strength = 0.8) {
  const cv = document.createElement("canvas"), W = 1440, H = 720;
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!, img = g.createImageData(W, H), rgb = bands.map((b) => [1, 3, 5].map((i) => parseInt(b.color.slice(i, i + 2), 16)));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = windAt(w, (x / W) * 360 - 180, 90 - (y / H) * 180), s = Math.hypot(u, v);
    let k = 0;
    while (k + 1 < bands.length && s >= bands[k + 1].from) k++;
    const f = k + 1 < bands.length ? Math.max(0, (s - bands[k].from) / (bands[k + 1].from - bands[k].from)) : 0, a = Math.min(1, Math.max(0, (s - bands[1].from * 0.55) / (bands[2].from - bands[1].from * 0.55))), i = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) img.data[i + c] = rgb[k][c] + ((rgb[k + 1] ?? rgb[k])[c] - rgb[k][c]) * f;
    img.data[i + 3] = 255 * a * strength;
  }
  g.putImageData(img, 0, 0);
  return cv;
}
