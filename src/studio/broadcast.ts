/**
 * The Weather Center's on-screen look (title block, time chip, color bands, call-outs, the logo
 * strip), rebuilt for canvas and given more depth, light and motion. Every size is in design
 * units: 1080 of them across the picture.
 */
export const GOLD = "#f5c86b";
export const INK = "#060a14";
export const TEXT = "#f4efe2";

export type Fonts = { display: string; mono: string; body: string };
export type Ctx = { g: CanvasRenderingContext2D; u: number; font: Fonts };

export async function broadcastFonts(): Promise<Fonts> {
  const css = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const font = { display: pick("--ff-barlowc", "sans-serif"), mono: pick("--ff-jetbrains", "monospace"), body: pick("--ff-dmsans", "sans-serif") };
  await Promise.all([`800 40px ${font.display}`, `700 40px ${font.display}`, `700 20px ${font.mono}`, `500 20px ${font.mono}`, `500 20px ${font.body}`, `700 20px ${font.body}`].map((f) => document.fonts.load(f).catch(() => [])));
  return font;
}

export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export const ease = (v: number) => 1 - Math.pow(1 - clamp(v), 3);
export const smooth = (v: number) => clamp(v) * clamp(v) * (3 - 2 * clamp(v));
export const alpha = (hex: string, a: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;

export function panel(c: Ctx, x: number, y: number, w: number, h: number, edge = GOLD) {
  const { g, u } = c;
  g.save();
  g.shadowColor = "rgba(0,0,0,0.6)";
  g.shadowBlur = 30 * u;
  g.shadowOffsetY = 10 * u;
  const fill = g.createLinearGradient(0, y, 0, y + h);
  fill.addColorStop(0, "rgba(18,24,42,0.90)");
  fill.addColorStop(1, "rgba(5,8,17,0.92)");
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, 22 * u);
  g.fill();
  g.shadowColor = "transparent";
  const rim = g.createLinearGradient(x, y, x + w, y + h);
  rim.addColorStop(0, alpha(edge, 0.95));
  rim.addColorStop(0.45, alpha(edge, 0.25));
  rim.addColorStop(1, alpha(edge, 0.7));
  g.strokeStyle = rim;
  g.lineWidth = 1.8 * u;
  g.stroke();
  g.restore();
}

/** Kicker with the live dot, a big condensed headline with its last words in gold, one line under. */
export function titleBlock(c: Ctx, y: number, t: number, o: { kick: string; title: string; sub: string; width: number }) {
  const { g, u, font } = c;
  const x = 40 * u, inner = x + 34 * u, room = o.width - inner - 40 * u;
  const words = o.title.toUpperCase().split(/\s+/);
  const goldFrom = Math.max(1, words.length - 2);
  let size = 96;
  const measure = () => {
    g.font = `800 ${size * u}px ${font.display}`;
    return g.measureText(words.join(" ")).width;
  };
  if (measure() > room) size = Math.max(54, (size * room) / measure());
  const headW = Math.min(room, measure());
  g.save();
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  const w = Math.min(o.width - x, Math.max(headW, 560 * u) + 130 * u), h = 208 * u, a = ease(t / 0.5);
  g.globalAlpha = a;
  const back = g.createLinearGradient(x, 0, x + w, 0);
  back.addColorStop(0, "rgba(6,10,20,0.90)");
  back.addColorStop(0.72, "rgba(6,10,20,0.62)");
  back.addColorStop(1, "rgba(6,10,20,0)");
  g.fillStyle = back;
  g.fillRect(x, y, w, h);
  g.fillStyle = GOLD;
  g.shadowColor = GOLD;
  g.shadowBlur = 16 * u;
  g.fillRect(x, y, 6 * u, h * ease(t / 0.7));
  g.shadowBlur = 0;
  const line = g.createLinearGradient(x, 0, x + w * 0.82, 0);
  line.addColorStop(0, GOLD);
  line.addColorStop(1, alpha(GOLD, 0));
  g.fillStyle = line;
  g.fillRect(x, y + h - 2.5 * u, w * 0.82 * ease((t - 0.15) / 0.9), 2.5 * u);

  // Live dot, then the spaced capitals.
  const beat = 0.5 + 0.5 * Math.cos(t * 3.9);
  g.fillStyle = "#ff3b30";
  g.shadowColor = "#ff3b30";
  g.shadowBlur = (6 + 14 * beat) * u;
  g.beginPath();
  g.arc(inner + 6 * u, y + 34 * u, 6.5 * u, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.font = `700 ${19 * u}px ${font.mono}`;
  g.letterSpacing = `${6 * u}px`;
  g.fillStyle = GOLD;
  g.fillText(o.kick.toUpperCase(), inner + 28 * u, y + 41 * u);
  g.letterSpacing = "0px";

  g.font = `800 ${size * u}px ${font.display}`;
  let at = inner;
  words.forEach((word, i) => {
    const k = ease((t - 0.12 - i * 0.08) / 0.55);
    g.globalAlpha = k;
    const base = y + 138 * u + (1 - k) * 34 * u;
    if (i >= goldFrom) {
      const gold = g.createLinearGradient(0, base - size * 0.75 * u, 0, base);
      gold.addColorStop(0, "#fff0c2");
      gold.addColorStop(0.55, GOLD);
      gold.addColorStop(1, "#d9a13c");
      g.fillStyle = gold;
      g.shadowColor = alpha(GOLD, 0.55);
      g.shadowBlur = 34 * u;
    } else {
      g.fillStyle = TEXT;
      g.shadowColor = "rgba(0,0,0,0.8)";
      g.shadowBlur = 14 * u;
    }
    g.fillText(word, at, base);
    at += g.measureText(`${word} `).width;
  });
  g.shadowBlur = 0;
  g.globalAlpha = ease((t - 0.35) / 0.6);
  g.font = `500 ${27 * u}px ${font.body}`;
  g.fillStyle = alpha(TEXT, 0.82);
  g.fillText(o.sub, inner, y + 184 * u, room);
  g.restore();
}

/** Day in gold and time in white, the date under it, and a progress rail with the days marked. */
export function timeChip(c: Ctx, x: number, y: number, w: number, o: { time: number; p: number; tag: string; ticks: { p: number; label: string }[] }) {
  const { g, u, font } = c;
  const d = new Date(o.time);
  const part = (opt: Intl.DateTimeFormatOptions) => d.toLocaleString("en-US", opt);
  const day = part({ weekday: "short" }).toUpperCase(), time = part({ hour: "numeric" });
  const zone = d.toLocaleTimeString("en-US", { timeZoneName: "short" }).split(" ").pop()!;
  panel(c, x, y, w, 154 * u);
  g.save();
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.font = `800 ${60 * u}px ${font.display}`;
  g.fillStyle = GOLD;
  g.fillText(day, x + 24 * u, y + 66 * u);
  const dw = g.measureText(day).width;
  g.fillStyle = TEXT;
  g.fillText(time, x + 24 * u + dw + 14 * u, y + 66 * u);
  g.font = `700 ${15 * u}px ${font.mono}`;
  g.letterSpacing = `${2.4 * u}px`;
  g.fillStyle = alpha(TEXT, 0.62);
  g.fillText(`${part({ month: "short", day: "numeric" }).toUpperCase()} · ${zone}`, x + 26 * u, y + 93 * u);
  g.textAlign = "right";
  g.fillStyle = GOLD;
  g.fillText(o.tag, x + w - 24 * u, y + 40 * u);
  g.letterSpacing = "0px";
  const bx = x + 26 * u, bw = w - 52 * u, by = y + 116 * u;
  g.fillStyle = alpha(TEXT, 0.18);
  g.beginPath();
  g.roundRect(bx, by - 3 * u, bw, 6 * u, 3 * u);
  g.fill();
  const px = bx + bw * clamp(o.p);
  const run = g.createLinearGradient(bx, 0, px + 1, 0);
  run.addColorStop(0, alpha(GOLD, 0.35));
  run.addColorStop(1, GOLD);
  g.fillStyle = run;
  g.beginPath();
  g.roundRect(bx, by - 3 * u, Math.max(6 * u, px - bx), 6 * u, 3 * u);
  g.fill();
  g.font = `700 ${12 * u}px ${font.mono}`;
  g.textAlign = "center";
  for (const t of o.ticks) {
    const tx = bx + bw * t.p;
    g.fillStyle = alpha(TEXT, 0.5);
    g.fillRect(tx - u, by - 8 * u, 2 * u, 16 * u);
    g.fillText(t.label, tx, by + 26 * u);
  }
  g.fillStyle = "#fff";
  g.shadowColor = GOLD;
  g.shadowBlur = 18 * u;
  g.beginPath();
  g.arc(px, by, 9 * u, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Rounded color segments with their numbers, and the source line under them. */
export function bandLegend(c: Ctx, x: number, y: number, w: number, bands: { from: number; color: string }[], caption: string) {
  const { g, u, font } = c;
  const sw = w / bands.length;
  g.save();
  g.textBaseline = "alphabetic";
  bands.forEach((b, i) => {
    g.fillStyle = b.color;
    g.shadowColor = alpha(b.color, 0.7);
    g.shadowBlur = 10 * u;
    g.beginPath();
    g.roundRect(x + i * sw + 2.5 * u, y, sw - 5 * u, 14 * u, 7 * u);
    g.fill();
    g.shadowBlur = 0;
    g.fillStyle = alpha("#ffffff", 0.9);
    g.textAlign = "center";
    g.font = `700 ${19 * u}px ${font.mono}`;
    g.fillText(i === bands.length - 1 ? `${b.from}+` : `${b.from}`, x + i * sw + sw / 2, y + 42 * u);
  });
  g.textAlign = "left";
  g.font = `500 ${15 * u}px ${font.mono}`;
  g.fillStyle = alpha("#ffffff", 0.6);
  g.fillText(caption, x + 2 * u, y + 70 * u);
  g.restore();
}

/** Text with a dark halo, readable on any map. */
export function halo(c: Ctx, text: string, x: number, y: number, o: { font: string; color: string; glow?: string; width?: number; align?: CanvasTextAlign }) {
  const { g, u } = c;
  g.save();
  g.font = o.font;
  g.textAlign = o.align ?? "center";
  g.textBaseline = "alphabetic";
  g.lineJoin = "round";
  g.lineWidth = (o.width ?? 7) * u;
  g.strokeStyle = "rgba(2,4,10,0.88)";
  g.strokeText(text, x, y);
  if (o.glow) {
    g.shadowColor = o.glow;
    g.shadowBlur = 18 * u;
  }
  g.fillStyle = o.color;
  g.fillText(text, x, y);
  g.restore();
}

/** The warm breathing ring the Weather Center puts on the strongest spots. */
export function pulse(c: Ctx, x: number, y: number, t: number, i: number, strength: number) {
  const { g, u } = c;
  if (strength <= 0) return;
  const size = 26 * u;
  g.save();
  g.globalCompositeOperation = "lighter";
  const core = g.createRadialGradient(x, y, 0, x, y, size * 2.2);
  core.addColorStop(0, `rgba(255,205,120,${0.4 * strength})`);
  core.addColorStop(0.35, `rgba(255,190,90,${0.14 * strength})`);
  core.addColorStop(1, "rgba(255,190,90,0)");
  g.fillStyle = core;
  g.fillRect(x - size * 2.2, y - size * 2.2, size * 4.4, size * 4.4);
  for (const off of [0, 0.5]) {
    const k = (t * 0.6 + i * 0.27 + off) % 1;
    g.strokeStyle = `rgba(255,214,140,${0.8 * (1 - k) * strength})`;
    g.lineWidth = 2.4 * u;
    g.beginPath();
    g.ellipse(x, y, size * (0.5 + k * 2), size * (0.5 + k * 2) * 0.62, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}
