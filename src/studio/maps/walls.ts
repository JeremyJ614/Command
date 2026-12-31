/** Pieces for maps that single one shape out: walls of light around it, and a seamless dive from a wide map into a close one. */
import type { Ctx } from "../broadcast";
import { alpha } from "../sky/kit";
import type { Box } from "../geo";
import type { Rect } from "../scene3d";

type At = (u: number, v: number, h?: number) => [number, number];
/** Points along a ring close enough together that a wall follows the ground. */
export function finely(ring: [number, number][], step = 0.012): [number, number][] {
  const out: [number, number][] = [];
  ring.forEach(([x, y], i) => { const [a, b] = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(a - x, b - y) / step)); for (let j = 0; j < n; j++) out.push([x + ((a - x) * j) / n, y + ((b - y) * j) / n]); });
  return out;
}
/** A curtain of light standing on a ring (map fractions), brightest where it meets the ground, with a pulse climbing it. */
export function curtain(c: Ctx, at: At, ring: [number, number][], height: number, color: string, t: number, a = 1) {
  if (a <= 0 || ring.length < 3) return;
  const { g, u } = c, base = ring.map(([x, y]) => at(x, y, 0.004)), top = ring.map(([x, y], i): [number, number] => [base[i][0], at(x, y, 0.004 + height)[1]]), N = 14, n = ring.length;
  const lerp = (i: number, k: number): [number, number] => [base[i][0] + (top[i][0] - base[i][0]) * k, base[i][1] + (top[i][1] - base[i][1]) * k];
  const loop = (k: number) => { g.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = lerp(i % n, k); if (i) g.lineTo(x, y); else g.moveTo(x, y); } };
  g.save();
  g.lineJoin = g.lineCap = "round";
  loop(0);
  g.fillStyle = alpha(color, 0.1 * a);
  g.fill();
  if (height > 0.002) {
    g.globalCompositeOperation = "lighter";
    for (let j = 0; j < N; j++) {
      const k0 = j / N, k1 = (j + 1) / N;
      g.beginPath();
      for (let i = 0; i < n; i++) { const q = (i + 1) % n, A = lerp(i, k0), B = lerp(q, k0), C = lerp(q, k1), D = lerp(i, k1); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(C[0], C[1]); g.lineTo(D[0], D[1]); g.closePath(); }
      g.fillStyle = alpha(color, 0.5 * a * (1 - k0) ** 1.25);
      g.fill();
    }
    for (const off of [0, 0.5]) { const k = (t * 0.42 + off) % 1; loop(k); g.strokeStyle = alpha(color, 0.75 * a * (1 - k) ** 1.4); g.lineWidth = 2.2 * u; g.stroke(); }
    g.globalCompositeOperation = "source-over";
  }
  const beat = 0.5 + 0.5 * Math.sin(t * 3.4);
  loop(0);
  g.strokeStyle = `rgba(3,6,14,${0.8 * a})`;
  g.lineWidth = 11 * u;
  g.stroke();
  g.shadowColor = color;
  g.shadowBlur = (18 + 18 * beat) * u;
  g.strokeStyle = alpha(color, a);
  g.lineWidth = 6 * u;
  g.stroke();
  g.shadowBlur = 0;
  g.strokeStyle = `rgba(255,255,255,${(0.45 + 0.4 * beat) * a})`;
  g.lineWidth = 1.8 * u;
  g.stroke();
  g.restore();
}
/** A rectangle of one map, as fractions of another map's box. */
export const across = (r: Rect, from: Box, to: Box): Rect => { const X = (u: number) => (from.x0 + u * (from.x1 - from.x0) - to.x0) / (to.x1 - to.x0), Y = (v: number) => (from.y0 + v * (from.y1 - from.y0) - to.y0) / (to.y1 - to.y0); return [X(r[0]), Y(r[1]), X(r[2]), Y(r[3])]; };
/** The camera's rectangle part way from one to another, shrinking evenly to the eye rather than to the ruler. */
export function dive(a: Rect, b: Rect, k: number): Rect {
  const wa = a[2] - a[0], wb = b[2] - b[0], w = wa * (wb / wa) ** k, s = Math.abs(wa - wb) < 1e-9 ? k : (wa - w) / (wa - wb), h = (a[3] - a[1]) * ((b[3] - b[1]) / (a[3] - a[1])) ** k;
  const x = (a[0] + a[2]) / 2 + ((b[0] + b[2]) / 2 - (a[0] + a[2]) / 2) * s, y = (a[1] + a[3]) / 2 + ((b[1] + b[3]) / 2 - (a[1] + a[3]) / 2) * s;
  return [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
}
