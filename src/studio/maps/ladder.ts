/** The threat ladder under an outlook map: every level as a step, the ones on the map lit, the highest crowned. */
import { GOLD, TEXT, alpha, clamp, ease, panel, type Ctx } from "../broadcast";
import { vivid } from "./areas";

export type Step = { label: string; color: string };
export type Ladder = { head: string; right: string; steps: Step[]; on: Set<number>; top: number; lines: { tag: string; color: string; text: string }[] };

function wrap(g: CanvasRenderingContext2D, text: string, w: number) {
  const out: string[] = [];
  for (const word of text.split(" ")) {
    const last = out[out.length - 1];
    if (last && g.measureText(`${last} ${word}`).width <= w) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

export function ladder(c: Ctx, b: { x: number; y: number; w: number; h: number }, t: number, o: Ladder) {
  const { g, u, font } = c, pad = 24 * u, crown = o.top >= 0 ? vivid(o.steps[o.top].color, 0.5) : GOLD;
  panel(c, b.x, b.y, b.w, b.h, crown);
  g.save();
  g.textBaseline = "alphabetic";
  g.font = `700 ${15 * u}px ${font.mono}`;
  g.letterSpacing = `${3 * u}px`;
  g.fillStyle = GOLD;
  g.textAlign = "left";
  g.fillText(o.head.toUpperCase(), b.x + pad, b.y + 33 * u);
  g.letterSpacing = "0px";
  g.textAlign = "right";
  g.font = `500 ${15 * u}px ${font.mono}`;
  g.fillStyle = alpha(TEXT, 0.72);
  g.fillText(o.right, b.x + b.w - pad, b.y + 33 * u);

  const n = o.steps.length, gap = 8 * u, sw = (b.w - pad * 2 - gap * (n - 1)) / n, y = b.y + 50 * u, h = 92 * u;
  o.steps.forEach((s, i) => {
    const x = b.x + pad + i * (sw + gap), lit = o.on.has(i), hot = i === o.top, k = ease((t - 0.8 - i * 0.12) / 0.5), bright = vivid(s.color, 0.45);
    g.save();
    g.globalAlpha *= k;
    g.beginPath();
    g.roundRect(x, y + (1 - k) * 20 * u, sw, h, 12 * u);
    const fill = g.createLinearGradient(0, y, 0, y + h);
    fill.addColorStop(0, alpha(bright, lit ? (hot ? 0.42 : 0.24) : 0.05));
    fill.addColorStop(1, alpha(bright, lit ? 0.08 : 0.02));
    g.fillStyle = fill;
    g.fill();
    if (hot) {
      g.shadowColor = bright;
      g.shadowBlur = (14 + 10 * Math.cos(t * 2.6)) * u;
    }
    g.strokeStyle = alpha(bright, hot ? 1 : lit ? 0.6 : 0.22);
    g.lineWidth = (hot ? 2.4 : 1.4) * u;
    g.stroke();
    g.shadowBlur = 0;
    // The true map color, as a bar.
    g.fillStyle = s.color;
    g.globalAlpha *= lit ? 1 : 0.5;
    g.beginPath();
    g.roundRect(x + 10 * u, y + 11 * u, (sw - 20 * u) * clamp((t - 0.9 - i * 0.12) / 0.6), 9 * u, 4.5 * u);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.lineWidth = u;
    g.stroke();
    const [name, words] = s.label.split(" · ");
    let size = 25;
    g.textAlign = "center";
    g.fillStyle = lit ? "#fff" : alpha(TEXT, 0.62);
    let lines: string[] = [];
    for (; size > 13; size--) {
      g.font = `800 ${size * u}px ${font.display}`;
      lines = wrap(g, name.toUpperCase(), sw - 16 * u);
      if (lines.length <= 2 && lines.every((l) => g.measureText(l).width <= sw - 14 * u)) break;
    }
    const block = lines.length * size + (words ? 18 : 0), first = y + (25 + (62 - block) / 2 + size * 0.86) * u;
    lines.forEach((l, j) => g.fillText(l, x + sw / 2, first + j * size * u));
    if (words) {
      g.font = `700 ${14.5 * u}px ${font.body}`;
      g.fillStyle = lit ? bright : alpha(TEXT, 0.55);
      g.fillText(words, x + sw / 2, first + (lines.length * size - 5) * u, sw - 12 * u);
    }
    g.restore();
  });

  g.textAlign = "left";
  o.lines.forEach((l, i) => {
    const k = ease((t - 2.6 - i * 0.2) / 0.6), ly = y + h + (32 + i * 29) * u;
    g.save();
    g.globalAlpha *= k;
    g.font = `800 ${23 * u}px ${font.display}`;
    g.fillStyle = l.color;
    if (l.tag) g.fillText(l.tag.toUpperCase(), b.x + pad, ly);
    const w = l.tag ? g.measureText(l.tag.toUpperCase()).width + 14 * u : 0;
    g.font = `500 ${20 * u}px ${font.body}`;
    g.fillStyle = TEXT;
    let text = l.text;
    const room = b.w - pad * 2 - w, parts = text.split(", ");
    // Too many states for the line: name the most covered and count the rest.
    for (let keep = parts.length - 1; keep > 0 && g.measureText(text).width > room; keep--) text = `${parts.slice(0, keep).join(", ")} and ${parts.length - keep} more`;
    g.fillText(text, b.x + pad + w, ly, room);
    g.restore();
  });
  g.restore();
}
