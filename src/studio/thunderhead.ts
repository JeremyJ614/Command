/** A thunderhead seen from the side, shaped from cloud noise and lit like the real thing: sun from the upper left, the storm's own color in its shadows. */
const cell = (n: number) => { const s = Math.sin(n) * 43758.5453; return s - Math.floor(s); };
/** Rounded billows: 1 in the middle of a puff, 0 in the creases between puffs. */
function billow(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let near = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const n = (ix + i) * 127.1 + (iy + j) * 311.7 + seed * 74.7, dx = ix + i + cell(n) - x, dy = iy + j + cell(n + 53.3) - y;
    near = Math.min(near, dx * dx + dy * dy);
  }
  return Math.max(0, 1 - near);
}
const soft = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

const made = new Map<string, HTMLCanvasElement>();
/** `tall` is height over half-width. The picture spans one half-width to each side, plus a tenth above. */
export function thunderhead(color: string, seed: number, tall: number, width: number): HTMLCanvasElement {
  const key = `${color}|${seed}|${tall.toFixed(1)}|${width}`, had = made.get(key);
  if (had) return had;
  if (made.size > 80) made.clear();
  const T = Number(tall.toFixed(1)), W = width, H = Math.round((W / 2) * T * 1.1), cv = document.createElement("canvas"), thick = new Float32Array(W * H), g = (cv.width = W, cv.height = H, cv.getContext("2d")!), img = g.createImageData(W, H), out = img.data;
  const tint = rgb(color), deep = [11, 18, 40], anvil = Math.min(0.3, T * 0.14);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    // x runs -1 to 1; y runs down from the storm's top in the same units.
    const x = (px / W) * 2 - 1, y = (py / H) * T * 1.1 - T * 0.1, f = y / T;
    const lean = -0.06 + 0.05 * Math.sin(f * 5 + seed), half = 0.27 + 0.13 * soft(0.45, 1, f) + 0.12 * soft(0.3, 0.05, f), tower = f > 1 ? -1 : 1 - Math.abs(x - lean) / half - soft(0.95, 1, f) * 0.5 - soft(0.13, 0, f) * 1.9;
    const reach = x < lean ? 0.66 : 0.98, d = Math.abs(x - lean) / reach, cap = 1 - ((y - anvil * (0.62 + 0.1 * d)) / (anvil * (0.75 - 0.5 * d))) ** 2 - d ** 5 * 1.4;
    const shape = Math.max(tower, d < 1.15 ? cap * 0.62 : -1), stretch = soft(anvil * 1.5, anvil * 0.8, y) * soft(0.28, 0.5, Math.abs(x - lean));
    if (shape < -0.75) { thick[py * W + px] = -1; continue; }
    // Under the anvil's ends the billows are drawn out by the wind.
    const u = x * (1 - 0.55 * stretch), v = y * (1 + 0.8 * stretch), n = billow(u * 3.6, v * 3.6, seed) * 0.52 + billow(u * 8 + 7, v * 8, seed + 3) * 0.28 + billow(u * 17, v * 17 + 5, seed + 9) * 0.12 + billow(u * 32, v * 32, seed + 21) * 0.04;
    thick[py * W + px] = shape * 0.75 + (n - 0.54) * 1.02;
  }
  const z = (x: number, y: number) => { const t = thick[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))]; return Math.sqrt(Math.max(0, t)); };
  const step = Math.max(1, Math.round(W / 240)), steep = W / step / 7.5;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = thick[y * W + x];
    if (t <= 0) continue;
    const nx = (z(x - step, y) - z(x + step, y)) * steep, ny = (z(x, y - step) - z(x, y + step)) * steep, len = Math.hypot(nx, ny, 1);
    // Sun from the upper left, less of it down the tower and on the far side; the sky fills in from above.
    const f = y / H, sun = Math.max(0, (nx * -0.58 + ny * -0.6 + 0.55) / len), far = soft(-0.1, 0.5, (x / W) * 2 - 1) * soft(0.14, 0.3, f), light = Math.min(1, sun * (1.02 - 0.3 * f) * (1 - far * 0.45) + 0.1 + 0.12 * Math.max(0, -ny / len)), dark = 1 - light, foot = soft(0.9, 1, f);
    const o = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) {
      const bright = 255 * 0.87 + tint[c] * 0.13, half = tint[c] * 0.72 + 60, shade = tint[c] * 0.3 + deep[c] * 0.7, v = dark < 0.45 ? bright + (half - bright) * (dark / 0.45) : half + (shade - half) * ((dark - 0.45) / 0.55);
      out[o + c] = v * (1 - foot * 0.6) + shade * foot * 0.6;
    }
    out[o + 3] = 255 * soft(0, 0.1, t);
  }
  g.putImageData(img, 0, 0);
  made.set(key, cv);
  return cv;
}
