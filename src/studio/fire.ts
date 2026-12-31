/** Fire as light: flames licking along a line on the ground, embers and drifting smoke. Every moment is worked out from the clock, so any frame can be drawn alone. */
import type { Ctx } from "./broadcast";
import { rng } from "./sky/kit";

type At = (u: number, v: number, h?: number) => [number, number];
const puffs = new Map<string, HTMLCanvasElement>();
/** One soft ball of light or smoke, painted once. */
function puff(color: string, hard: number) {
  const key = color + hard;
  let c = puffs.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = 96;
    const g = c.getContext("2d")!, r = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    r.addColorStop(0, `rgba(${color},1)`); r.addColorStop(hard, `rgba(${color},0.55)`); r.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = r;
    g.fillRect(0, 0, 96, 96);
    puffs.set(key, c);
  }
  return c;
}
export type Spark = { u: number; v: number; phase: number; speed: number; size: number; sway: number; near: number };
/** Places along the edges where fire burns, chosen once; `most` of them however long the edge is. */
export function sparksOn(rings: [number, number][][], most: number, seed = 5): Spark[] {
  const r = rng(seed), seg: { a: [number, number]; b: [number, number]; to: number }[] = [];
  let sum = 0;
  for (const ring of rings) ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; sum += Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push({ a, b, to: sum }); });
  return Array.from({ length: most }, () => { const d = r() * sum; let lo = 0, hi = seg.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (seg[m].to < d) lo = m + 1; else hi = m; } const { a, b } = seg[lo], k = r(); return { u: a[0] + (b[0] - a[0]) * k, v: a[1] + (b[1] - a[1]) * k, phase: r(), speed: 0.75 + r() * 0.7, size: 0.5 + r() * r() * 1.3, sway: r() * 6.28, near: a[1] + (b[1] - a[1]) * k }; }).sort((p, q) => p.near - q.near);
}
/** Flames and embers at `t`. `size` is a flame's width in pixels of a 1080 picture; `lit` 0..1 brings them up. */
export function flames(c: Ctx, at: At, list: Spark[], t: number, size: number, lit: number) {
  if (lit <= 0) return;
  const { g, u } = c, hot = puff("255,226,140", 0.3), mid = puff("255,128,28", 0.35), low = puff("214,38,10", 0.4);
  g.save();
  g.globalCompositeOperation = "lighter";
  list.forEach((s, i) => {
    const [x, y] = at(s.u, s.v), k = (t * s.speed * 1.25 + s.phase) % 1, w = size * s.size * u * (0.7 + 0.5 * lit), rise = w * (2.5 * k), sway = Math.sin(t * 5 + s.sway + k * 4) * w * 0.32 * k, a = lit * Math.sin(Math.PI * Math.min(1, k * 1.15 + 0.08)) * 0.8;
    if (a <= 0.02) return;
    const pic = k < 0.3 ? hot : k < 0.66 ? mid : low, W = w * (1.25 - k * 0.75), H = W * 1.7;
    g.globalAlpha = Math.max(0, a);
    g.drawImage(pic, x - W / 2 + sway, y - rise - H * 0.72, W, H);
    // A few sparks break loose and ride the heat up.
    if (i % 7 === 0) { const e = (t * 0.33 * s.speed + s.phase) % 1, ex = x + Math.sin(e * 7 + s.sway) * 30 * u + e * 70 * u, ey = y - e * 260 * u * s.speed, q = (1.4 + s.size * 1.6) * u; g.globalAlpha = lit * (1 - e) * 0.95; g.fillStyle = e < 0.5 ? "#ffd27a" : "#ff7a2a"; g.beginPath(); g.arc(ex, ey, q, 0, 7); g.fill(); }
  });
  g.restore();
}
/** Smoke leaning away on the wind, drawn behind the flames. */
export function smoke(c: Ctx, at: At, list: Spark[], t: number, size: number, lit: number) {
  const { g, u } = c, dark = puff("74,66,66", 0.5);
  g.save();
  list.forEach((s, i) => { if (i % 5) return; const k = (t * 0.13 * s.speed + s.phase) % 1, [x, y] = at(s.u, s.v), w = size * (2.6 + k * 7) * (0.7 + s.size * 0.4) * u; g.globalAlpha = lit * 0.17 * Math.sin(Math.PI * k) ** 0.8; g.drawImage(dark, x - w / 2 + k * 190 * u, y - w / 2 - k * 210 * u, w, w * 0.8); });
  g.restore();
}
