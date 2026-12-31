/** The dark stage behind the map and the shading that keeps words readable over it. */
import { INK } from "./broadcast";

export function backdrop(g: CanvasRenderingContext2D, W: number, H: number) {
  const k = W / 1080, bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, INK);
  bg.addColorStop(1, "#010205");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (const [x, y, a] of [[0.25, 0.55, 0.2], [0.82, 0.78, 0.13]]) {
    const glow = g.createRadialGradient(W * x, H * y, 0, W * x, H * y, H * 0.62);
    glow.addColorStop(0, `rgba(59,100,255,${a})`);
    glow.addColorStop(1, "rgba(59,100,255,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
  }
  g.fillStyle = "rgba(255,255,255,0.045)";
  for (let y = 27 * k; y < H; y += 54 * k) for (let x = 27 * k; x < W; x += 54 * k) g.fillRect(x, y, 2 * k, 2 * k);
}

/** Drawn once per film: `top` is where the map stage starts, `low` where the panel does (design units). */
export function shade(W: number, H: number, top: number, low: number) {
  const k = W / 1080, c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const t = g.createLinearGradient(0, 0, 0, (top + 50) * k);
  t.addColorStop(0, "rgba(3,5,12,0.9)");
  t.addColorStop(0.55, "rgba(3,5,12,0.5)");
  t.addColorStop(1, "rgba(3,5,12,0)");
  g.fillStyle = t;
  g.fillRect(0, 0, W, (top + 50) * k);
  const from = (low - 90) * k, l = g.createLinearGradient(0, from, 0, H);
  l.addColorStop(0, "rgba(3,5,12,0)");
  l.addColorStop(0.3, "rgba(3,5,12,0.82)");
  l.addColorStop(1, "rgba(2,3,8,0.97)");
  g.fillStyle = l;
  g.fillRect(0, from, W, H - from);
  const v = g.createRadialGradient(W / 2, H / 2, W * 0.45, W / 2, H / 2, H * 0.72);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  return c;
}
