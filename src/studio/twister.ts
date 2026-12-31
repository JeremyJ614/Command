/** A tornado standing on the map: a turning, lit funnel with its debris cloud, drawn on a canvas at any size. */
import type { Ctx } from "./broadcast";
import { mix, rng } from "./sky/kit";

const seeds = Array.from({ length: 90 }, ((r) => () => [r(), r(), r(), r()])(rng(11)));
/** `x, y` is where it touches the ground (pixels), `size` its height; `lean` tips the top sideways. */
export function twister(c: Ctx, x: number, y: number, size: number, t: number, a: number, o: { color?: string; lean?: number; width?: number } = {}) {
  if (a <= 0) return;
  const { g } = c, S = size * (0.6 + 0.4 * a), wide = o.width ?? 1, tint = o.color ?? "#9fb0cc", N = 46;
  const at = (k: number): [number, number, number] => [x + (o.lean ?? 0.16) * S * k * k + Math.sin(t * 1.7 - k * 4.2) * 0.035 * S * k + Math.sin(t * 3.1 + k * 9) * 0.008 * S, y - S * k, S * (0.028 + 0.05 * k + 0.24 * k ** 3.4) * wide];
  g.save();
  g.globalAlpha = a;
  // Its shadow and glow on the ground.
  const glow = g.createRadialGradient(x, y, 0, x, y, S * 0.42);
  glow.addColorStop(0, mix(tint, "#ffffff", 0.2) + "88");
  glow.addColorStop(1, tint + "00");
  g.fillStyle = glow;
  g.beginPath();
  g.ellipse(x, y, S * 0.42, S * 0.17, 0, 0, 7);
  g.fill();
  for (let i = N; i >= 0; i--) {
    const k = i / N, [cx, cy, r] = at(k), turn = t * (7 - 3 * k) + k * 11, side = g.createLinearGradient(cx - r, 0, cx + r, 0), glint = 0.32 + 0.16 * Math.sin(turn);
    side.addColorStop(0, "rgba(14,18,30,0.95)");
    side.addColorStop(Math.max(0.05, glint - 0.16), "rgba(66,76,100,0.95)");
    side.addColorStop(glint, "rgba(196,206,226,0.95)");
    side.addColorStop(Math.min(0.95, glint + 0.26), "rgba(82,92,118,0.95)");
    side.addColorStop(1, "rgba(18,22,36,0.95)");
    g.globalAlpha = a * (k > 0.8 ? (1 - k) / 0.2 : 1) * 0.9;
    g.fillStyle = side;
    g.beginPath();
    g.ellipse(cx, cy, r, r * 0.34 + S * 0.012, 0, 0, 7);
    g.fill();
  }
  // Streaks wrapping around it.
  g.lineCap = "round";
  for (const [p, q, s, w] of seeds.slice(0, 44)) {
    const k = 0.05 + 0.75 * p, [cx, cy, r] = at(k), ang = q * 6.28 + t * (6.5 - 3 * k), front = Math.sin(ang) > -0.1;
    if (!front) continue;
    g.globalAlpha = a * 0.34 * Math.sin(ang + 0.1) * (1 - k * 0.7);
    g.strokeStyle = s > 0.5 ? "#e8eefc" : "#0c111f";
    g.lineWidth = S * (0.004 + 0.007 * w);
    g.beginPath();
    g.ellipse(cx, cy, r, r * 0.34, 0, Math.max(0.05, 1.57 - 0.9 + Math.cos(ang) * 0.8), Math.min(3.1, 1.57 + 0.3 + Math.cos(ang) * 0.8));
    g.stroke();
  }
  // Debris boiling around its foot.
  for (const [p, q, s, w] of seeds) {
    const ang = p * 6.28 + t * (2.6 + 2 * q), far = S * (0.05 + 0.15 * q) * wide, dx = Math.cos(ang) * far, up = S * 0.12 * s * (0.6 + 0.4 * Math.sin(t * 2 + p * 9)), r = S * (0.018 + 0.036 * w);
    const px = x + dx, py = y + Math.sin(ang) * far * 0.36 - up, m = g.createRadialGradient(px, py, 0, px, py, r), shade = Math.sin(ang) > 0 ? "168,150,128" : "88,80,76";
    m.addColorStop(0, `rgba(${shade},0.5)`);
    m.addColorStop(1, `rgba(${shade},0)`);
    g.globalAlpha = a * 0.9;
    g.fillStyle = m;
    g.beginPath();
    g.arc(px, py, r, 0, 7);
    g.fill();
  }
  g.restore();
}
