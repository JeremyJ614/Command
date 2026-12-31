/** Lightning, drawn the same way every time for a seed. */
import { alpha, rng, type HudCtx } from "./kit";

type Pt = [number, number];

/** The jagged points of a bolt from a to b, with a few forks. Same seed, same bolt. */
function boltPath(a: Pt, b: Pt, seed: number, rough: number) {
  const r = rng(seed);
  const main: Pt[] = [a];
  const n = 14;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 1; i < n; i++) {
    const k = i / n;
    const off = (r() - 0.5) * rough * len * 0.22 * Math.sin(Math.PI * k);
    main.push([a[0] + dx * k + nx * off, a[1] + dy * k + ny * off]);
  }
  main.push(b);
  const forks: Pt[][] = [];
  for (let f = 0; f < 3; f++) {
    const at = 3 + Math.floor(r() * (n - 6));
    const p = main[at];
    const fork: Pt[] = [p];
    const side = r() < 0.5 ? -1 : 1;
    let [x, y] = p;
    const steps = 4 + Math.floor(r() * 3);
    for (let s = 0; s < steps; s++) {
      x += (dx / n) * 0.8 + nx * side * len * 0.035 * (0.6 + r());
      y += (dy / n) * 0.8 + ny * side * len * 0.035 * (0.6 + r());
      fork.push([x, y]);
    }
    forks.push(fork);
  }
  return { main, forks };
}

function strokePts(g: CanvasRenderingContext2D, pts: Pt[], upto: number) {
  const last = Math.max(1, Math.floor((pts.length - 1) * upto));
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i <= last; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.stroke();
}

/**
 * A lightning bolt from `a` to `b`. `age` is seconds since it struck: it races down in the first
 * 0.12 s, glows, flickers once and fades by `life`.
 */
export function bolt(
  h: HudCtx,
  a: Pt,
  b: Pt,
  age: number,
  o: { seed: number; color: string; width?: number; life?: number },
) {
  const life = o.life ?? 0.9;
  if (age < 0 || age > life) return;
  const { g, u } = h;
  const { main, forks } = boltPath(a, b, o.seed, 1);
  const draw = Math.min(1, age / 0.12);
  const flick = age > 0.22 && age < 0.3 ? 0.35 : 1;
  const fade = 1 - Math.max(0, (age - 0.3) / (life - 0.3));
  const w = (o.width ?? 3) * u;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = flick * fade;
  g.shadowColor = o.color;
  g.shadowBlur = 26 * u;
  g.strokeStyle = alpha(o.color, 0.85);
  g.lineWidth = w * 2.4;
  strokePts(g, main, draw);
  g.lineWidth = w * 0.9;
  for (const f of forks) strokePts(g, f, draw);
  g.shadowBlur = 8 * u;
  g.strokeStyle = "#ffffff";
  g.lineWidth = w;
  strokePts(g, main, draw);
  g.restore();
}

