/**
 * The 3D wind film in the Weather Center's style: the map rises and tilts, the forecast plays
 * with a ring on the strongest gust, then the peaks stand with city values. No end card.
 */
import { drawBrand } from "../brand";
import { GOLD, INK, TEXT, alpha, bandLegend, clamp, ease, halo, panel, pulse, smooth, timeChip, titleBlock, type Ctx, type Fonts } from "../broadcast";
import { toBox, type Box } from "../geo";
import type { City } from "../places";
import { sample, type Field } from "./data";
import { frameLayout } from "./layout";
import type { Palette } from "./ramp";
import type { WindScene } from "./scene";

export type FilmInput = {
  width: number;
  height: number;
  seconds: number;
  title: string;
  field: Field;
  scene: WindScene;
  palette: Palette;
  box: Box;
  /** Which data cells belong to the chosen area (1) or are just surroundings (0). */
  mask: Uint8Array;
  cities: City[];
  logo: HTMLImageElement;
  fonts: Fonts;
  mapCredit: string;
};

const INTRO = 2.4;
type Spot = { u: number; v: number; mph: number };
type Place = { name: string; u: number; v: number };

/** The strongest cells of a grid inside the area, spread apart. */
function strongest(field: Field, grid: Uint8Array, mask: Uint8Array, count: number) {
  const spots: Spot[] = [], rows = field.rows, cols = field.cols;
  const order: number[] = [];
  for (let i = 0; i < mask.length; i += 3) if (mask[i] && grid[i * 4 + 3]) order.push(i);
  order.sort((a, b) => grid[b * 4] - grid[a * 4]);
  for (const i of order) {
    const u = ((i % cols) + 0.5) / cols, v = (Math.floor(i / cols) + 0.5) / rows;
    if (spots.some((s) => Math.hypot(s.u - u, s.v - v) < 0.09)) continue;
    spots.push({ u, v, mph: grid[i * 4] / 2 });
    if (spots.length === count) break;
  }
  return spots;
}

export function createFilm(o: FilmInput) {
  const { width: W, height: H, field, scene, fonts } = o;
  const k = W / 1080, L = frameLayout(H / W);
  scene.resize(W, H);

  const seconds = o.seconds, finale = Math.min(6, seconds * 0.3), playEnd = seconds - finale;
  const last = field.frames.length - 1;
  const hot = field.frames.map((f) => strongest(field, f, o.mask, 1)[0] ?? { u: 0.5, v: 0.5, mph: 0 });
  const peaks = strongest(field, field.peak, o.mask, 4);
  const best = peaks[0] ?? hot[0];
  const day = (t: number) => new Date(t).toLocaleDateString("en-US", { weekday: "long" });

  const places: Place[] = o.cities
    .map((c) => {
      const [u, v] = toBox(o.box, c[2], c[3]);
      return { name: c[0], u, v };
    })
    .filter(({ u, v }) => u > 0 && u < 1 && v > 0 && v < 1 && o.mask[Math.floor(v * field.rows) * field.cols + Math.floor(u * field.cols)])
    .slice(0, 260);
  /** The best-known town close to a spot, else just the closest one. */
  const near = (s: Spot) => {
    const d = (p: Place) => Math.hypot(p.u - s.u, (p.v - s.v) * ((o.box.y1 - o.box.y0) / (o.box.x1 - o.box.x0)));
    const close = places.find((p) => d(p) < 0.035) ?? [...places].sort((a, b) => d(a) - d(b))[0];
    return close ? `near ${close.name}` : "";
  };
  const hotNames = hot.map(near), bestName = near(best);
  const span = Math.round((field.times[last] - field.times[0]) / 3_600_000);
  const ticks: { p: number; label: string }[] = [];
  for (let i = 1; i <= last; i++) {
    const a = new Date(field.times[i - 1]), b = new Date(field.times[i]);
    if (a.getDate() !== b.getDate()) ticks.push({ p: (i - 0.5) / last, label: b.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase() });
  }

  let shown = -1, veil: HTMLCanvasElement | null = null;

  const state = (t: number) => {
    const play = clamp((t - INTRO) / (playEnd - INTRO));
    const peak = smooth((t - playEnd) / 1.2);
    const open = smooth(t / INTRO);
    return {
      frame: play * last,
      peak,
      rise: ease(t / INTRO),
      pitch: 0.1 + 0.74 * open - 0.14 * peak,
      bearing: (-0.17 + 0.32 * smooth(t / seconds)) * open * (1 - 0.6 * peak),
      zoom: 1 + 0.07 * Math.sin(Math.PI * play) + 0.02 * peak,
    };
  };

  function step(t: number) {
    const s = state(t);
    if (shown < 0 || t < shown || t - shown > 0.25) scene.reset(s.frame);
    else if (t > shown) scene.advance(t - shown, s.frame);
    shown = t;
    return s;
  }

  /** The dark stage behind the map and the shading under the text, drawn once. */
  function backdrop(g: CanvasRenderingContext2D) {
    const bg = g.createLinearGradient(0, 0, 0, H);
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
  function shade() {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    const top = g.createLinearGradient(0, 0, 0, (L.stage.y + 50) * k);
    top.addColorStop(0, "rgba(3,5,12,0.9)");
    top.addColorStop(0.55, "rgba(3,5,12,0.5)");
    top.addColorStop(1, "rgba(3,5,12,0)");
    g.fillStyle = top;
    g.fillRect(0, 0, W, (L.stage.y + 50) * k);
    const from = (L.panel - 90) * k;
    const low = g.createLinearGradient(0, from, 0, H);
    low.addColorStop(0, "rgba(3,5,12,0)");
    low.addColorStop(0.3, "rgba(3,5,12,0.82)");
    low.addColorStop(1, "rgba(2,3,8,0.97)");
    g.fillStyle = low;
    g.fillRect(0, from, W, H - from);
    const v = g.createRadialGradient(W / 2, H / 2, W * 0.45, W / 2, H / 2, H * 0.72);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.55)");
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    return c;
  }

  function overMap(c: Ctx, t: number, s: ReturnType<typeof state>) {
    const g = c.g;
    const taken: [number, number, number, number][] = [];
    const lo = (L.title + 224) * k, hi = (L.panel - 14) * k;
    const free = (x: number, y: number, w: number, h: number) =>
      x > 8 * k && y > lo && x + w < W - 8 * k && y + h < hi && !taken.some(([a, b, cw, ch]) => x < a + cw && x + w > a && y < b + ch && y + h > b);
    const settle = smooth((t - INTRO * 0.8) / 0.8);
    if (settle <= 0) return;
    const i0 = Math.floor(s.frame), i1 = Math.min(last, i0 + 1), mix = s.frame - i0;

    // Rings: where it is strongest now, then on the day's four peaks.
    if (s.peak < 0.5) {
      const a = hot[i0], b = hot[i1];
      const jump = Math.hypot(a.u - b.u, a.v - b.v) > 0.08;
      const at = jump ? (mix < 0.5 ? a : b) : { u: a.u + (b.u - a.u) * mix, v: a.v + (b.v - a.v) * mix };
      pulse(c, ...scene.project(at.u, at.v), t, 0, settle * (1 - s.peak * 2));
    } else peaks.forEach((p, i) => pulse(c, ...scene.project(p.u, p.v), t, i, ease((t - playEnd - 0.7 - i * 0.2) / 0.5)));

    const tall = L.H > 1500;
    const limit = s.peak > 0.5 ? (tall ? 13 : 10) : tall ? 8 : 6;
    let used = 0;
    for (const p of places) {
      if (used >= limit) break;
      const out: [number, number, number] = [0, 0, 0];
      const a = sample(field, field.frames[i0], p.u, p.v, out)[0], b = sample(field, field.frames[i1], p.u, p.v, out)[0];
      const value = Math.round((a + (b - a) * mix) * (1 - s.peak) + sample(field, field.peak, p.u, p.v, out)[0] * s.peak);
      const [x, y] = scene.project(p.u, p.v);
      const name = p.name.toUpperCase();
      g.font = `700 ${17 * k}px ${fonts.mono}`;
      const w = Math.max(g.measureText(name).width, 70 * k) + 22 * k;
      // Keep towns well apart, so the map stays the picture.
      if (!free(x - w / 2 - 20 * k, y - 100 * k, w + 40 * k, 118 * k)) continue;
      taken.push([x - w / 2, y - 92 * k, w, 100 * k]);
      const pop = s.peak > 0.5 ? ease((t - playEnd - 0.9 - used * 0.13) / 0.45) : settle;
      used++;
      if (pop <= 0) continue;
      const color = o.palette.at(value), lift = (1 - pop) * 18 * k;
      g.save();
      g.globalAlpha = pop;
      g.strokeStyle = "rgba(255,255,255,0.75)";
      g.lineWidth = 1.6 * k;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y - 22 * k + lift);
      g.stroke();
      g.fillStyle = "#fff";
      g.shadowColor = color;
      g.shadowBlur = 14 * k;
      g.beginPath();
      g.arc(x, y, 5.5 * k, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      halo(c, String(value), x, y - 28 * k + lift, { font: `800 ${52 * k}px ${fonts.display}`, color: "#fff", glow: color, width: 8 });
      g.fillStyle = color;
      g.fillRect(x - 17 * k, y - 27 * k + lift, 34 * k, 4 * k);
      halo(c, name, x, y - 74 * k + lift, { font: `700 ${17 * k}px ${fonts.mono}`, color: TEXT, width: 6 });
      g.restore();
    }

    // The model's own lows and highs.
    // Only the two deepest lows and two strongest highs, and never over a town's value.
    const all = s.peak > 0.4 ? [] : [...field.centres[Math.round(s.frame)]];
    const main = [
      ...all.filter((x) => x[3] === "L").sort((a, b) => a[2] - b[2]).slice(0, 2),
      ...all.filter((x) => x[3] !== "L").sort((a, b) => b[2] - a[2]).slice(0, 2),
    ];
    for (const [lon, lat, mb, kind] of main) {
      const [u, v] = toBox(o.box, lon, lat);
      if (u < 0.08 || u > 0.92 || v < 0.08 || v > 0.92) continue;
      const [x, y] = scene.project(u, v, 0.03);
      if (!free(x - 36 * k, y - 46 * k, 72 * k, 74 * k)) continue;
      taken.push([x - 36 * k, y - 46 * k, 72 * k, 74 * k]);
      const color = kind === "L" ? "#ff4a64" : "#4f8bff";
      g.save();
      g.globalAlpha = settle;
      halo(c, kind, x, y + 6 * k, { font: `800 ${54 * k}px ${fonts.display}`, color, glow: color, width: 9 });
      halo(c, `${mb} MB`, x, y + 27 * k, { font: `700 ${16 * k}px ${fonts.mono}`, color: TEXT, width: 5 });
      g.restore();
    }
  }

  function panels(c: Ctx, t: number, s: ReturnType<typeof state>) {
    const g = c.g, u = k;
    const i0 = Math.floor(s.frame), i1 = Math.min(last, i0 + 1), mix = s.frame - i0;
    const a = ease((t - 0.5) / 0.8);
    if (a <= 0) return;
    g.save();
    g.globalAlpha = a;
    g.translate(0, (1 - a) * 40 * u);
    const y = L.panel * u;
    const time = field.times[i0] + (field.times[i1] - field.times[i0]) * mix;
    timeChip(c, 40 * u, y, 590 * u, { time: Math.round(time / 3_600_000) * 3_600_000, p: s.frame / last, tag: s.peak > 0.5 ? `${span} HOURS` : "FORECAST", ticks });

    const final = s.peak > 0.5;
    const value = Math.round((hot[i0].mph + (hot[i1].mph - hot[i0].mph) * mix) * (1 - s.peak) + best.mph * s.peak);
    const color = o.palette.at(value), x = 646 * u, w = 394 * u;
    panel(c, x, y, w, 154 * u, color);
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `700 ${15 * u}px ${fonts.mono}`;
    g.letterSpacing = `${3 * u}px`;
    g.fillStyle = GOLD;
    g.fillText(final ? "STRONGEST GUST" : "STRONGEST NOW", x + 24 * u, y + 32 * u);
    g.letterSpacing = "0px";
    g.font = `800 ${90 * u}px ${fonts.display}`;
    g.fillStyle = color;
    g.shadowColor = alpha(color, 0.8);
    g.shadowBlur = 30 * u;
    g.fillText(String(value), x + 22 * u, y + 112 * u);
    const n = g.measureText(String(value)).width;
    g.shadowBlur = 0;
    g.font = `800 ${32 * u}px ${fonts.display}`;
    g.fillStyle = TEXT;
    g.fillText("MPH", x + 32 * u + n, y + 112 * u);
    g.font = `500 ${22 * u}px ${fonts.body}`;
    g.fillStyle = alpha(TEXT, 0.8);
    g.fillText(final ? bestName : hotNames[Math.round(s.frame)], x + 24 * u, y + 139 * u, w - 44 * u);
    g.restore();
  }

  return {
    seconds,
    /** Plays up to `t` without drawing, so a later piece of the film matches a single pass. */
    seek(t: number) {
      step(t);
    },
    /** The frame at `t` seconds. Called in order it plays; jumping restarts the streamlines. */
    draw(g: CanvasRenderingContext2D, t: number) {
      const s = step(t);
      scene.render(s);
      const c: Ctx = { g, u: k, font: fonts };
      backdrop(g);
      g.drawImage(scene.canvas, 0, 0);
      g.drawImage((veil ??= shade()), 0, 0);
      overMap(c, t, s);
      titleBlock(c, L.title * k, t, {
        kick: `3D wind forecast`,
        title: o.title,
        sub: `Gusts up to ${Math.round(best.mph)} mph ${bestName} through ${day(field.times[last])}`,
        width: W,
      });
      panels(c, t, s);
      g.save();
      g.globalAlpha = ease((t - 0.7) / 0.8);
      const run = field.run.toLocaleString("en-US", { weekday: "short", hour: "numeric" }).replace(",", "").toUpperCase();
      bandLegend(c, 42 * k, L.legend * k, 996 * k, o.palette.bands, `WIND GUSTS (MPH) · NOAA ${field.model} · ${run} RUN`);
      g.font = `500 ${11 * k}px ${fonts.body}`;
      g.fillStyle = "rgba(255,255,255,0.5)";
      g.textAlign = "left";
      g.fillText(o.mapCredit, 16 * k, H - 10 * k);
      g.restore();
      drawBrand(g, W, H, o.logo, fonts.body);
    },
  };
}
export type Film = ReturnType<typeof createFilm>;
