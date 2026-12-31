/** Every storm the national radars are tracking, now or at any past moment, with where each one is headed. */
import type { Colors } from "@/lib/colors/pick";
import { clamp } from "./broadcast";
import { getJson } from "./fetch";
import { paintEcho, radarEcho, radarPast } from "./radar";
import type { Frame } from "./maps/scene";
import type { City } from "./places";
import { milesApart } from "./scans";
import type { Stage } from "./stage";

type Raw = { features?: { geometry: { coordinates: [number, number] }; properties: { nexrad: string; storm_id: string; range: number; tvs: string; meso: string; posh: number; max_size: number; vil: number; max_dbz: number; top: number; drct: number; sknt: number; valid: string } }[] };
export type Cell = {
  id: string; radar: string; lat: number; lon: number; ms: number;
  /** The radar found a tornado-like spin; how strong the storm's own turning is, 0 for none. */
  tvs: boolean; spin: number;
  /** Inches of hail, thousands of feet, dBZ, and kilograms of water over each square meter. */
  hail: number; top: number; dbz: number; vil: number;
  /** Degrees it is headed toward, and miles an hour. 0 mph means the radar has no motion yet. */
  toward: number; mph: number;
  score: number;
};
const RAD = Math.PI / 180;
/** The spot some miles away on a compass heading. */
export function onward(lat: number, lon: number, toward: number, miles: number): [lon: number, lat: number] {
  const d = miles / 3958.8, a = toward * RAD, p = lat * RAD, q = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(a));
  return [lon + Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(q)) / RAD, q / RAD];
}
const heading = (a: number, b: number, c: number, d: number) => (Math.atan2(Math.sin((d - b) * RAD) * Math.cos(c * RAD), Math.cos(a * RAD) * Math.sin(c * RAD) - Math.sin(a * RAD) * Math.cos(c * RAD) * Math.cos((d - b) * RAD)) / RAD + 360) % 360;
const POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"], SHORT = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const compass = (deg: number) => POINTS[Math.round(deg / 45) % 8];
export const compassShort = (deg: number) => SHORT[Math.round(deg / 45) % 8];

/** Our own 0 to 100 sum of what the radar sees; not an official scale. */
const scoreOf = (c: Omit<Cell, "score">) => Math.round(Math.min(100, (c.tvs ? 34 : 0) + (c.spin ? 10 + Math.min(16, c.spin * 1.4) : 0) + Math.min(20, c.hail * 10) + Math.min(12, c.vil / 5) + 10 * clamp((c.dbz - 45) / 22) + 8 * clamp((c.top - 20) / 35)));

export async function loadCells(at?: number): Promise<{ cells: Cell[]; ms: number }> {
  const raw = await getJson<Raw>(`https://iem.weather.im/geojson/nexrad_attr.geojson${at ? `?valid=${new Date(at).toISOString().slice(0, 19)}Z` : ""}`, "The radar storm list", at ? 600 : 2), now = at ?? Date.now();
  const all = (raw.features ?? []).map(({ geometry: { coordinates: [lon, lat] }, properties: p }) => ({
    id: `${p.nexrad} ${p.storm_id}`, radar: p.nexrad, lat, lon, ms: Date.parse(p.valid), range: p.range, tvs: p.tvs === "TVS", spin: parseInt(p.meso) || 0,
    hail: p.max_size, top: p.top, dbz: p.max_dbz, vil: p.vil, toward: (p.drct + 180) % 360, mph: p.sknt * 1.151,
  })).filter((c) => Math.abs(now - c.ms) < 25 * 60_000 && c.dbz >= 40).sort((a, b) => a.range - b.range);
  // Neighboring radars list the same storm. The closest one places it best; the farther ones see its top better.
  const cells: Omit<Cell, "score">[] = [];
  for (const { id, radar, lat, lon, ms, tvs, spin, hail, top, dbz, vil, toward, mph } of all) {
    const c = { id, radar, lat, lon, ms, tvs, spin, hail, top, dbz, vil, toward, mph };
    const same = cells.find((k) => k.radar !== c.radar && Math.abs(k.lat - c.lat) < 0.25 && milesApart(k.lat, k.lon, c.lat, c.lon) < 9);
    if (!same) { cells.push(c); continue; }
    same.top = Math.max(same.top, c.top);
    same.vil = Math.max(same.vil, c.vil);
    same.hail = Math.max(same.hail, c.hail);
    if (same.mph < 5 && c.mph >= 5) { same.mph = c.mph; same.toward = c.toward; }
  }
  return { cells: cells.map((c) => ({ ...c, score: scoreOf(c) })).sort((a, b) => b.score - a.score || b.dbz - a.dbz), ms: Math.max(0, ...cells.map((c) => c.ms)) };
}

/** "Blair, NE" or "6 miles south of Blair, NE". */
export function whereIs(towns: City[], lat: number, lon: number, short = false) {
  let best: City | null = null, least = Infinity;
  for (const c of towns) {
    if (Math.abs(c[3] - lat) > 0.7 || Math.abs(c[2] - lon) > 0.9) continue;
    // A bigger town a little farther off is a better landmark than a hamlet.
    const d = milesApart(lat, lon, c[3], c[2]), cost = d - Math.log10(Math.max(100, c[4])) * 2.2;
    if (cost < least) { least = cost; best = c; }
  }
  if (!best) return "Open country";
  const d = Math.round(milesApart(lat, lon, best[3], best[2])), way = heading(best[3], best[2], lat, lon), name = `${best[0]}, ${best[1]}`;
  return d < 3 ? name : short ? `${d} mi ${compassShort(way)} of ${name}` : `${d} miles ${compass(way)} of ${name}`;
}

export type Stop = { name: string; st: string; lat: number; lon: number; pop: number; miles: number; off: number; ms: number };
/** When the storm comes closest to each town along its way, in a straight line at today's speed. */
export function arrivals(c: Cell, towns: City[], minutes: number, only?: string[]): Stop[] {
  if (c.mph < 5) return [];
  const far = (c.mph * minutes) / 60, out: Stop[] = [];
  for (const [name, st, lon, lat, pop] of towns) {
    if (Math.abs(lat - c.lat) > far / 60 + 0.4 || Math.abs(lon - c.lon) > far / 45 + 0.5) continue;
    const d = milesApart(c.lat, c.lon, lat, lon), a = (heading(c.lat, c.lon, lat, lon) - c.toward) * RAD, along = d * Math.cos(a), off = Math.abs(d * Math.sin(a)), key = `${name}, ${st}`;
    if (only?.length ? !only.includes(key) || along < -2 : along < 1.5 || along > far || off > 3 + along * 0.13) continue;
    out.push({ name, st, lat, lon, pop, miles: Math.max(0, along), off, ms: c.ms + (Math.max(0, along) / c.mph) * 3_600_000 });
  }
  return out.sort((a, b) => a.miles - b.miles);
}
/** The towns worth naming: the biggest in each stretch of the path. */
export function best(stops: Stop[], most: number) {
  if (stops.length <= most) return stops;
  const last = stops[stops.length - 1].miles || 1, bins = Array.from({ length: most }, (): Stop | null => null);
  for (const s of stops) { const i = Math.min(most - 1, Math.floor((s.miles / last) * most)); if (!bins[i] || s.pop > bins[i]!.pop) bins[i] = s; }
  const left = stops.filter((s) => !bins.includes(s)).sort((a, b) => b.pop - a.pop);
  return bins.map((b) => b ?? left.shift()!).filter(Boolean).sort((a, b) => a.miles - b.miles);
}

/** The radar at that moment, raised by strength. Null when no picture came. */
export async function radarDrape(stage: Stage, at: number | undefined, colors: Colors | undefined, width = 1300): Promise<{ frame: Frame; cols: number; rows: number } | null> {
  const e = await (at ? radarPast(stage.box, stage.depth, at) : radarEcho(stage.box, stage.depth)).catch(() => null), cols = 320, rows = Math.round(cols * stage.depth), height = new Uint8Array(cols * rows);
  if (!e) return null;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) height[y * cols + x] = clamp((e.dbz[Math.floor(((y + 0.5) / rows) * e.h) * e.w + Math.floor(((x + 0.5) / cols) * e.w)] - 14) / 58) * 255;
  return { frame: { color: paintEcho(e, width, Math.round(width * stage.depth), colors, undefined, 14), height }, cols, rows };
}
