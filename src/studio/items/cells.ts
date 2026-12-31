/** Storm Cell Tracker, Town Arrival Board, and Storm Tops and Water Load: three pages from the radars' own storm list. */
import { GOLD, TEXT, alpha, clamp, ease, halo, type Ctx } from "../broadcast";
import { arrivals, best, compass, loadCells, onward, radarDrape, whereIs, type Cell, type Stop } from "../cells";
import { toBox } from "../geo";
import { vivid } from "../maps/areas";
import { frame, heading } from "../maps/board";
import { onStage } from "../maps/build";
import { mapFilm } from "../maps/film";
import { ladderColor } from "../maps/palettes";
import { DrapeScene, type Frame } from "../maps/scene";
import { zoneOf } from "../painted";
import { boundsOf, loadStates, loadTowns, type Selection } from "../places";
import { milesApart } from "../scans";
import { thunderhead } from "../thunderhead";
import { loadStage, mapLayout, type Stage } from "../stage";
import type { Option, Studio, Values } from "./types";

const seconds = { choices: [8, 12, 20], value: 12 };
const MOMENT: Option[] = [
  { key: "time", label: "Time", kind: "choice", choices: [{ value: "now", label: "Right now" }, { value: "past", label: "A past storm" }], value: "now" },
  { key: "at", label: "Date and time, like 4/26/2024 4:50 PM", kind: "text", max: 22, value: "", when: (v) => v.time === "past", hint: "In your phone's own time zone, back to 2011." },
];
const LOOK: Option[] = [
  { key: "lift", label: "Radar height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
];
function moment(v: Values) {
  if (v.time !== "past") return undefined;
  const ms = Date.parse(String(v.at));
  if (!Number.isFinite(ms) || ms > Date.now()) throw new Error("Type a past date and time, such as 4/26/2024 4:50 PM.");
  if (ms < Date.UTC(2011, 1, 1)) throw new Error("The radar archive starts in February 2011. Pick a later date.");
  return ms;
}
const TIER = [{ from: 60, word: "Extreme", key: 4 }, { from: 42, word: "Dangerous", key: 3 }, { from: 24, word: "Strong", key: 2 }, { from: 0, word: "Ordinary", key: 1 }];
const tierOf = (c: Cell) => TIER.find((t) => c.score >= t.from)!;
const inches = (v: number) => `${v.toFixed(2).replace(/0$/, "")}″`;
const feet = (k: number) => `${(Math.round(k * 10) / 10 * 1000).toLocaleString("en-US")} ft`;

/** The storms over the chosen area, strongest first. */
async function here(selection: Selection, cells: Cell[]) {
  if (selection.kind === "spot") return cells.filter((c) => milesApart(selection.spot.lat, selection.spot.lon, c.lat, c.lon) <= selection.miles);
  const states = await loadStates(), [w, s, e, n] = boundsOf(selection, states), rings = states.filter((x) => selection.states.includes(x.id)).flatMap((x) => x.rings);
  return cells.filter((c) => {
    if (c.lon < w - 0.3 || c.lon > e + 0.3 || c.lat < s - 0.3 || c.lat > n + 0.3) return false;
    let inside = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > c.lat !== r[j][1] > c.lat && c.lon < ((r[j][0] - r[i][0]) * (c.lat - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
    return inside;
  });
}
const blank = (cols: number, rows: number): Frame => { const color = document.createElement("canvas"); color.width = color.height = 2; return { color, height: new Uint8Array(cols * rows) }; };
async function sceneOf(stage: Stage, at: number | undefined, ask: { colors?: Parameters<typeof radarDrape>[2]; values: Values }, lift: number) {
  const r = await radarDrape(stage, at, ask.colors);
  return { seen: !!r, make: () => new DrapeScene({ ...onStage(stage, ask.values), mask: new Uint8Array(stage.cols * stage.rows).fill(255), lift: lift * Number(ask.values.lift ?? 1), frames: [r?.frame ?? blank(16, 16)], heightCols: r?.cols ?? 16, heightRows: r?.rows ?? 16, edges: [] }) };
}
type At = (u: number, v: number) => [number, number];

/** Keeps map words apart. */
function room(stage: Stage, u: number) {
  const S = stage.layout.stage, taken: number[][] = [];
  return {
    hold: (x: number, y: number, w: number, h: number) => { taken.push([x - w / 2, y - h / 2, w, h]); },
    fits(x: number, y: number, w: number, h: number) {
      if (x - w / 2 < 14 * u || x + w / 2 > 1066 * u || y - h / 2 < S.y * u || y + h / 2 > (S.y + S.h + 6) * u) return false;
      if (taken.some(([a, b, c, d]) => x - w / 2 < a + c && x + w / 2 > a && y - h / 2 < b + d && y + h / 2 > b)) return false;
      taken.push([x - w / 2, y - h / 2, w, h]);
      return true;
    },
  };
}

/** The storm's way ahead: a widening lane, a mark each 15 minutes, and its number at the start. */
function track(c: Ctx, t: number, at: At, stage: Stage, cell: Cell, color: string, minutes: number, badge: string, clock: ((ms: number) => string) | null, from: number, keep: ReturnType<typeof room>, seat?: [number, number]) {
  const { g, u, font } = c, k = ease((t - from) / 1.1), P = (miles: number, side: number) => { const [lon, lat] = onward(cell.lat, cell.lon, cell.toward, miles), [x, y] = onward(lat, lon, cell.toward + 90, side); return at(...toBox(stage.box, x, y)); };
  const far = (cell.mph * minutes) / 60, wide = (d: number) => 1.6 + d * 0.13;
  let [sx, sy] = at(...toBox(stage.box, cell.lon, cell.lat));
  g.save();
  if (cell.mph >= 5) {
    const [ex, ey] = P(far, 0), lane = g.createLinearGradient(sx, sy, ex, ey);
    lane.addColorStop(0, alpha(color, 0.5));
    lane.addColorStop(1, alpha(color, 0.06));
    g.globalAlpha = k;
    g.beginPath();
    for (let i = 0; i <= 12; i++) { const d = (far * i * k) / 12, [x, y] = P(d, wide(d)); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    for (let i = 12; i >= 0; i--) { const d = (far * i * k) / 12; g.lineTo(...P(d, -wide(d))); }
    g.closePath();
    g.fillStyle = lane;
    g.fill();
    g.strokeStyle = alpha(color, 0.75);
    g.lineWidth = 1.6 * u;
    g.stroke();
    g.setLineDash([12 * u, 9 * u]);
    g.strokeStyle = "#fff";
    g.shadowColor = "#000";
    g.shadowBlur = 6 * u;
    g.lineWidth = 3.4 * u;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(...P(far * k, 0));
    g.stroke();
    g.setLineDash([]);
    for (let m = 15; m <= minutes; m += 15) {
      const d = (cell.mph * m) / 60, [x, y] = P(d, 0), pop = ease((t - from - 0.3 - m / 60) / 0.4);
      if (d > far * k) continue;
      g.globalAlpha = pop;
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(x, y, 7 * u, 0, Math.PI * 2);
      g.fill();
      if (clock) {
        const [lx, ly] = P(d, -wide(d) - 0.6), side = lx < x ? "right" : "left", text = clock(cell.ms + m * 60_000);
        if (keep.fits(lx + (side === "right" ? -46 : 46) * u, ly, 92 * u, 28 * u)) halo(c, text, lx, ly + 7 * u, { font: `700 ${19 * u}px ${font.mono}`, color: vivid(color, 0.7), width: 6, align: side });
      }
    }
    g.globalAlpha = 1;
  }
  const pop = ease((t - from + 0.3) / 0.5), beat = 0.5 + 0.5 * Math.cos(t * 3);
  g.globalAlpha = pop;
  g.shadowBlur = 0;
  if (seat && Math.hypot(seat[0] - sx, seat[1] - sy) > 6 * u) {
    // The number stepped aside for a neighbor; a line shows which storm is its own.
    g.strokeStyle = "#fff";
    g.lineWidth = 2 * u;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(...seat);
    g.stroke();
    g.fillStyle = color;
    g.beginPath();
    g.arc(sx, sy, 6 * u, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    [sx, sy] = seat;
  }
  g.strokeStyle = alpha(color, 0.7 * (1 - beat * 0.6));
  g.lineWidth = 3 * u;
  g.beginPath();
  g.arc(sx, sy, (24 + beat * 9) * u, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#080d1c";
  g.strokeStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 16 * u;
  g.lineWidth = 3.4 * u;
  g.beginPath();
  g.arc(sx, sy, 19 * u, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.shadowBlur = 0;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.font = `800 ${24 * u}px ${font.display}`;
  g.fillText(badge, sx, sy + 1.5 * u);
  g.restore();
}

function townDot(c: Ctx, x: number, y: number, name: string, second: string | null, color: string, k: number) {
  const { g, u, font } = c;
  g.save();
  g.globalAlpha = k;
  g.fillStyle = "#fff";
  g.strokeStyle = "#0a1024";
  g.lineWidth = 2.5 * u;
  g.beginPath();
  g.arc(x, y, 5.5 * u, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  halo(c, name.toUpperCase(), x, y - (second ? 42 : 14) * u, { font: `700 ${19 * u}px ${font.mono}`, color: TEXT, width: 6 });
  if (second) halo(c, second, x, y - 13 * u, { font: `800 ${28 * u}px ${font.display}`, color: "#fff", glow: color, width: 7 });
  g.restore();
}

type Picked = { cell: Cell; name: string; stops: Stop[] };
const closeStage = (cell: Cell, minutes: number): Selection => {
  const reach = cell.mph >= 5 ? (cell.mph * minutes) / 60 : 0, [lon, lat] = onward(cell.lat, cell.lon, cell.toward, reach * 0.46);
  return { kind: "spot", spot: { name: "Storm", lat, lon }, miles: Math.round(Math.min(120, Math.max(38, reach * 0.62 + 10))) };
};
/** A quick read on what makes a storm worth watching. */
const traits = (c: Cell) => [c.tvs ? { text: "TORNADO SPIN", hot: true } : c.spin ? { text: c.spin >= 8 ? "STRONG ROTATION" : "ROTATION", hot: c.spin >= 8 } : null, c.hail >= 0.5 ? { text: `${inches(c.hail)} HAIL`, hot: c.hail >= 2 } : null, { text: `${Math.round(c.top)},000 FT`, hot: false }].filter((x): x is { text: string; hot: boolean } => !!x);
const NONE = "No storms are strong enough for the radars to track here right now";

export const tracker: Studio = {
  area: "mine",
  seconds,
  options: [
    ...MOMENT,
    { key: "view", label: "Map", kind: "choice", choices: [{ value: "close", label: "Close on the top storm" }, { value: "area", label: "My whole area" }], value: "close" },
    { key: "ahead", label: "Paths look ahead", kind: "choice", choices: [{ value: "30", label: "30 minutes" }, { value: "45", label: "45 minutes" }, { value: "60", label: "1 hour" }], value: "45" },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const v = ask.values, at = moment(v), ahead = Number(v.ahead);
    progress("Reading the radars' storm list", 0.03);
    const [{ cells }, towns] = await Promise.all([loadCells(at), loadTowns()]), local = await here(ask.selection, cells), lead = local[0], close = v.view === "close" && !!lead;
    const stage = await loadStage({ selection: close ? closeStage(lead, ahead) : ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 380), detail: ask.detail }, progress);
    progress("Reading the radar", 0.92);
    const [{ seen, make }, zone] = await Promise.all([sceneOf(stage, at, ask, close ? 0.34 : 0.24), lead ? zoneOf({ name: "", lat: lead.lat, lon: lead.lon }) : { tz: undefined, sure: true }]);
    const say = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone.tz }), abbr = lead ? new Date(lead.ms).toLocaleTimeString("en-US", { timeZoneName: "short", timeZone: zone.tz }).split(" ").pop() : "";
    const shown = (close ? local.filter((c) => { const [a, b] = toBox(stage.box, c.lon, c.lat), f = stage.focus; return a > f[0] && a < f[2] && b > f[1] && b < f[3]; }) : local).slice(0, 5);
    const list: Picked[] = shown.map((cell) => ({ cell, name: whereIs(towns, cell.lat, cell.lon, true), stops: arrivals(cell, towns, ahead) }));
    const color = (c: Cell) => ladderColor(tierOf(c).key, ask.colors), day = lead ? new Date(lead.ms).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", ...(at ? { year: "numeric" } : {}), timeZone: zone.tz }) : "";
    return {
      title: "Storm Tracker", sub: lead ? `${local.length} ${local.length === 1 ? "storm" : "storms"} tracked by radar, ${day}, ${say(lead.ms)} ${abbr}` : "The radars aren't tracking any storms here",
      notes: [seen ? "" : "The radar picture didn't answer, so the map shows the storms without it.", !lead ? `${NONE}. The page says so.` : "", lead ? "Arrival times assume each storm keeps its speed and direction. Official warnings come first." : "", zone.sure ? "" : "The storm's own time zone didn't answer, so times are in yours."].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: make(), top: 99, labels: 0, pitch: close ? 0.62 : 0.6, places: [],
        kick: at ? "NEXRAD radar · From the archive" : "Live · NEXRAD radar", source: "NOAA NWS NEXRAD, Iowa Environmental Mesonet",
        over(c, t, put) {
          const { u } = c, keep = room(stage, u), pts = list.map((p) => put(...toBox(stage.box, p.cell.lon, p.cell.lat)));
          for (let i = 1; i < pts.length; i++) for (let turn = 0, tries = 0; tries < 40 && pts.slice(0, i).some(([x, y]) => Math.hypot(x - pts[i][0], y - pts[i][1]) < 50 * u); tries++, turn += 2.4) {
            const [x, y] = put(...toBox(stage.box, list[i].cell.lon, list[i].cell.lat)), far = (30 + tries * 4) * u;
            pts[i] = [x + Math.cos(turn) * far, y + Math.sin(turn) * far];
          }
          pts.forEach(([x, y]) => keep.hold(x, y, 56 * u, 56 * u));
          [...list].reverse().forEach((p, i) => { const n = list.length - i; track(c, t, put, stage, p.cell, color(p.cell), ahead, String(n), n === 1 && close ? say : null, 1.8 + n * 0.14, keep, pts[n - 1]); });
          const names = [...new Map(list.flatMap((p, i) => best(p.stops, i ? 2 : 5).map((s) => [`${s.name}${s.st}`, { s, col: color(p.cell), lead: i === 0 }]))).values()];
          names.forEach(({ s, col, lead: first }, i) => {
            const [x, y] = put(...toBox(stage.box, s.lon, s.lat)), w = Math.max(74, s.name.length * 12.2) * u;
            if (keep.fits(x, y - 26 * u, w, first ? 76 * u : 46 * u)) townDot(c, x, y, s.name, first ? say(s.ms).replace(/ [AP]M/, "") : null, col, ease((t - 2.8 - i * 0.08) / 0.5));
          });
          // The biggest other towns, for bearings.
          let extra = 0;
          for (const [name, , lon, lat] of close ? towns : stage.cities) {
            if (extra > (close ? 6 : 9)) break;
            const [a, b] = toBox(stage.box, lon, lat), f = stage.focus;
            if (a < f[0] || a > f[2] || b < f[1] || b > f[3]) continue;
            const [x, y] = put(a, b);
            if (keep.fits(x, y - 12 * u, Math.max(60, name.length * 12.4) * u, 44 * u)) { townDot(c, x, y, name, null, "#8fa3d8", 0.9 * ease((t - 3) / 0.6)); extra++; }
          }
        },
        panel(c, b, t) {
          const { g, u, font } = c, pad = 22 * u, row = (b.h - 54 * u - 14 * u) / 5;
          frame(c, b.x, b.y, b.w, b.h, lead ? color(lead) : "#59e0c2");
          heading(c, b, "Ranked by threat", list.length ? `Strength out of 100, from radar` : "");
          g.save();
          if (!list.length) {
            halo(c, "All quiet on radar", b.x + b.w / 2, b.y + b.h / 2, { font: `800 ${56 * u}px ${font.display}`, color: "#fff", glow: "#59e0c2" });
            g.textAlign = "center";
            g.font = `500 ${22 * u}px ${font.body}`;
            g.fillStyle = TEXT;
            g.fillText(NONE, b.x + b.w / 2, b.y + b.h / 2 + 46 * u, b.w - pad * 2);
          }
          list.forEach((p, i) => {
            const y = b.y + 50 * u + i * row, mid = y + row / 2, k = ease((t - 1 - i * 0.14) / 0.6), col = color(p.cell), next = best(p.stops, 3)[0];
            g.globalAlpha = k;
            g.save();
            g.translate((1 - k) * 30 * u, 0);
            g.beginPath();
            g.roundRect(b.x + 14 * u, y + 3 * u, b.w - 28 * u, row - 6 * u, 10 * u);
            const bg = g.createLinearGradient(b.x, 0, b.x + b.w, 0);
            bg.addColorStop(0, alpha(col, i ? 0.13 : 0.26));
            bg.addColorStop(0.7, alpha(col, 0.02));
            g.fillStyle = bg;
            g.fill();
            g.textBaseline = "middle";
            g.textAlign = "center";
            g.strokeStyle = col;
            g.lineWidth = 2.6 * u;
            g.beginPath();
            g.arc(b.x + 44 * u, mid, 17 * u, 0, Math.PI * 2);
            g.stroke();
            g.font = `800 ${22 * u}px ${font.display}`;
            g.fillStyle = "#fff";
            g.fillText(String(i + 1), b.x + 44 * u, mid + 1.5 * u);
            g.textAlign = "left";
            g.textBaseline = "alphabetic";
            g.font = `800 ${27 * u}px ${font.display}`;
            g.fillStyle = "#fff";
            g.fillText(p.name, b.x + 74 * u, mid - 2 * u, 356 * u);
            g.font = `500 ${17.5 * u}px ${font.body}`;
            g.fillStyle = alpha(TEXT, 0.85);
            g.fillText(p.cell.mph >= 5 ? `Moving ${compass(p.cell.toward)} at ${Math.round(p.cell.mph)} mph${next ? ` · ${next.name} ${say(next.ms)}` : ""}` : "Nearly standing still", b.x + 74 * u, mid + 21 * u, 372 * u);
            let x = b.x + 456 * u;
            for (const f of traits(p.cell)) {
              g.font = `700 ${15.5 * u}px ${font.mono}`;
              const w = g.measureText(f.text).width + 20 * u;
              if (x + w > b.x + b.w - 190 * u) break;
              g.beginPath();
              g.roundRect(x, mid - 15 * u, w, 30 * u, 15 * u);
              g.fillStyle = f.hot ? alpha("#ff4a5a", 0.28) : "rgba(255,255,255,0.07)";
              g.fill();
              g.strokeStyle = f.hot ? "#ff6b7a" : "rgba(255,255,255,0.22)";
              g.lineWidth = 1.3 * u;
              g.stroke();
              g.textBaseline = "middle";
              g.fillStyle = f.hot ? "#fff" : TEXT;
              g.fillText(f.text, x + 10 * u, mid + u);
              x += w + 7 * u;
            }
            g.textAlign = "right";
            g.textBaseline = "alphabetic";
            halo(c, String(Math.round(p.cell.score * k)), b.x + b.w - pad, mid + 6 * u, { font: `800 ${42 * u}px ${font.display}`, color: "#fff", glow: col, align: "right" });
            g.font = `700 ${15 * u}px ${font.mono}`;
            g.fillStyle = vivid(col, 0.62);
            g.textAlign = "right";
            g.fillText(tierOf(p.cell).word.toUpperCase(), b.x + b.w - pad, mid + 25 * u);
            g.restore();
          });
          g.restore();
        },
      }),
    };
  },
};

/** Letters on an old departures board: one tile each, split across the middle. */
function flaps(c: Ctx, x: number, y: number, text: string, n: number, w: number, h: number, k: number, color = "#fff", right = false) {
  const { g, u, font } = c, chars = (right ? text.padStart(n) : text.padEnd(n)).slice(0, n);
  g.save();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 ${h * 0.88}px ${font.display}`;
  for (let i = 0; i < n; i++) {
    const X = x + i * w, on = clamp(k * (n + 5) - i), ch = on >= 1 ? chars[i] : on <= 0 ? " " : "ABCDEFGHJKLMNPRSTUVWXYZ0123456789"[Math.floor((on * 17 + i * 5) % 33)];
    const top = g.createLinearGradient(0, y, 0, y + h);
    top.addColorStop(0, "#232b42");
    top.addColorStop(0.49, "#1a2136");
    top.addColorStop(0.51, "#10162a");
    top.addColorStop(1, "#171e33");
    g.fillStyle = top;
    g.beginPath();
    g.roundRect(X + 1.2 * u, y, w - 2.4 * u, h, 4.5 * u);
    g.fill();
    g.fillStyle = color;
    g.fillText(ch, X + w / 2, y + h / 2 + h * 0.05);
    g.fillStyle = "rgba(4,7,16,0.85)";
    g.fillRect(X + 1.2 * u, y + h / 2 - 0.9 * u, w - 2.4 * u, 1.8 * u);
    g.fillStyle = "rgba(255,255,255,0.1)";
    g.fillRect(X + 3 * u, y + 1.2 * u, w - 6 * u, u);
  }
  g.restore();
}

const stormChoices = async () => { const [{ cells }, towns] = await Promise.all([loadCells(), loadTowns()]); return cells.filter((c) => c.mph >= 5).slice(0, 40).map((c) => ({ value: c.id, label: `${tierOf(c).word}: ${whereIs(towns, c.lat, c.lon, true)}` })); };

export const arrivalBoard: Studio = {
  area: "mine",
  seconds,
  options: [
    ...MOMENT,
    { key: "storm", label: "Storm", kind: "choice", choices: [{ value: "auto", label: "Strongest in my area" }], value: "auto", load: stormChoices, when: (v) => v.time === "now" },
    { key: "towns", label: "Towns", kind: "text", max: 200, value: "", hint: "Leave blank for the towns in its path, or type your own with their states: Lakeview, OH; Bellefontaine, OH" },
    { key: "ahead", label: "Look ahead", kind: "choice", choices: [{ value: "60", label: "1 hour" }, { value: "90", label: "90 minutes" }, { value: "120", label: "2 hours" }], value: "60" },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const v = ask.values, at = moment(v), ahead = Number(v.ahead);
    progress("Reading the radars' storm list", 0.03);
    const [{ cells }, towns] = await Promise.all([loadCells(at), loadTowns()]), notes: string[] = [];
    const picked = !at && v.storm !== "auto" ? cells.find((c) => c.id === v.storm) : undefined;
    if (!at && v.storm !== "auto" && !picked) notes.push("The storm you picked is gone from the radar, so this shows the strongest one in your area.");
    const mine = await here(ask.selection, cells), lead = picked ?? mine.find((c) => c.mph >= 5 && arrivals(c, towns, ahead).length > 1) ?? mine.find((c) => c.mph >= 5);
    // Typed towns match however they are capitalized; ones that aren't real towns are named in a note.
    const typed = String(v.towns).split(";").map((s) => s.trim()).filter(Boolean), index = new Map(towns.map((c) => [`${c[0]}, ${c[1]}`.toLowerCase(), `${c[0]}, ${c[1]}`])), only = typed.map((s) => index.get(s.toLowerCase())).filter((s): s is string => !!s), lost = typed.filter((s) => !index.has(s.toLowerCase()));
    if (lost.length) notes.push(`Couldn't find ${lost.join("; ")}. Type each as Town, ST with a semicolon between.`);
    const stage = await loadStage({ selection: lead ? closeStage(lead, ahead) : ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 424), detail: ask.detail }, progress);
    progress("Reading the radar", 0.92);
    const [{ seen, make }, zone] = await Promise.all([sceneOf(stage, at, ask, 0.34), zoneOf({ name: "", lat: lead?.lat ?? 40, lon: lead?.lon ?? -83 })]);
    const all = lead ? arrivals(lead, towns, ahead, only) : [], rows = best(only.length ? all.filter((s) => s.off < 15 + s.miles * 0.2) : all, 6), miss = only.length - (only.length ? all.filter((s) => s.off < 15 + s.miles * 0.2).length : 0);
    if (miss > 0 && lead) notes.push(`${miss} of your towns ${miss === 1 ? "is" : "are"} out of this storm's way, so ${miss === 1 ? "it isn't" : "they aren't"} on the board.`);
    const say = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone.tz }), abbr = new Date(lead?.ms ?? Date.now()).toLocaleTimeString("en-US", { timeZoneName: "short", timeZone: zone.tz }).split(" ").pop();
    const col = lead ? ladderColor(tierOf(lead).key, ask.colors) : "#59e0c2", old = !at && lead ? (Date.now() - lead.ms) / 60_000 : 0;
    return {
      title: "Storm Arrival Board", sub: lead ? `Storm ${whereIs(towns, lead.lat, lead.lon)} at ${say(lead.ms)} ${abbr}` : "No moving storms on radar here",
      notes: [...notes, seen ? "" : "The radar picture didn't answer, so the map shows the storm without it.", lead ? "Times assume the storm keeps its speed and direction, so post this quickly. Official warnings come first." : "There's no moving storm to time, and the page says so.", old > 12 ? `This radar scan is ${Math.round(old)} minutes old.` : "", zone.sure ? "" : "The storm's own time zone didn't answer, so times are in yours."].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: make(), top: 99, labels: 0, pitch: 0.62, places: [],
        kick: at ? "NEXRAD radar · From the archive" : "Live · NEXRAD radar", source: "NOAA NWS NEXRAD, Iowa Environmental Mesonet",
        over(c, t, put) {
          const { u } = c, keep = room(stage, u);
          if (!lead) {
            let n = 0;
            for (const [name, , lon, lat] of stage.cities) {
              if (n > 11) break;
              const [a, b] = toBox(stage.box, lon, lat), f = stage.focus;
              if (a < f[0] || a > f[2] || b < f[1] || b > f[3]) continue;
              const [x, y] = put(a, b);
              if (keep.fits(x, y - 12 * u, Math.max(60, name.length * 12.4) * u, 44 * u)) { townDot(c, x, y, name, null, col, ease((t - 2) / 0.6)); n++; }
            }
            return;
          }
          const [sx, sy] = put(...toBox(stage.box, lead.lon, lead.lat));
          keep.hold(sx, sy, 60 * u, 60 * u);
          track(c, t, put, stage, lead, col, ahead, "!", say, 1.8, keep);
          rows.forEach((s, i) => { const [x, y] = put(...toBox(stage.box, s.lon, s.lat)); if (keep.fits(x, y - 12 * u, Math.max(60, s.name.length * 12.4) * u, 46 * u)) townDot(c, x, y, s.name, null, col, ease((t - 2.6 - i * 0.12) / 0.5)); });
        },
        panel(c, b, t) {
          const { g, u, font } = c, pad = 24 * u, W = b.w - pad * 2, w = W / 28, h = 42 * u, y0 = b.y + 62 * u;
          frame(c, b.x, b.y, b.w, b.h, col);
          g.save();
          g.textBaseline = "alphabetic";
          g.font = `700 ${15 * u}px ${font.mono}`;
          g.letterSpacing = `${3 * u}px`;
          g.fillStyle = GOLD;
          g.textAlign = "left";
          g.fillText("TOWN", b.x + pad + 2 * u, b.y + 40 * u);
          g.fillText("ARRIVES", b.x + pad + w * 16.5, b.y + 40 * u);
          g.fillText("MINUTES", b.x + pad + w * 24.5, b.y + 40 * u);
          g.letterSpacing = "0px";
          for (let i = 0; i < 6; i++) {
            const s = rows[i], y = y0 + i * (h + 7 * u), k = clamp((t - 0.9 - i * 0.2) / 1.6), mins = s ? Math.round((s.ms - lead!.ms) / 60_000) : 0, hot = mins <= 15 ? "#ff6b7a" : mins <= 30 ? "#ffc24a" : "#8fe3b0";
            flaps(c, b.x + pad, y, s ? s.name.toUpperCase() : rows.length ? "" : (lead ? ["", "  NO TOWNS IN", "   ITS PATH"] : ["", "   NO STORMS", "   ON RADAR"])[i] ?? "", 15, w * 1.06, h, k);
            flaps(c, b.x + pad + w * 16.5, y, s ? say(s.ms).replace(" ", "") : "", 7, w, h, k, "#ffe3a6", true);
            flaps(c, b.x + pad + w * 24.5, y, s ? String(mins) : "", 3, w * 1.16, h, k, hot, true);
          }
          g.textAlign = "left";
          g.font = `800 ${23 * u}px ${font.display}`;
          g.fillStyle = vivid(col, 0.6);
          const y = b.y + b.h - 22 * u, tag = lead ? tierOf(lead).word.toUpperCase() + " STORM" : "ALL CLEAR";
          g.fillText(tag, b.x + pad, y);
          const off = g.measureText(tag).width + 14 * u, bits = lead ? [`Moving ${compass(lead.toward)} at ${Math.round(lead.mph)} mph`, lead.tvs ? "tornado spin on radar" : lead.spin ? "rotation on radar" : "", lead.hail >= 0.5 ? `hail up to ${inches(lead.hail)}` : ""].filter(Boolean).join(" · ") : NONE;
          g.font = `500 ${20 * u}px ${font.body}`;
          g.fillStyle = TEXT;
          g.fillText(bits, b.x + pad + off, y, W - off);
          g.restore();
        },
      }),
    };
  },
};

/** Water over each acre in tons, from kilograms over each square meter. */
const tons = (vil: number) => Math.round((vil * 4046.86) / 907.185);
const LOAD = [0, 20, 35, 50, 65];

/** Stands one thunderhead on its spot: glow behind, rain under the base, the lit cloud in front. */
function stand(c: Ctx, cx: number, foot: number, w: number, h: number, color: string, seed: number, k: number, fine: number) {
  const { g, u } = c, H = h * k;
  if (H < 3) return;
  const pic = thunderhead(color, seed, Math.min(4.5, Math.max(1.1, h / w)), fine);
  g.save();
  const glow = g.createRadialGradient(cx, foot - H * 0.5, 0, cx, foot - H * 0.5, Math.max(w, H * 0.6));
  glow.addColorStop(0, alpha(color, 0.34));
  glow.addColorStop(1, alpha(color, 0));
  g.fillStyle = glow;
  g.fillRect(cx - w * 1.4, foot - H * 1.2, w * 2.8, H * 1.4);
  g.strokeStyle = alpha(vivid(color, 0.6), 0.45);
  g.lineWidth = Math.max(0.8 * u, w / 62);
  for (let i = 0; i < 13; i++) { const x = cx - w * 0.33 + (i * w * 0.62) / 12; g.beginPath(); g.moveTo(x, foot - w * 0.05); g.lineTo(x - w * 0.05, foot + w * (0.1 + 0.05 * (i % 3))); g.stroke(); }
  g.drawImage(pic, cx - w, foot - H * 1.1, w * 2, H * 1.1);
  g.restore();
}

export const stormTops: Studio = {
  area: "mine",
  seconds,
  options: [
    ...MOMENT,
    { key: "sort", label: "Rank by", kind: "choice", choices: [{ value: "top", label: "Tallest" }, { value: "vil", label: "Most water" }], value: "top" },
    { key: "radar", label: "Radar under the towers", kind: "toggle", value: true },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const v = ask.values, at = moment(v), wet = v.sort === "vil";
    progress("Reading the radars' storm list", 0.03);
    const [{ cells, ms }, towns] = await Promise.all([loadCells(at), loadTowns()]);
    const local = (await here(ask.selection, cells)).filter((c) => c.top >= 8).sort((a, b) => (wet ? b.vil - a.vil || b.top - a.top : b.top - a.top || b.vil - a.vil));
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 380), detail: ask.detail }, progress);
    progress("Reading the radar", 0.92);
    const { seen, make } = v.radar ? await sceneOf(stage, at, ask, 0.12) : { seen: true, make: () => new DrapeScene({ ...onStage(stage, v), lift: 0, frames: [blank(16, 16)], heightCols: 16, heightRows: 16, edges: [] }) };
    const shade = (vil: number) => ladderColor(LOAD.findLastIndex((x) => vil >= x), ask.colors, "stormload"), rows = local.slice(0, 5), high = Math.max(45, ...rows.map((r) => r.top * 1.12)), zone = rows[0] ? await zoneOf({ name: "", lat: rows[0].lat, lon: rows[0].lon }) : { tz: undefined, sure: true };
    const day = ms ? new Date(ms).toLocaleString("en-US", { timeZone: zone.tz, weekday: "long", ...(at ? { month: "long", day: "numeric", year: "numeric" } : {}), hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : "";
    return {
      title: wet ? "Storms Holding the Most Water" : "Tallest Storms Right Now".replace("Right Now", at ? "on Radar" : "Right Now"),
      sub: rows.length ? `Height and water load of ${local.length} ${local.length === 1 ? "storm" : "storms"}, ${day}` : "The radars aren't tracking any tall storms here",
      notes: [seen ? "" : "The radar picture didn't answer, so the towers stand on the plain map.", zone.sure ? "" : "The storm's own time zone didn't answer, so the time is in yours.", rows.length ? "" : `${NONE}. The page says so.`].filter(Boolean),
      film: (o) => {
        const scene = make();
        return mapFilm({
          ...o, stage, scene, top: 99, labels: 0, pitch: 0.95, places: [],
          kick: at ? "NEXRAD radar · From the archive" : "Live · NEXRAD radar", source: "NOAA NWS NEXRAD, Iowa Environmental Mesonet",
          over(c, t) {
            const { g, u, font } = c, keep = room(stage, u), towers = local.slice(0, 60).map((s, i) => { const [a, b] = toBox(stage.box, s.lon, s.lat); return { s, i, a, b, foot: scene.project(a, b) }; }).sort((x, y) => x.foot[1] - y.foot[1]);
            g.save();
            for (const { s, i, a, b, foot } of towers) {
              const k = ease((t - 1.4 - Math.min(20, i) * 0.05) / 0.9), up = scene.project(a, b, 0.012 + (s.top / 60) * 0.26 * k), w = (i < 5 ? 62 : 32) * u, H = foot[1] - up[1];
              if (k <= 0 || H < 2) continue;
              g.globalAlpha = i < 5 ? 1 : 0.86;
              g.fillStyle = "rgba(0,0,0,0.45)";
              g.beginPath();
              g.ellipse(foot[0] + w * 0.2, foot[1] + 3 * u, w * 0.62, w * 0.18, 0, 0, Math.PI * 2);
              g.fill();
              stand(c, foot[0], foot[1], w, H, shade(s.vil), i < 5 ? i + 3 : i % 4, 1, i < 5 ? 220 : 110);
            }
            for (const { s, i, a, b } of towers.filter((x) => x.i < 5).sort((x, y) => x.i - y.i)) {
              const [x, y] = scene.project(a, b, 0.012 + (s.top / 60) * 0.26), k = ease((t - 2.6 - i * 0.14) / 0.5);
              if (!keep.fits(x, y - 40 * u, 128 * u, 64 * u)) continue;
              g.globalAlpha = k;
              halo(c, wet ? `${tons(s.vil)} TONS` : feet(s.top), x, y - 20 * u, { font: `800 ${34 * u}px ${font.display}`, color: "#fff", glow: shade(s.vil), width: 8 });
              halo(c, `#${i + 1}`, x, y - 52 * u, { font: `700 ${17 * u}px ${font.mono}`, color: GOLD, width: 5 });
            }
            let extra = 0;
            for (const [name, , lon, lat] of stage.cities) {
              if (extra > 9) break;
              const [a, b] = toBox(stage.box, lon, lat), f = stage.focus;
              if (a < f[0] || a > f[2] || b < f[1] || b > f[3]) continue;
              const [x, y] = scene.project(a, b);
              if (keep.fits(x, y - 12 * u, Math.max(60, name.length * 12.4) * u, 44 * u)) { townDot(c, x, y, name, null, "#8fa3d8", 0.85 * ease((t - 3) / 0.6)); extra++; }
            }
            g.restore();
          },
          panel(c, b, t) {
            const { g, u, font } = c, pad = 24 * u, foot = b.y + b.h - 88 * u, sky = foot - b.y - 62 * u, X0 = b.x + 82 * u, W = b.w - 82 * u - pad, y = (k: number) => foot - (k / high) * sky;
            frame(c, b.x, b.y, b.w, b.h, rows[0] ? shade(rows[0].vil) : "#59e0c2");
            heading(c, b, wet ? "The five holding the most water" : "The five tallest", "Warm colors hold more water · Dashes: jet height");
            g.save();
            if (!rows.length) {
              halo(c, "All quiet on radar", b.x + b.w / 2, b.y + b.h / 2, { font: `800 ${56 * u}px ${font.display}`, color: "#fff", glow: "#59e0c2" });
              g.textAlign = "center";
              g.font = `500 ${22 * u}px ${font.body}`;
              g.fillStyle = TEXT;
              g.fillText(NONE, b.x + b.w / 2, b.y + b.h / 2 + 46 * u, b.w - pad * 2);
              g.restore();
              return;
            }
            g.textAlign = "right";
            g.textBaseline = "middle";
            g.font = `500 ${14 * u}px ${font.mono}`;
            for (let k = 10; k <= high; k += 10) {
              g.strokeStyle = "rgba(255,255,255,0.09)";
              g.lineWidth = u;
              g.beginPath();
              g.moveTo(X0, y(k));
              g.lineTo(X0 + W, y(k));
              g.stroke();
              g.fillStyle = alpha(TEXT, 0.6);
              g.fillText(`${k},000`, X0 - 8 * u, y(k));
            }
            const each = W / 5;
            rows.forEach((s, i) => stand(c, X0 + each * (i + 0.48), foot, each * 0.52, (s.top / high) * sky, shade(s.vil), i + 3, ease((t - 1 - i * 0.16) / 1.1), 420));
            // Where airliners cruise.
            const jy = y(35), k = ease((t - 2.2) / 0.8);
            g.globalAlpha = k;
            g.setLineDash([9 * u, 7 * u]);
            g.strokeStyle = "rgba(180,210,255,0.6)";
            g.lineWidth = 1.6 * u;
            g.beginPath();
            g.moveTo(X0, jy);
            g.lineTo(X0 + W, jy);
            g.stroke();
            g.setLineDash([]);
            g.globalAlpha = 1;
            g.textAlign = "center";
            g.textBaseline = "alphabetic";
            rows.forEach((s, i) => {
              const x = X0 + each * (i + 0.5);
              g.globalAlpha = ease((t - 1.6 - i * 0.14) / 0.5);
              g.font = `800 ${29 * u}px ${font.display}`;
              g.fillStyle = "#fff";
              g.fillText(feet(s.top), x, foot + 34 * u, each - 8 * u);
              g.font = `700 ${16.5 * u}px ${font.body}`;
              g.fillStyle = vivid(shade(s.vil), 0.66);
              g.fillText(`${tons(s.vil)} tons an acre`, x, foot + 54 * u, each - 8 * u);
              g.font = `500 ${15.5 * u}px ${font.body}`;
              g.fillStyle = alpha(TEXT, 0.85);
              g.fillText(whereIs(towns, s.lat, s.lon, true), x, foot + 74 * u, each - 6 * u);
            });
            g.restore();
          },
        });
      },
    };
  },
};
