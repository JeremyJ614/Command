/** The scale under a climate outlook: one side against the other, normal in the middle, the chances on the map lit. */
import { TEXT, alpha, clamp, ease, type Ctx } from "../broadcast";
import { vivid } from "./areas";
import { facts, frame, heading, type Fact } from "./board";
import type { Step } from "./ladder";

export type Side = { name: string; steps: Step[]; on: Set<number> };
export function tilt(c: Ctx, b: { x: number; y: number; w: number; h: number }, t: number, o: { head: string; right: string; left: Side; mid: Step; midOn: boolean; other: Side; edge: string; lines: Fact[] }) {
  const { g, u, font } = c, pad = 24 * u;
  frame(c, b.x, b.y, b.w, b.h, o.edge);
  heading(c, b, o.head, o.right);
  const y = b.y + 78 * u, h = 34 * u, n = o.left.steps.length, mid = 104 * u, w = (b.w - pad * 2 - mid) / (n * 2), center = b.x + b.w / 2;
  const cell = (x: number, cw: number, step: Step, lit: boolean, delay: number, label: string) => {
    const k = ease((t - 0.8 - delay) / 0.45), bright = vivid(step.color, 0.45);
    g.save();
    g.globalAlpha *= k;
    if (lit) {
      g.shadowColor = bright;
      g.shadowBlur = 16 * u;
    }
    g.fillStyle = step.color;
    g.globalAlpha *= lit ? 1 : 0.2;
    g.beginPath();
    g.roundRect(x + 2 * u, y + (1 - k) * 14 * u, cw - 4 * u, h, 6 * u);
    g.fill();
    g.shadowBlur = 0;
    if (lit) {
      const gloss = g.createLinearGradient(0, y, 0, y + h);
      gloss.addColorStop(0, "rgba(255,255,255,0.4)");
      gloss.addColorStop(0.5, "rgba(255,255,255,0)");
      g.fillStyle = gloss;
      g.fill();
    }
    g.globalAlpha = k * (lit ? 1 : 0.5);
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.font = `800 ${19 * u}px ${font.display}`;
    g.fillStyle = lit ? "#fff" : TEXT;
    g.fillText(label, x + cw / 2, y + h + 22 * u, cw - 2 * u);
    g.restore();
  };
  cell(center - mid / 2, mid, o.mid, o.midOn, 0, "NORMAL");
  o.left.steps.forEach((s, i) => cell(center - mid / 2 - (i + 1) * w, w, s, o.left.on.has(i), 0.1 + i * 0.08, s.label));
  o.other.steps.forEach((s, i) => cell(center + mid / 2 + i * w, w, s, o.other.on.has(i), 0.1 + i * 0.08, s.label));
  g.save();
  g.globalAlpha *= clamp((t - 1.4) / 0.6);
  g.textBaseline = "alphabetic";
  g.font = `800 ${20 * u}px ${font.display}`;
  for (const [side, x, align] of [[o.left, b.x + pad, "left"], [o.other, b.x + b.w - pad, "right"]] as const) {
    g.textAlign = align;
    g.fillStyle = side.on.size ? vivid(side.steps[2].color, 0.55) : alpha(TEXT, 0.5);
    g.fillText(align === "left" ? `◀ ${side.name.toUpperCase()}` : `${side.name.toUpperCase()} ▶`, x, y - 11 * u);
  }
  g.restore();
  facts(c, b.x + pad, y + h + 62 * u, b.w - pad * 2, t - 2.6, o.lines);
}
