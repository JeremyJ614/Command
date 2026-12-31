/** Winter pages: WPC's snow and ice chances and amounts (scripts/winter.py), and the NWS winter storm severity index. */
import { TEXT, alpha, clamp, ease, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { toBox } from "../geo";
import { heartOf, levelAt, levelGrid, paintAreas, polygonsOf, statesIn, vivid, type Area, type Geometry } from "../maps/areas";
import { facts, frame, heading, type Fact } from "../maps/board";
import { drapeAreas } from "../maps/build";
import { mapFilm, townsOver, type Place } from "../maps/film";
import { ladder } from "../maps/ladder";
import { stepsOf, type PaletteId } from "../maps/palettes";
import type { Step } from "../maps/ladder";
import type { Line } from "../scene3d";
import { loadStage, mapLayout, type Stage } from "../stage";
import { LOWER_48 } from "./spc";
import type { Option, Studio, Values } from "./types";

const DATA = (process.env.NEXT_PUBLIC_DATA_URL || "https://raw.githubusercontent.com/JeremyJ614/Command/data/wind").replace(/wind$/, "winter");
type File = { valid: string; bands: [number, Line[][]][] };
const seconds = { choices: [8, 12, 20], value: 12 };
const LOOK: Option[] = [
  { key: "lift", label: "Color height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
];
const WINDOWS = [
  { value: "24-24", label: "First day" }, { value: "24-48", label: "Second day" }, { value: "24-72", label: "Third day" },
  { value: "48-48", label: "Two days" }, { value: "72-72", label: "Three days" },
];
const backup = (stage: Stage) => (stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : "");
const zone = () => new Date().toLocaleTimeString("en-US", { timeZoneName: "short" }).split(" ").pop()!;
const clock = (ms: number) => new Date(ms).toLocaleString("en-US", { weekday: "short", hour: "numeric" }).replace(",", "");
/** "12Z 12/31/2026" as a time. */
const stamp = (s: string) => {
  const m = /(\d+)Z (\d+)\/(\d+)\/(\d+)/.exec(s);
  return m ? Date.UTC(+m[4], +m[2] - 1, +m[3], +m[1]) : NaN;
};

type Kind = {
  noun: string; folder: string; amounts: PaletteId; edges: number[]; chances: PaletteId;
  thresholds: { value: string; label: string; short: string; windows: "all" | "day" | "long" }[];
  /** Bands as words: 4 and 6 as 4-6″. */
  words: (from: number, to: number | undefined) => string; none: string; fact: (top: number) => Fact | null;
};
const PCT = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const inch = (v: number) => (v < 1 ? String(v).replace(/^0/, "") : String(v));

const SNOW: Kind = {
  noun: "Snow", folder: "snow", amounts: "snowamt", chances: "snowodds", edges: [1, 2, 4, 6, 8, 12, 18, 24, 36],
  thresholds: [
    { value: "1", label: "1 inch", short: "1 Inch", windows: "day" }, { value: "2", label: "2 inches", short: "2 Inches", windows: "all" }, { value: "4", label: "4 inches", short: "4 Inches", windows: "all" },
    { value: "6", label: "6 inches", short: "6 Inches", windows: "all" }, { value: "8", label: "8 inches", short: "8 Inches", windows: "all" }, { value: "12", label: "1 foot", short: "a Foot", windows: "all" },
    { value: "18", label: "18 inches", short: "18 Inches", windows: "all" }, { value: "24", label: "2 feet", short: "2 Feet", windows: "long" }, { value: "30", label: "30 inches", short: "30 Inches", windows: "long" },
  ],
  words: (a, b) => (b ? `${a}-${b}″` : `${a}″+`), none: "Under 1″",
  fact: () => null,
};
const ICE: Kind = {
  noun: "Ice", folder: "ice", amounts: "iceamt", chances: "iceodds", edges: [0.01, 0.1, 0.25, 0.5, 0.75, 1],
  thresholds: [
    { value: "1", label: "Any glaze", short: "Any Ice", windows: "day" }, { value: "10", label: "A tenth of an inch", short: "a Tenth of an Inch of", windows: "all" }, { value: "25", label: "A quarter inch", short: "a Quarter Inch of", windows: "all" },
    { value: "50", label: "Half an inch", short: "Half an Inch of", windows: "all" }, { value: "100", label: "An inch", short: "an Inch of", windows: "long" },
  ],
  words: (a, b) => (b ? `${inch(a)}-${inch(b)}″` : `${inch(a)}″+`), none: "Little or none",
  fact: (top) => (top >= 0.5 ? { tag: "Half an inch", color: "#ff8fb8", text: "can bring down trees and leave power out for days" } : top >= 0.25 ? { tag: "A quarter inch", color: "#ffb0d8", text: "starts to break limbs and pull down power lines" } : { tag: "Even a thin glaze", color: "#a8e4ff", text: "makes roads, steps and bridges dangerous" }),
};
const fits = (k: Kind, v: Values) => {
  const span = String(v.when).split("-")[0], ok = k.thresholds.filter((x) => x.windows === "all" || (x.windows === "day") === (span === "24"));
  return ok.find((x) => x.value === v.amount) ?? ok.reduce((a, b) => (Math.abs(+b.value - +v.amount) < Math.abs(+a.value - +v.amount) ? b : a));
};

/** One file's bands as painted layers; the grid holds the raw band index. */
function bandsOf(stage: Stage, file: File, from: number, edges: number[], steps: Step[]) {
  const bands = file.bands.filter(([v]) => v >= from);
  const areas = bands.map(([v, polygons], level): Area => {
    const i = Math.max(0, edges.findLastIndex((e) => v >= e));
    return { level, polygons, color: steps[i].color, opacity: 0.6 + 0.26 * (i / (edges.length - 1)), raise: 0.1 + 0.9 * (level / Math.max(6, bands.length - 1)), plain: edges === PCT ? v !== 10 && v !== 50 && v !== 90 : ![edges[0], edges[2], edges[4], edges[6]].includes(v) };
  });
  return { values: bands.map(([v]) => v), areas, grid: levelGrid(stage, areas) };
}

type Town = { name: string; low?: number; mid: number; high?: number; pop: number };

/** The color scale along the panel's foot, each step under its own amount. */
function scale(c: Ctx, x: number, y: number, w: number, steps: Step[], top: number) {
  const { g, u, font } = c, n = steps.length, each = w / n;
  g.save();
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  steps.forEach((s, i) => {
    const on = i <= top;
    g.globalAlpha = on ? 1 : 0.36;
    g.fillStyle = s.color;
    if (i === top) { g.shadowColor = vivid(s.color, 0.6); g.shadowBlur = 16 * u; }
    g.beginPath();
    g.roundRect(x + i * each, y, each - 5 * u, 12 * u, 6 * u);
    g.fill();
    g.shadowBlur = 0;
    g.font = `700 ${14 * u}px ${font.mono}`;
    g.fillStyle = on ? "#fff" : TEXT;
    g.fillText(s.label, x + i * each + 2 * u, y + 32 * u, each - 6 * u);
  });
  g.restore();
}

/** Five towns: how likely, or the low, expected and high end on one ruler. */
function board(c: Ctx, b: { x: number; y: number; w: number; h: number }, t: number, o: { head: string; right: string; towns: Town[]; most: number; text: (v: number) => string; paint: (v: number) => string; steps: Step[]; top: number; empty: string; range: boolean; fact: Fact | null }) {
  const { g, u, font } = c, pad = 24 * u, x0 = b.x + pad, y0 = b.y + 52 * u, row = 35 * u, bx = x0 + 236 * u, right = 168 * u, bw = b.w - pad * 2 - 236 * u - right;
  frame(c, b.x, b.y, b.w, b.h, vivid(o.steps[Math.max(0, o.top)].color, 0.55));
  heading(c, b, o.head, o.right);
  g.save();
  g.textBaseline = "middle";
  const at = (v: number) => bx + bw * Math.min(1, v / o.most);
  if (!o.towns.length) {
    g.textAlign = "center";
    g.font = `500 ${23 * u}px ${font.body}`;
    g.fillStyle = TEXT;
    g.fillText(o.empty, b.x + b.w / 2, y0 + 78 * u, b.w - pad * 2);
  }
  o.towns.forEach((m, i) => {
    const y = y0 + i * row + row / 2, k = ease((t - 1 - i * 0.12) / 0.9);
    g.globalAlpha = ease((t - 0.8 - i * 0.12) / 0.5);
    g.textAlign = "left";
    g.font = `800 ${25 * u}px ${font.display}`;
    g.fillStyle = "#fff";
    g.fillText(m.name, x0, y, 226 * u);
    g.fillStyle = "rgba(255,255,255,0.07)";
    g.beginPath();
    g.roundRect(bx, y - 11 * u, bw, 22 * u, 11 * u);
    g.fill();
    const from = o.range ? at(m.low ?? 0) : bx, to = Math.max(from + 22 * u, at(o.range ? (m.high ?? m.mid) : m.mid)), end = from + (to - from) * k, fill = g.createLinearGradient(from, 0, to, 0);
    fill.addColorStop(0, alpha(o.paint(o.range ? (m.low ?? 0) : m.mid * 0.4), o.range ? 0.75 : 0.35));
    fill.addColorStop(1, o.paint(o.range ? (m.high ?? m.mid) : m.mid));
    g.save();
    g.beginPath();
    g.roundRect(bx, y - 11 * u, bw, 22 * u, 11 * u);
    g.clip();
    g.fillStyle = fill;
    g.shadowColor = o.paint(m.mid);
    g.shadowBlur = 14 * u;
    g.beginPath();
    g.roundRect(from, y - 11 * u, Math.max(0, end - from), 22 * u, 11 * u);
    g.fill();
    g.restore();
    if (o.range && m.mid > 0) {
      g.fillStyle = "#fff";
      g.shadowColor = "#000";
      g.shadowBlur = 6 * u;
      g.beginPath();
      g.roundRect(Math.min(bx + bw - 7 * u, at(m.mid)) - 3 * u, y - 15 * u, 6 * u, 30 * u, 3 * u);
      g.fill();
      g.shadowBlur = 0;
    }
    g.textAlign = "right";
    g.font = `800 ${27 * u}px ${font.display}`;
    g.fillStyle = vivid(o.paint(m.mid), 0.62);
    g.fillText(o.text(m.mid), b.x + b.w - pad, y, right - 14 * u);
  });
  g.restore();
  const foot = y0 + 5 * row + 12 * u;
  scale(c, x0, foot, b.w - pad * 2, o.steps, o.top);
  if (o.fact) facts(c, x0, foot + 62 * u, b.w - pad * 2, t - 2.2, [o.fact]);
}

function chances(k: Kind, look: { show: string; when: string; amount: string }): Studio {
  return {
    area: LOWER_48,
    seconds,
    options: [
      { key: "show", label: "Show", kind: "choice", choices: [{ value: "chance", label: "Chance" }, { value: "q50", label: "Expected amount" }, { value: "q90", label: "High-end amount" }, { value: "q10", label: "Low-end amount" }], value: look.show, hint: "High end is the amount with only a 1 in 10 chance of being beaten. Low end has a 9 in 10 chance." },
      { key: "amount", label: `Chance of at least`, kind: "choice", choices: k.thresholds.map(({ value, label }) => ({ value, label })), value: look.amount, when: (v) => v.show === "chance" },
      { key: "when", label: "Time", kind: "choice", choices: WINDOWS, value: look.when },
      { key: "towns", label: "Towns in the panel", kind: "choice", choices: [{ value: "big", label: "Biggest" }, { value: "most", label: k === SNOW ? "Snowiest" : "Iciest" }], value: "big" },
      ...LOOK,
    ],
    async gather(ask, progress) {
      const v = ask.values, when = String(v.when), chance = v.show === "chance", need = fits(k, v), miss = "WPC's winter forecast";
      const read = (name: string) => getJson<File>(`${DATA}/${k.folder}/${name}-${when}.json`, miss, 20);
      const loading = Promise.all(chance ? [read(`p${need.value}`)] : [read(String(v.show)), ...["q10", "q50", "q90"].map(read)]), meta = getJson<{ made: number }>(`${DATA}/meta.json`, miss, 20);
      loading.catch(() => {});
      meta.catch(() => {});
      const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, k === ICE ? 326 : 288), detail: ask.detail }, progress);
      progress("Reading the winter forecast", 0.9);
      const [files, { made }] = await Promise.all([loading, meta]);
      const edges = chance ? PCT : k.edges, steps = stepsOf(chance ? k.chances : k.amounts, ask.colors), low = edges[0];
      const [main, ...ends] = files.map((f) => bandsOf(stage, f, low, edges, steps));
      const painted = paintAreas(stage, main.areas);
      let topBand = -1;
      main.grid.forEach((l, i) => { if (stage.mask[i] > 127 && l > topBand) topBand = l; });
      const step = (x: number) => edges.findLastIndex((e) => x >= e), paint = (x: number) => steps[Math.max(0, step(x))].color, top = topBand < 0 ? -1 : step(main.values[topBand]);
      // Amounts read as WPC's own bands, so nothing looks more exact than it is.
      const ALL = k === SNOW ? [1, 2, 4, 6, 8, 10, 12, 15, 18, 21, 24, 27, 30, 33, 36, 42, 48, 60, 72] : [0.01, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2];
      const text = (x: number) => (chance ? (x >= 95 ? "Over 95%" : x ? `${x}%+` : "Under 10%") : x ? k.words(x, ALL.find((a) => a > x)) : k.none);
      const value = (g: { grid: Int8Array; values: number[] }, u: number, w: number) => { const l = levelAt(stage, g.grid, u, w); return l < 0 ? 0 : g.values[l]; };
      const seen = new Set<string>();
      const all = stage.cities.flatMap(([name, , lon, lat, pop]): Town[] => {
        const [u, w] = toBox(stage.box, lon, lat);
        if (u < 0 || w < 0 || u >= 1 || w >= 1 || seen.has(name) || stage.mask[Math.floor(w * stage.rows) * stage.cols + Math.floor(u * stage.cols)] <= 127) return [];
        seen.add(name);
        const mid = value(ends[1] ?? main, u, w), high = ends[2] && value(ends[2], u, w);
        return mid || high ? [{ name, pop, mid, low: ends[0] && value(ends[0], u, w), high }] : [];
      });
      const by = (m: Town) => (chance ? m.mid : v.show === "q90" ? (m.high ?? 0) : v.show === "q10" ? (m.low ?? 0) : m.mid);
      const pool = v.towns === "big" ? all.sort((a, b) => b.pop - a.pop) : all.sort((a, b) => by(b) - by(a) || b.pop - a.pop), towns = pool.slice(0, 5).sort((a, b) => by(b) - by(a));
      const most = chance ? 100 : Math.max(...towns.map((m) => ALL.find((a) => a > (m.high ?? m.mid)) ?? m.high ?? 1), k === SNOW ? 6 : 0.25);
      const [a, b] = files[0].valid.split(" - ").map(stamp), stale = b < Date.now(), old = Date.now() - made > 20 * 3_600_000;
      const span = a ? `${clock(a)} to ${clock(b)} ${zone()}` : "", dayWord = when.startsWith("24") ? "One day" : when.startsWith("48") ? "Two days" : "Three days";
      const heart = topBand >= 0 ? heartOf(stage, main.grid, topBand) : null;
      const title = chance ? (k === ICE ? `Chance of ${need.short} Ice` : `Chance of ${need.short} of Snow`).replace("Ice Ice", "Ice") : `${v.show === "q90" ? "High-End" : v.show === "q10" ? "Low-End" : "Expected"} ${k.noun}`;
      return {
        title,
        sub: `${chance ? "" : v.show === "q90" ? "Only a 1 in 10 chance of more · " : v.show === "q10" ? "A 9 in 10 chance of at least this · " : ""}${span}`,
        notes: [
          stale ? "This forecast period is already over. Wait for the next update before posting." : old ? "The newest file is over 20 hours old. Check before posting." : "",
          top < 0 ? `No ${k.noun.toLowerCase()} shows up on this map for this time, and the page says so.` : "",
          chance && need.value !== v.amount ? `WPC doesn't publish that amount for this length of time, so this shows ${need.label.toLowerCase()}.` : "", backup(stage),
        ].filter(Boolean),
        film: (o) => mapFilm({
          ...o, stage, scene: drapeAreas(stage, painted, v), top: Math.max(0, topBand), labels: 8,
          kick: `Weather Prediction Center · ${dayWord}`, source: `NOAA WPC · Updated ${clock(made)} ${zone()}`,
          places: townsOver(stage, (u, w) => step(value(main, u, w)), () => "#fff", 0).flatMap((p): Place[] => {
            const x = value(main, p.u, p.v);
            return x ? [{ ...p, color: vivid(paint(x), 0.55), value: chance ? `${x}%` : text(x) }] : [];
          }),
          flags: heart && topBand > 0 && (chance ? main.values[topBand] >= 30 : true) ? [{ u: heart[0], v: heart[1], value: chance ? `${main.values[topBand]}%` : text(main.values[topBand]), words: chance ? "highest chance" : "highest amount", color: steps[top].color, size: 44 }] : [],
          panel: (c, box, t) => board(c, box, t, {
            head: chance ? `Chance of ${need.label.toLowerCase()} or more` : `Low end to high end · mark is expected`, right: chance ? dayWord : "Inches",
            towns, most, text: (x) => text(x), paint, steps, top, range: !chance, fact: k === ICE && top >= 0 ? k.fact(chance ? +need.value / 100 : main.values[topBand]) : null,
            empty: top < 0 ? `No ${chance ? "chance of 10% or higher" : k.noun.toLowerCase()} on this map for this time` : "Bigger towns on this map stay clear of it",
          }),
        }),
      };
    },
  };
}
export const snowChance = chances(SNOW, { show: "chance", when: "72-72", amount: "4" });
export const iceForecast = chances(ICE, { show: "q50", when: "72-72", amount: "10" });

const WSSI = "https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/wpc_wssi/MapServer/";
const IMPACT = ["WINTER WEATHER AREA", "MINOR", "MODERATE", "MAJOR", "EXTREME"];
const PARTS = [{ id: 1, name: "Overall" }, { id: 6, name: "Snow amount" }, { id: 16, name: "Ice" }, { id: 24, name: "Blowing snow" }, { id: 11, name: "Heavy, wet snow" }];
type Wssi = { features: { properties: { impact: string; start_time: string; end_time: string; issue_time: string }; geometry: Geometry }[]; exceededTransferLimit?: boolean; properties?: { exceededTransferLimit?: boolean } };
/** "18Z 2026/12/31" as a time. */
const wssiTime = (s: string) => { const m = /(\d+)Z (\d+)\/(\d+)\/(\d+)/.exec(s); return m ? Date.UTC(+m[2], +m[3] - 1, +m[4], +m[1]) : NaN; };

async function readImpact(layer: number) {
  const who = "The winter severity index", { count } = await getJson<{ count: number }>(`${WSSI}${layer}/query?where=1%3D1&returnCountOnly=true&f=json`, who, 10);
  // The service hands out 2,000 shapes at a time.
  const pages = await Promise.all(Array.from({ length: Math.min(12, Math.ceil(count / 2000)) }, (_, i) =>
    getJson<Wssi>(`${WSSI}${layer}/query?where=1%3D1&outFields=impact,start_time,end_time,issue_time&orderByFields=objectid&resultOffset=${i * 2000}&resultRecordCount=2000&maxAllowableOffset=0.012&geometryPrecision=3&f=geojson`, who, 10)));
  return pages.flatMap((p) => p.features ?? []);
}

export const winterImpact: Studio = {
  area: LOWER_48,
  seconds,
  options: [
    { key: "day", label: "Time", kind: "choice", choices: [{ value: "0", label: "Day 1" }, { value: "1", label: "Day 2" }, { value: "2", label: "Day 3" }, { value: "3", label: "All three days" }], value: "3" },
    { key: "part", label: "Impact from", kind: "choice", choices: PARTS.map((p) => ({ value: String(p.id), label: p.name })), value: "1" },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const v = ask.values, day = Number(v.day), part = PARTS.find((p) => String(p.id) === v.part) ?? PARTS[0], loading = readImpact(part.id + day);
    loading.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 296), detail: ask.detail }, progress);
    progress("Reading the winter severity index", 0.9);
    const steps = stepsOf("wssi", ask.colors);
    const areasOf = (list: Wssi["features"]) => IMPACT.flatMap((name, level): Area[] => {
      const polygons = list.filter((f) => f.properties.impact?.toUpperCase() === name).flatMap((f) => polygonsOf(f.geometry));
      return polygons.length ? [{ level, polygons, color: steps[level].color, opacity: level ? 0.78 : 0.34, raise: 0.06 + 0.235 * level, plain: true }] : [];
    });
    const highest = (grid: Int8Array) => grid.reduce((n, l, i) => (stage.mask[i] > 127 && l > n ? l : n), -1);
    // Every ingredient is checked over the same area, so the page can say what is behind the impact.
    const others = Promise.all(PARTS.slice(1).map(async (p) => ({ name: p.name, top: highest(levelGrid(stage, areasOf(p === part ? await loading : await readImpact(p.id + day)))) })));
    const [list, driving] = await Promise.all([loading, others.catch(() => [])]);
    const areas = areasOf(list), painted = paintAreas(stage, areas), grid = levelGrid(stage, areas), top = highest(grid), info = list[0]?.properties;
    const start = info ? wssiTime(info.start_time) : NaN, end = info ? wssiTime(info.end_time) : NaN, issued = info ? wssiTime(info.issue_time) : NaN;
    const on = new Set<number>();
    grid.forEach((l, i) => { if (l >= 0 && stage.mask[i] > 127) on.add(l); });
    const named = new Set<string>();
    const exact = (l: number) => {
      const all = statesIn(stage, grid.map((x) => (x === l ? 1 : -1)), 1), fresh = all.filter((n) => !named.has(n));
      fresh.forEach((n) => named.add(n));
      return (fresh.length ? fresh : all).join(", ") || "A small area";
    };
    const lines = [...on].filter((l) => l > 0).sort((a, b) => b - a).slice(0, 2).map((l): Fact => ({ tag: steps[l].label, color: vivid(steps[l].color, 0.55), text: exact(l) }));
    if (!lines.length) lines.push(top === 0 ? { tag: "Below minor", color: vivid(steps[0].color, 0.6), text: "Wintry weather, but little trouble expected from it" } : { tag: "Quiet", color: "#8fe3b0", text: "No winter impacts are drawn on this map" });
    const spot = top > 1 ? heartOf(stage, grid, top) : null;
    return {
      title: part === PARTS[0] ? "Winter Storm Impacts" : `${part.name} Impacts`,
      sub: start ? `${day === 3 ? "Next three days" : `Day ${day + 1}`}, ${clock(start)} to ${clock(end)} ${zone()}` : "Next three days",
      notes: [end < Date.now() ? "This forecast period is already over. Check before posting." : Date.now() - issued > 18 * 3_600_000 ? `This index was issued ${clock(issued)}. Check for a newer one before posting.` : "", top < 1 ? "No impacts of minor or higher are on this map, and the page says so." : "", backup(stage)].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, v), top: Math.max(0, top), labels: 8,
        kick: "NWS winter storm severity index", source: issued ? `NOAA WPC · Issued ${clock(issued)} ${zone()}` : "NOAA WPC",
        places: townsOver(stage, (u, w) => levelAt(stage, grid, u, w), (l) => vivid(steps[l].color, 0.55), 12),
        flags: spot ? [{ u: spot[0], v: spot[1], value: steps[top].label.toUpperCase(), words: "highest impact", size: 34, color: steps[top].color }] : [],
        panel(c, b, t) {
          ladder(c, b, t, { head: "How much trouble it brings", right: top < 0 ? "" : `HIGHEST: ${steps[top].label.toUpperCase()}`, steps, on, top, lines });
          const { g, u, font } = c, y = b.y + 236 * u, w = (b.w - 48 * u) / 4;
          g.save();
          g.strokeStyle = "rgba(255,255,255,0.12)";
          g.lineWidth = u;
          g.beginPath();
          g.moveTo(b.x + 24 * u, y - 14 * u);
          g.lineTo(b.x + b.w - 24 * u, y - 14 * u);
          g.stroke();
          g.textAlign = "left";
          g.textBaseline = "alphabetic";
          driving.forEach((d, i) => {
            const x = b.x + 24 * u + i * w, color = d.top < 0 ? "#7d89a8" : vivid(steps[d.top].color, 0.55);
            g.globalAlpha = ease((t - 2 - i * 0.12) / 0.6);
            g.font = `500 ${16 * u}px ${font.body}`;
            g.fillStyle = alpha(TEXT, 0.8);
            g.fillText(d.name, x, y + 8 * u, w - 16 * u);
            g.font = `800 ${23 * u}px ${font.display}`;
            g.fillStyle = color;
            g.fillText(d.top < 0 ? "None" : d.top === 0 ? "Below minor" : steps[d.top].label, x, y + 36 * u, w - 16 * u);
            for (let j = 1; j < 5; j++) {
              g.fillStyle = j <= d.top ? steps[j].color : "rgba(255,255,255,0.12)";
              g.beginPath();
              g.roundRect(x + (w - 90 * u) + (j - 1) * 17 * u, y + (28 - j * 5) * u, 12 * u, (9 + j * 5) * u * clamp((t - 2) / 0.8), 3 * u);
              g.fill();
            }
          });
          g.restore();
        },
      }),
    };
  },
};
