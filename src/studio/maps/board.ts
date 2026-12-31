/** The counting tiles and the report feed under the live maps. */
import { GOLD, TEXT, alpha, ease, halo, panel, type Ctx } from "../broadcast";
import { vivid } from "./areas";

type Spot = { x: number; y: number; w: number; h: number };
export type Tile = { label: string; count: number; color: string; /** Written after the number, such as %. */ unit?: string };
export type Fact = { tag: string; color: string; text: string };

export function heading(c: Ctx, b: Spot, left: string, right = "") {
  const { g, u, font } = c;
  g.save();
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.font = `700 ${15 * u}px ${font.mono}`;
  g.letterSpacing = `${3 * u}px`;
  g.fillStyle = GOLD;
  g.fillText(left.toUpperCase(), b.x + 24 * u, b.y + 33 * u);
  g.letterSpacing = "0px";
  g.textAlign = "right";
  g.font = `500 ${15 * u}px ${font.mono}`;
  g.fillStyle = alpha(TEXT, 0.72);
  g.fillText(right, b.x + b.w - 24 * u, b.y + 33 * u);
  g.restore();
}

/** Plain-word lines under a panel's scale, one after another. */
export function facts(c: Ctx, x: number, y: number, w: number, t: number, lines: Fact[]) {
  const { g, u, font } = c;
  g.save();
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  lines.forEach((l, i) => {
    g.save();
    g.globalAlpha *= ease((t - i * 0.2) / 0.6);
    g.font = `800 ${23 * u}px ${font.display}`;
    g.fillStyle = l.color;
    const ly = y + i * 29 * u, tag = l.tag.toUpperCase();
    if (tag) g.fillText(tag, x, ly);
    const off = tag ? g.measureText(tag).width + 14 * u : 0, room = w - off, parts = l.text.split(", ");
    g.font = `500 ${20 * u}px ${font.body}`;
    g.fillStyle = TEXT;
    let text = l.text;
    // Too many states for the line: name the most covered and count the rest.
    for (let keep = parts.length - 1; keep > 0 && g.measureText(text).width > room; keep--) text = `${parts.slice(0, keep).join(", ")} and ${parts.length - keep} more`;
    g.fillText(text, x + off, ly, room);
    g.restore();
  });
  g.restore();
}

export type Flag = { u: number; v: number; value: string; words: string; color: string; size?: number };
/** A value standing over its spot on a thread of light: no box, so the map under it stays in view. */
export function flags(c: Ctx, t: number, list: Flag[], at: (u: number, v: number) => [number, number], from: number) {
  const { g, u, font } = c;
  list.forEach((f, i) => {
    const k = ease((t - from - i * 0.35) / 0.7);
    if (k <= 0) return;
    const [x, y] = at(f.u, f.v), top = y - 74 * u * k, glow = vivid(f.color, 0.55);
    g.save();
    g.globalAlpha = k;
    const thread = g.createLinearGradient(0, y, 0, top);
    thread.addColorStop(0, "#fff");
    thread.addColorStop(1, alpha(glow, 0.15));
    g.strokeStyle = thread;
    g.lineWidth = 2.4 * u;
    g.shadowColor = glow;
    g.shadowBlur = 12 * u;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, top);
    g.stroke();
    g.fillStyle = "#fff";
    g.beginPath();
    g.ellipse(x, y, 7 * u, 4 * u, 0, 0, Math.PI * 2);
    g.fill();
    const ring = (t * 0.6 + i * 0.3) % 1;
    g.globalAlpha = k * (1 - ring);
    g.beginPath();
    g.ellipse(x, y, (8 + ring * 34) * u, (4.5 + ring * 19) * u, 0, 0, Math.PI * 2);
    g.stroke();
    g.shadowBlur = 0;
    g.globalAlpha = k;
    halo(c, f.words.toUpperCase(), x, top - 8 * u, { font: `700 ${18 * u}px ${font.mono}`, color: TEXT, width: 5 });
    halo(c, f.value, x, top - 30 * u, { font: `800 ${(f.size ?? 52) * u}px ${font.display}`, color: "#fff", glow, width: 8 });
    g.restore();
  });
}

/** Each kind as a lit tile whose number counts up. */
export function tiles(c: Ctx, b: Spot, t: number, list: Tile[], cols: number, rows: number) {
  const { g, u, font } = c, gap = 8 * u, w = (b.w - gap * (cols - 1)) / cols, h = (b.h - gap * (rows - 1)) / rows;
  list.slice(0, cols * rows).forEach((one, i) => {
    const x = b.x + (i % cols) * (w + gap), y = b.y + Math.floor(i / cols) * (h + gap), k = ease((t - 0.8 - i * 0.08) / 0.5), bright = vivid(one.color, 0.45);
    g.save();
    g.globalAlpha *= k * (one.count ? 1 : 0.55);
    const fill = g.createLinearGradient(0, y, 0, y + h);
    fill.addColorStop(0, alpha(bright, one.count ? 0.26 : 0.06));
    fill.addColorStop(1, alpha(bright, 0.05));
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(x, y + (1 - k) * 18 * u, w, h, 12 * u);
    g.fill();
    g.strokeStyle = alpha(bright, one.count ? 0.7 : 0.25);
    g.lineWidth = 1.4 * u;
    g.stroke();
    g.fillStyle = one.color;
    g.shadowColor = bright;
    g.shadowBlur = one.count ? 12 * u : 0;
    g.beginPath();
    g.roundRect(x + 10 * u, y + 11 * u, 7 * u, h - 22 * u, 3.5 * u);
    g.fill();
    g.shadowBlur = 0;
    const size = Math.min(44, (h / u) * 0.62), full = Math.round(one.count).toLocaleString("en-US") + (one.unit ?? ""), n = Math.round(one.count * ease((t - 1 - i * 0.08) / 1.2)).toLocaleString("en-US") + (one.unit ?? "");
    g.font = `800 ${size * u}px ${font.display}`;
    const nw = Math.max(g.measureText(full).width, 26 * u);
    g.textBaseline = "alphabetic";
    g.textAlign = "right";
    g.fillStyle = "#fff";
    g.shadowColor = alpha(bright, 0.9);
    g.shadowBlur = one.count ? 16 * u : 0;
    g.fillText(n, x + w - 14 * u, y + h / 2 + size * 0.35 * u);
    g.shadowBlur = 0;
    // The name, on two lines when it needs them.
    g.textAlign = "left";
    g.fillStyle = TEXT;
    const room = w - nw - 46 * u, words = one.label.split(" ");
    let s = 21, lines: string[] = [];
    for (; s > 12; s--) {
      g.font = `700 ${s * u}px ${font.display}`;
      lines = [];
      for (const word of words) {
        const last = lines[lines.length - 1];
        if (last && g.measureText(`${last} ${word}`).width <= room) lines[lines.length - 1] = `${last} ${word}`;
        else lines.push(word);
      }
      if (lines.length <= 2 && lines.every((l) => g.measureText(l).width <= room)) break;
    }
    lines.forEach((l, j) => g.fillText(l, x + 26 * u, y + h / 2 + (s * 0.35 + (j - (lines.length - 1) / 2) * s * 1.02) * u, room));
    g.restore();
  });
}

export type Rank = { label: string; note?: string; value: number; text: string; color: string };
/** The biggest of anything, as bars that grow in order. */
export function ranks(c: Ctx, b: Spot, t: number, rows: Rank[]) {
  const { g, u, font } = c, most = Math.max(...rows.map((r) => r.value), 1e-9), h = b.h / Math.max(1, rows.length);
  g.save();
  g.textBaseline = "alphabetic";
  rows.forEach((r, i) => {
    const k = ease((t - i * 0.12) / 0.8), y = b.y + i * h, bar = Math.min(9 * u, h * 0.2), glow = vivid(r.color, 0.5), size = Math.min(24, (h / u) * 0.56);
    g.globalAlpha = k;
    g.textAlign = "right";
    g.font = `800 ${size * 1.08 * u}px ${font.display}`;
    g.fillStyle = "#fff";
    g.fillText(r.text, b.x + b.w, y + h * 0.58);
    const room = b.w - g.measureText(r.text).width - 16 * u;
    g.textAlign = "left";
    g.font = `700 ${size * u}px ${font.display}`;
    g.fillStyle = TEXT;
    g.fillText(r.label, b.x, y + h * 0.58, room);
    if (r.note) {
      const w = g.measureText(r.label).width + 10 * u;
      g.font = `500 ${size * 0.68 * u}px ${font.body}`;
      g.fillStyle = alpha(TEXT, 0.65);
      if (w + g.measureText(r.note).width < room) g.fillText(r.note, b.x + w, y + h * 0.58);
    }
    g.fillStyle = "rgba(255,255,255,0.09)";
    g.beginPath();
    g.roundRect(b.x, y + h * 0.7, b.w, bar, bar / 2);
    g.fill();
    const fill = g.createLinearGradient(b.x, 0, b.x + b.w * (r.value / most), 0);
    fill.addColorStop(0, alpha(glow, 0.55));
    fill.addColorStop(1, glow);
    g.fillStyle = fill;
    g.shadowColor = glow;
    g.shadowBlur = 10 * u;
    g.beginPath();
    g.roundRect(b.x, y + h * 0.7, Math.max(bar, b.w * (r.value / most) * k), bar, bar / 2);
    g.fill();
    g.shadowBlur = 0;
  });
  g.restore();
}

/** One giant number that counts up, with its words under it. */
export function counter(c: Ctx, x: number, y: number, w: number, t: number, value: number, words: string, color: string, size = 92) {
  const { g, u, font } = c, full = Math.round(value).toLocaleString("en-US"), glow = vivid(color, 0.5);
  g.save();
  g.globalAlpha *= ease(t / 0.5);
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  let s = size;
  for (; s > 30; s -= 2) {
    g.font = `800 ${s * u}px ${font.display}`;
    if (g.measureText(full).width <= w) break;
  }
  g.fillStyle = "#fff";
  g.shadowColor = alpha(glow, 0.85);
  g.shadowBlur = 26 * u;
  g.fillText(Math.round(value * ease(t / 1.6)).toLocaleString("en-US"), x, y);
  g.shadowBlur = 0;
  g.font = `700 ${19 * u}px ${font.mono}`;
  g.fillStyle = glow;
  g.fillText(words.toUpperCase(), x, y + 30 * u, w);
  g.restore();
}

/** A row of color keys for a panel's foot. */
export function keys(c: Ctx, x: number, y: number, w: number, t: number, list: { label: string; color: string }[]) {
  const { g, u, font } = c, each = w / list.length;
  g.save();
  g.textAlign = "left";
  g.textBaseline = "middle";
  list.forEach((k, i) => {
    g.globalAlpha = ease((t - i * 0.08) / 0.5);
    g.fillStyle = k.color;
    g.shadowColor = vivid(k.color, 0.5);
    g.shadowBlur = 10 * u;
    g.beginPath();
    g.roundRect(x + i * each, y - 7 * u, 14 * u, 14 * u, 4 * u);
    g.fill();
    g.shadowBlur = 0;
    g.font = `500 ${16 * u}px ${font.body}`;
    g.fillStyle = alpha(TEXT, 0.85);
    g.fillText(k.label, x + i * each + 21 * u, y + u, each - 28 * u);
  });
  g.restore();
}

export type Row = { color: string; head: string; text: string; time: string };
/** The newest reports, one line each, sliding in. */
export function feed(c: Ctx, b: Spot, t: number, rows: Row[], empty: string) {
  const { g, u, font } = c;
  g.save();
  g.textBaseline = "alphabetic";
  if (!rows.length) {
    g.font = `500 ${21 * u}px ${font.body}`;
    g.fillStyle = alpha(TEXT, 0.8);
    g.fillText(empty, b.x, b.y + 32 * u, b.w);
  }
  const h = Math.min(54 * u, b.h / Math.max(1, rows.length));
  rows.forEach((r, i) => {
    const k = ease((t - 1.2 - i * 0.16) / 0.5), y = b.y + i * h, x = b.x - (1 - k) * 30 * u;
    g.save();
    g.globalAlpha *= k;
    g.fillStyle = r.color;
    g.shadowColor = r.color;
    g.shadowBlur = 14 * u;
    g.beginPath();
    g.arc(x + 9 * u, y + h * 0.46, 7 * u, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
    g.textAlign = "right";
    g.font = `500 ${15 * u}px ${font.mono}`;
    g.fillStyle = alpha(TEXT, 0.7);
    g.fillText(r.time, b.x + b.w, y + h * 0.42);
    const room = b.w - 34 * u;
    g.textAlign = "left";
    g.font = `800 ${23 * u}px ${font.display}`;
    g.fillStyle = "#fff";
    g.fillText(r.head.toUpperCase(), x + 30 * u, y + h * 0.42, room - 90 * u);
    g.font = `500 ${17 * u}px ${font.body}`;
    g.fillStyle = alpha(TEXT, 0.75);
    g.fillText(r.text, x + 30 * u, y + h * 0.82, room);
    g.restore();
  });
  g.restore();
}
export const frame = panel;

export type Dot = { u: number; v: number; color: string; size: number; /** 0..1: when it lands. */ at: number };
/** Reports landing in the order they happened: a flash, a ring, then a steady glowing point. */
export function dots(c: Ctx, t: number, list: Dot[], at: (u: number, v: number) => [number, number], from: number, span: number) {
  const { g, u } = c;
  g.save();
  for (const d of list) {
    const age = t - from - d.at * span;
    if (age <= 0) continue;
    const [x, y] = at(d.u, d.v), pop = ease(age / 0.35), r = d.size * u * pop;
    if (age < 0.9) {
      g.globalAlpha = 1 - age / 0.9;
      g.strokeStyle = d.color;
      g.lineWidth = 2 * u;
      g.beginPath();
      g.arc(x, y, r + age * 26 * u, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 0.3 * pop;
    g.fillStyle = d.color;
    g.beginPath();
    g.arc(x, y, r * 2.3, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = pop;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 1.4 * u;
    g.strokeStyle = "rgba(4,6,12,0.9)";
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.beginPath();
    g.arc(x - r * 0.25, y - r * 0.3, r * 0.3, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
