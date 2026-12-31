import type { Tone } from "./types";

/** Levels then a smooth curve through five points, as a 256-step table (never goes backwards on itself). */
export function toneTable({ curve, black, gamma, white }: Tone) {
  const n = curve.length - 1, step = 1 / n;
  const slope = curve.slice(0, n).map((y, i) => (curve[i + 1] - y) / step);
  const m = curve.map((_, i) => (i === 0 ? slope[0] : i === n ? slope[n - 1] : slope[i - 1] * slope[i] <= 0 ? 0 : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i])));
  const out = new Uint8Array(256 * 4);
  for (let v = 0; v < 256; v++) {
    const x = Math.pow(Math.min(1, Math.max(0, (v / 255 - black) / Math.max(0.02, white - black))), 1 / gamma);
    const i = Math.min(n - 1, Math.floor(x / step)), t = (x - i * step) / step, t2 = t * t, t3 = t2 * t;
    const y = (2 * t3 - 3 * t2 + 1) * curve[i] + (t3 - 2 * t2 + t) * step * m[i] + (-2 * t3 + 3 * t2) * curve[i + 1] + (t3 - t2) * step * m[i + 1];
    const b = Math.round(Math.min(1, Math.max(0, y)) * 255);
    out.set([b, b, b, 255], v * 4);
  }
  return out;
}
