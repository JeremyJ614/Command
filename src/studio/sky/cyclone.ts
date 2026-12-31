/** A hurricane from space, worked out pixel by pixel: noise wound along spiral arms, lit from one side like real cloud tops. */
import { mix, rng } from "./kit";

const made = new Map<string, HTMLCanvasElement>();
const step = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Square picture, `size` pixels, the storm's edge touching the sides. `eye` is the eye's radius as a share of the storm. */
export function cyclone(size: number, tint = "#7fb2ff", eye = 0.045): HTMLCanvasElement {
  const key = `${size}${tint}${eye}`, had = made.get(key);
  if (had) return had;
  const r = rng(77), grid = Float32Array.from({ length: 65536 }, () => r());
  // Smooth noise that repeats every `wrap` cells around the storm, so the bands have no seam.
  const noise = (x: number, y: number, wrap: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), y0 = ((yi % wrap) + wrap) % wrap, y1 = (y0 + 1) % wrap;
    const at = (i: number, j: number) => grid[((i * 197 + j * 7919) & 65535) >>> 0];
    const a = at(xi, y0), b = at(xi + 1, y0), c = at(xi, y1), d = at(xi + 1, y1);
    return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
  };
  const n = size, half = n / 2, field = new Float32Array(n * n), TAU = Math.PI * 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (x + 0.5 - half) / half, dy = (y + 0.5 - half) / half, d = Math.hypot(dx, dy);
    if (d >= 1) continue;
    const l = Math.log(Math.max(d, 0.004) / eye), wind = l > 0 ? l * 1.55 : l * 0.4, v = (Math.atan2(dy, dx) + wind) / TAU + 2;
    const bend = (noise(l * 2.2 + 40, v * 9, 9) - 0.5) * 0.09, w = v + bend * step(0.05, 0.3, d);
    const broad = noise(l * 1.3, w * 7, 7), bands = noise(l * 2.6 + 9, w * 19, 19), fine = noise(l * 9 + 3, w * 44, 44), cells = noise(l * 26 + 5, w * 120, 120), grit = noise(l * 60 + 8, w * 290, 290);
    const arms = 0.5 + 0.5 * Math.cos(TAU * 2 * w), core = 1 - step(eye * 1.6, 0.34, d), out = 1 - step(0.45, 1, d);
    let c = core * 0.95 + (broad * 0.55 + bands * 0.5 + arms * 0.42 - 0.62) * (0.55 + 0.6 * out) + (fine - 0.5) * 0.34 + (cells - 0.5) * (0.12 + 0.12 * (1 - core)) + (grit - 0.5) * 0.07;
    c *= out * 0.55 + 0.45 * (1 - step(0.8, 1, d));
    // The clear eye, with the wall leaning over its rim.
    c *= step(eye * 0.72, eye * 1.25, d + (fine - 0.5) * eye * 0.35);
    field[y * n + x] = Math.max(0, c);
  }
  const cv = document.createElement("canvas");
  cv.width = cv.height = n;
  const g = cv.getContext("2d")!, img = g.createImageData(n, n), px = img.data, rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), dark = rgb(mix("#1a3360", tint, 0.16)), mid = rgb(mix("#9db8df", tint, 0.18)), top = rgb("#ffffff"), k = n / 1100, reach = Math.max(1, Math.round(2 * k));
  for (let y = reach; y < n - reach; y++) for (let x = reach; x < n - reach; x++) {
    const i = y * n + x, c = field[i];
    if (c <= 0.02) continue;
    const sx = field[i + reach] - field[i - reach], sy = field[i + reach * n] - field[i - reach * n], lit = Math.min(1, Math.max(0, 0.5 + c * 0.24 - (sx * 0.75 + sy * 0.9) * -2.1)), a = step(0.03, 0.52, c);
    const [p, q, t] = lit < 0.55 ? [dark, mid, lit / 0.55] : [mid, top, (lit - 0.55) / 0.45];
    for (let j = 0; j < 3; j++) px[i * 4 + j] = p[j] + (q[j] - p[j]) * t;
    px[i * 4 + 3] = 255 * a;
  }
  g.putImageData(img, 0, 0);
  if (made.size > 3) made.clear();
  made.set(key, cv);
  return cv;
}
