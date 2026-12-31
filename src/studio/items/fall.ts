/** Fall color across the map: the season's first-color reports played back, the land under them turning as they age. */
import { GOLD, TEXT, alpha, clamp, ease, type Ctx } from "../broadcast";
import { DAY, date, drift, leaf, loadFall, median, weeksOf, type Site } from "../fall";
import { toBox } from "../geo";
import { heading, frame as box } from "../maps/board";
import { onStage } from "../maps/build";
import { mapFilm, townsOver } from "../maps/film";
import { stepsOf } from "../maps/palettes";
import { DrapeScene, type Frame } from "../maps/scene";
import { onMask } from "../severe";
import { loadStage, mapLayout, tracePath, type Stage } from "../stage";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

const STEPS = 13;
/** The land's color at one moment: a soft patch around each report, never filled in where nobody reported. */
function ground(stage: Stage, sites: Site[], at: number, colors: string[]): Frame {
  const w = 1000, h = Math.round(w * stage.depth), c = document.createElement("canvas"), hc = 320, hr = Math.round(hc * stage.depth);
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!, up = new OffscreenCanvas(hc, hr).getContext("2d", { willReadFrequently: true })!;
  up.fillStyle = "#000";
  up.fillRect(0, 0, hc, hr);
  up.globalCompositeOperation = "lighter";
  g.beginPath();
  for (const s of stage.states) for (const ring of s.rings) tracePath(g, stage.box, ring, w, h);
  g.clip();
  const span = stage.focus[2] - stage.focus[0], r = w * Math.min(0.05, span * 0.034);
  for (const s of sites) {
    if (s[2] > at) break;
    const [u, v] = toBox(stage.box, s[0], s[1]), x = u * w, y = v * h, age = (at - s[2]) / DAY, col = leaf(colors, age), k = Math.min(1, age / 6);
    const glow = g.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, alpha(col, 0.62 * k));
    glow.addColorStop(0.55, alpha(col, 0.32 * k));
    glow.addColorStop(1, alpha(col, 0));
    g.fillStyle = glow;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    const rr = (r * hc) / w, hill = up.createRadialGradient(u * hc, v * hr, 0, u * hc, v * hr, rr);
    hill.addColorStop(0, `rgba(255,255,255,${0.09 * k})`);
    hill.addColorStop(1, "rgba(255,255,255,0)");
    up.fillStyle = hill;
    up.fillRect(u * hc - rr, v * hr - rr, rr * 2, rr * 2);
  }
  const px = up.getImageData(0, 0, hc, hr).data;
  return { color: c, height: Uint8Array.from({ length: hc * hr }, (_, i) => px[i * 4]) };
}

export const fallMap: Studio = {
  area: LOWER_48,
  seconds: { choices: [15, 20, 30], value: 20 },
  options: [
    { key: "leaves", label: "Falling leaves", kind: "toggle", value: true },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const loading = loadFall();
    loading.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 300), detail: ask.detail }, progress);
    progress("Coloring the leaves", 0.9);
    const report = await loading, colors = stepsOf("fall", ask.colors).map((s) => s.color);
    const sites = report.sites.filter((s) => onMask(stage, s[0], s[1], 60)).sort((a, b) => a[2] - b[2]);
    if (!sites.length) throw new Error("No fall color was reported in this area this season. Pick a bigger area.");
    const start = Date.parse(`${report.start}T00:00:00Z`), end = Date.parse(`${report.end}T00:00:00Z`), weeks = weeksOf(sites, start, end), most = Math.max(...weeks);
    const peak = start + weeks.indexOf(most) * 7 * DAY, times = sites.map((s) => s[2]);
    const frames = Array.from({ length: STEPS }, (_, i) => ground(stage, sites, start + ((end - start) * i) / (STEPS - 1), colors)), hc = 320, hr = frames[0].height.length / hc;
    const spots = sites.map((s) => toBox(stage.box, s[0], s[1]));
    const age = (Date.now() - end) / DAY;
    return {
      title: `Fall Color ${report.season}`,
      sub: `The first turning leaves, ${date(start, true)} to ${date(end, true)}`,
      notes: [report.current && age > 9 ? `The newest reports in this file are from ${date(end)}.` : "", "Each dot is one volunteer's report, so places with few watchers look quieter than they were.", stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film(o) {
        const from = 2.2, to = o.seconds - 3, part = (t: number) => clamp((t - from) / (to - from)), now = (t: number) => start + (end - start) * part(t);
        const scene = new DrapeScene({ ...onStage(stage, ask.values), lift: 0.25, frames, heightCols: hc, heightRows: hr, edges: [] });
        // One glowing dot per color step, drawn once and stamped.
        const dots = Array.from({ length: 15 }, (_, i) => {
          const c = document.createElement("canvas"), col = leaf(colors, i * 3);
          c.width = c.height = 64;
          const g = c.getContext("2d")!, halo = g.createRadialGradient(32, 32, 4, 32, 32, 32);
          halo.addColorStop(0, alpha(col, 0.75));
          halo.addColorStop(1, alpha(col, 0));
          g.fillStyle = halo;
          g.fillRect(0, 0, 64, 64);
          g.fillStyle = col;
          g.beginPath();
          g.arc(32, 32, 9, 0, 7);
          g.fill();
          g.fillStyle = "rgba(255,255,255,0.75)";
          g.beginPath();
          g.arc(29, 29, 3, 0, 7);
          g.fill();
          return c;
        });
        const film = mapFilm({
          ...o, stage, scene, top: 0, labels: 7,
          kick: "Fall color playback", source: `USA National Phenology Network · Through ${date(end)}`,
          places: townsOver(stage, () => 0, () => "#ffffff"),
          frame: (t) => part(t) * (STEPS - 1),
          over(c, t, at) {
            const { g, u } = c, time = now(t);
            for (let i = 0; i < sites.length && times[i] <= time; i++) {
              const days = (time - times[i]) / DAY, fresh = clamp(1 - days / 9), [x, y] = at(spots[i][0], spots[i][1]), s = (17 + 30 * fresh * fresh) * u;
              g.drawImage(dots[Math.min(14, Math.floor(days / 3))], x - s, y - s, s * 2, s * 2);
              if (fresh > 0.45) {
                g.globalAlpha = (fresh - 0.45) * 1.3;
                g.strokeStyle = "#fff";
                g.lineWidth = 1.5 * u;
                g.beginPath();
                g.arc(x, y, (8 + (1 - fresh) * 40) * u, 0, 7);
                g.stroke();
                g.globalAlpha = 1;
              }
            }
          },
          panel: (c, b, t) => season(c, b, t, { time: now(t), start, end, times, sites, weeks, most, peak, colors }),
        });
        return ask.values.leaves ? { ...film, draw(g, t) { film.draw(g, t); const k = o.width / 1080, top = (stage.layout.stage.y - 10) * k; g.save(); g.beginPath(); g.rect(0, top, o.width, stage.layout.panel * k - top); g.clip(); drift(g, o.width, stage.layout.panel * k, t, colors); g.restore(); } } : film;
      },
    };
  },
};

function season(c: Ctx, b: { x: number; y: number; w: number; h: number }, t: number, o: { time: number; start: number; end: number; times: number[]; sites: Site[]; weeks: number[]; most: number; peak: number; colors: string[] }) {
  const { g, u, font } = c, x = b.x + 24 * u, w = b.w - 48 * u, count = o.times.filter((v) => v <= o.time).length, recent = o.sites.filter((s) => s[2] <= o.time && s[2] > o.time - 14 * DAY);
  box(c, b.x, b.y, b.w, b.h, leaf(o.colors, 18));
  heading(c, b, "The season so far", "FIRST-COLOR REPORTS");
  g.save();
  g.textBaseline = "alphabetic";
  g.fillStyle = "#fff";
  g.shadowColor = leaf(o.colors, 14);
  g.shadowBlur = 20 * u;
  g.font = `800 ${62 * u}px ${font.display}`;
  g.textAlign = "left";
  g.fillText(date(o.time).toUpperCase(), x, b.y + 98 * u);
  g.textAlign = "right";
  g.fillText(count.toLocaleString("en-US"), x + w, b.y + 98 * u);
  g.shadowBlur = 0;
  // A column a week, each one aging along with its leaves.
  const n = o.weeks.length, bw = w / n, top = b.y + 114 * u, h = 88 * u;
  o.weeks.forEach((v, i) => {
    const t0 = o.start + i * 7 * DAY, k = clamp((o.time - t0) / (7 * DAY)), full = Math.max(3 * u, (v / o.most) * h);
    g.fillStyle = "rgba(255,255,255,0.08)";
    g.beginPath();
    g.roundRect(x + i * bw + bw * 0.12, top + h - full, bw * 0.76, full, 4 * u);
    g.fill();
    if (!k) return;
    const col = leaf(o.colors, (o.time - t0) / DAY), tall = Math.max(3 * u, full * ease(k));
    g.fillStyle = col;
    g.shadowColor = col;
    g.shadowBlur = k < 1 ? 18 * u : 6 * u;
    g.beginPath();
    g.roundRect(x + i * bw + bw * 0.12, top + h - tall, bw * 0.76, tall, 4 * u);
    g.fill();
    g.shadowBlur = 0;
  });
  const facts: [string, string][] = [["Last 2 weeks", recent.length.toLocaleString("en-US")], ["Color front", recent.length >= 3 ? `${Math.round(median(recent.map((s) => s[1])))}°N` : "–"], ["Busiest week", o.time >= o.peak + 7 * DAY ? date(o.peak) : "–"]];
  facts.forEach(([k, v], i) => {
    const fx = x + (w / 3) * i, fy = b.y + 244 * u;
    g.globalAlpha = ease((t - 1.2 - i * 0.12) / 0.6);
    g.textAlign = "left";
    g.font = `700 ${15 * u}px ${font.mono}`;
    g.fillStyle = GOLD;
    g.fillText(k.toUpperCase(), fx, fy - 8 * u);
    g.font = `800 ${32 * u}px ${font.display}`;
    g.fillStyle = TEXT;
    g.fillText(v, fx, fy + 26 * u);
  });
  g.restore();
}
