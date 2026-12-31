/** Live severe weather, straight from the National Weather Service and the Iowa Environmental Mesonet. */
import { pick, type Colors } from "@/lib/colors/pick";
import { getJson } from "./fetch";
import { polygonsOf, type Area, type Geometry } from "./maps/areas";
import { toBox } from "./geo";
import type { Line } from "./scene3d";
import type { Stage } from "./stage";

export type Group = "warnings" | "watches" | "advisories" | "statements";
type Kind = [event: string, color: string, rank: number];
/** Land alerts by how urgent they are, in the colors the Weather Center's map uses. */
const KINDS: Record<Group, Kind[]> = {
  warnings: [
    ["Tornado Warning", "#7d80e0", 1], ["Extreme Wind Warning", "#ff8c00", 2], ["Hurricane Warning", "#dc143c", 2], ["Storm Surge Warning", "#b524f7", 3], ["Flash Flood Warning", "#00a860", 3],
    ["Severe Thunderstorm Warning", "#ffa500", 4], ["Tropical Storm Warning", "#d23a3a", 4], ["Blizzard Warning", "#ff006f", 6], ["Ice Storm Warning", "#b03ab0", 6], ["Winter Storm Warning", "#d65076", 7],
    ["Lake Effect Snow Warning", "#13a5a5", 7], ["Flood Warning", "#39a845", 8], ["High Wind Warning", "#daa520", 9], ["Extreme Heat Warning", "#d62a92", 9], ["Dust Storm Warning", "#ffe4c4", 10], ["Red Flag Warning", "#fa2a55", 11],
    ["Extreme Cold Warning", "#4d6bff", 11], ["Freeze Warning", "#0a9aa9", 12], ["Coastal Flood Warning", "#3aa83a", 12], ["Lakeshore Flood Warning", "#3aa83a", 12], ["Avalanche Warning", "#9aa3b2", 13],
  ],
  watches: [
    ["Tornado Watch", "#ffff00", 14], ["Severe Thunderstorm Watch", "#db7093", 15], ["Hurricane Watch", "#ff00ff", 15], ["Tropical Storm Watch", "#f08080", 16], ["Storm Surge Watch", "#db7ff7", 16], ["Flood Watch", "#9bbea9", 17],
    ["Winter Storm Watch", "#f7cac9", 17], ["High Wind Watch", "#c8dde0", 18], ["Fire Weather Watch", "#ffdead", 18], ["Extreme Heat Watch", "#c24a4a", 18], ["Extreme Cold Watch", "#7f9bff", 18], ["Freeze Watch", "#00ffff", 19], ["Coastal Flood Watch", "#66cdaa", 19],
  ],
  advisories: [
    ["Winter Weather Advisory", "#b565a7", 20], ["Flood Advisory", "#7fbb9e", 21], ["Wind Advisory", "#c9b28a", 22], ["Heat Advisory", "#ff7f50", 22], ["Dense Fog Advisory", "#8a9bab", 23], ["Cold Weather Advisory", "#b8e3f5", 23], ["Frost Advisory", "#c9f0ed", 24],
    ["Coastal Flood Advisory", "#b5d99c", 24], ["Lakeshore Flood Advisory", "#b5d99c", 24], ["Blowing Dust Advisory", "#d8cf8c", 24], ["Dense Smoke Advisory", "#f0e68c", 24], ["Air Quality Alert", "#7d74d6", 25],
  ],
  statements: [["Special Weather Statement", "#ba69a1", 26]],
};
export const GROUPS: { value: Group; label: string }[] = [{ value: "warnings", label: "Warnings" }, { value: "watches", label: "Watches" }, { value: "advisories", label: "Advisories" }, { value: "statements", label: "Statements" }];
export const EVENTS = (Object.keys(KINDS) as Group[]).flatMap((group) => KINDS[group].map(([event, color, rank], i) => ({ event, color, rank, group, key: `al${group.slice(0, 4)}.${i}` })));
const KNOWN = new Map(EVENTS.map((e) => [e.event, e]));

export type Alert = { id: string; states: string[]; polygons: Line[][] };
export type AlertType = { event: string; group: Group; color: string; rank: number; count: number; alerts: Alert[] };
export type Alerts = { types: AlertType[]; filed: number };

const WWA = "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1/query";
const SIG: Record<Group, string> = { warnings: "sig='W' OR prod_type='Avalanche Warning'", watches: "sig='A'", advisories: "sig='Y' OR prod_type='Air Quality Alert'", statements: "prod_type='Special Weather Statement'" };
const MARINE = "('SC','GL','SR','HF','SE','UP','BW','MA','SU','RP','BH','LO','MF')";
type Official = { updated?: string; features?: { properties: { id: string; event: string; geocode?: { UGC?: string[] } }; geometry: Geometry | null }[] };
type Shapes = { features?: { properties: { cap_id: string }; geometry: Geometry }[] };

/**
 * One entry per kind of alert, the most urgent first. The official alert list decides what is in
 * effect and where; the map service only lends the county and zone shapes. That service answers
 * "nothing" for a moment each time it reloads, so shapes missing for listed alerts mean "try again",
 * never "all clear".
 */
export async function loadAlerts(groups: Group[], colors?: Colors): Promise<Alerts> {
  const busy = "The National Weather Service is reloading its alert map. Try again in a minute.";
  const shapesOf = async (minutes: number) => (await Promise.all(groups.map((g) => {
    const where = g === "statements" ? SIG[g] : `(${SIG[g]}) AND phenom NOT IN ${MARINE}`;
    const q = new URLSearchParams({ where, outFields: "cap_id", returnGeometry: "true", maxAllowableOffset: "0.02", geometryPrecision: "3", f: "geojson" });
    return getJson<Shapes>(`${WWA}?${q}`, "The National Weather Service", minutes);
  }))).flatMap((s) => s.features ?? []);
  const read = async (minutes: number) => {
    const [official, shapes] = await Promise.all([getJson<Official>("https://api.weather.gov/alerts/active?status=actual&region_type=land", "The National Weather Service", minutes), shapesOf(minutes)]);
    if (!official.features) throw new Error(busy);
    const byId = new Map<string, Line[][]>(), types = new Map<string, AlertType>();
    for (const f of shapes) byId.set(f.properties.cap_id, [...(byId.get(f.properties.cap_id) ?? []), ...polygonsOf(f.geometry)]);
    let listed = 0, drawn = 0;
    for (const { properties: p, geometry } of official.features) {
      const known = KNOWN.get(p.event);
      if (!known || !groups.includes(known.group)) continue;
      // Storm and river warnings carry their own shape; county and zone alerts use the map service's.
      const polygons = geometry ? polygonsOf(geometry) : byId.get(p.id) ?? [];
      listed++;
      if (polygons.length) drawn++;
      const type = types.get(known.event) ?? { event: known.event, group: known.group, color: pick(colors, known.key, known.color), rank: known.rank, count: 0, alerts: [] };
      type.alerts.push({ id: p.id, states: [...new Set((p.geocode?.UGC ?? []).map((u) => u.slice(0, 2)))], polygons });
      type.count++;
      types.set(known.event, type);
    }
    return { listed, drawn, live: { filed: Date.parse(official.updated ?? "") || Date.now(), types: [...types.values()].sort((a, b) => a.rank - b.rank || b.count - a.count) } };
  };
  for (let tries = 0; ; tries++) {
    const { listed, drawn, live } = await read(tries ? 0 : 1);
    // A few alerts can be seconds newer than their shapes; more than that is a reload.
    if (drawn >= listed * 0.95 || listed - drawn <= 1) return live;
    if (tries === 3) throw new Error(busy);
    await new Promise((ok) => setTimeout(ok, 4000));
  }
}

/** Keeps the alerts over the map's area, and names the states they are in. */
export function onMap(stage: Stage, types: AlertType[]) {
  const { selection } = stage, codes = new Set<string>();
  const kept = types.map((t) => {
    const alerts = t.alerts.filter((a) => (selection.kind === "states" ? a.states.some((x) => selection.states.includes(x)) : a.polygons.some((p) => p[0].some(([lon, lat]) => onMask(stage, lon, lat)))));
    for (const a of alerts) for (const x of a.states) if (selection.kind !== "states" || selection.states.includes(x)) codes.add(x);
    return { ...t, alerts, count: alerts.length };
  });
  return { types: kept.filter((t) => t.count), states: stage.states.filter((s) => codes.has(s.id)).map((s) => s.name).sort() };
}
export function onMask(stage: Stage, lon: number, lat: number, least = 127) {
  const [u, v] = toBox(stage.box, lon, lat);
  return u >= 0 && u < 1 && v >= 0 && v < 1 && stage.mask[Math.floor(v * stage.rows) * stage.cols + Math.floor(u * stage.cols)] > least;
}

/** Storm-sized warnings keep their own shapes; county and zone alerts are merged into one outline. */
const OWN_SHAPE = /Tornado Warning|Severe Thunderstorm Warning|Flash Flood Warning|Extreme Wind|Dust Storm/;
export function alertAreas(stage: Stage, types: AlertType[], from = 0): Area[] {
  // Small shapes on a wide map would stand up like needles, so height follows how big they look.
  const size = (t: AlertType) => {
    const spans = t.alerts.flatMap((a) => a.polygons).map((p) => {
      const lon = p[0].map((q) => q[0]), a = toBox(stage.box, Math.min(...lon), 40)[0], b = toBox(stage.box, Math.max(...lon), 40)[0];
      return b - a;
    }).sort((a, b) => a - b);
    return Math.min(1, Math.max(0.22, (spans[spans.length >> 1] ?? 1) / 0.045));
  };
  // The most urgent goes on last, so it is never covered.
  return [...types].sort((a, b) => b.rank - a.rank || a.count - b.count).map((t, i) => {
    const heft = t.group === "warnings" ? 0.62 + 0.38 * Math.max(0, 1 - (t.rank - 1) / 12) : t.group === "watches" ? 0.38 : 0.2;
    return { level: from + i, polygons: t.alerts.flatMap((a) => a.polygons), color: t.color, opacity: t.group === "warnings" ? 0.74 : t.group === "watches" ? 0.52 : 0.46, raise: heft * size(t), merge: !OWN_SHAPE.test(t.event) };
  });
}

export type ReportKind = "tornado" | "funnel" | "hail" | "wind" | "flood" | "snow";
export type Report = { kind: ReportKind; mag: string; city: string; st: string; lat: number; lon: number; time: number };
export const REPORTS: Record<ReportKind, { label: string; color: string; key: string }> = {
  tornado: { label: "Tornado", color: "#ff4d4d", key: "rep.0" }, funnel: { label: "Funnel cloud", color: "#f97316", key: "rep.1" }, hail: { label: "Hail", color: "#5ee38f", key: "rep.2" },
  wind: { label: "Wind", color: "#c084fc", key: "rep.3" }, flood: { label: "Flooding", color: "#38bdf8", key: "rep.4" }, snow: { label: "Snow and ice", color: "#dbe4ff", key: "rep.5" },
};
export const reportColor = (k: ReportKind, colors?: Colors) => pick(colors, REPORTS[k].key, REPORTS[k].color);
const classify = (text: string): ReportKind | null => {
  const t = text.toUpperCase();
  return /TORNADO|WATER ?SPOUT|LANDSPOUT/.test(t) ? "tornado" : t.includes("FUNNEL") ? "funnel" : t.includes("HAIL") ? "hail" : /WND|WIND/.test(t) ? "wind" : t.includes("FLOOD") ? "flood" : /SNOW|SLEET|FREEZING|ICE|BLIZZARD/.test(t) ? "snow" : null;
};

/** What people on the ground reported, newest first. */
export async function loadReports(hours: number): Promise<Report[]> {
  type Lsr = { features: { properties: { typetext: string; magnitude: string | null; magf: number | null; unit: string | null; city: string; st: string; lat: number; lon: number; valid: string } }[] };
  const { features } = await getJson<Lsr>(`https://iem.weather.im/geojson/lsr.geojson?inc_ap=no&hours=${hours}`, "The storm report service", 3);
  return features.flatMap(({ properties: p }) => {
    const kind = classify(p.typetext), size = Number(p.magf);
    if (!kind) return [];
    const unit = (p.unit ?? "").toUpperCase(), mag = !size ? "" : unit === "MPH" ? `${Math.round(size)} mph` : unit.startsWith("INCH") ? `${size}"` : "";
    return [{ kind, mag, city: p.city, st: p.st, lat: p.lat, lon: p.lon, time: Date.parse(p.valid) }];
  }).sort((a, b) => b.time - a.time);
}

/** Mesoscale discussions in effect; the service posts one empty placeholder when there are none. */
export async function loadDiscussions() {
  type Md = { features?: { properties: { name: string; popupinfo?: string | null }; geometry: Geometry }[] };
  const { features } = await getJson<Md>("https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/spc_mesoscale_discussion/MapServer/0/query?where=1%3D1&outFields=*&f=geojson", "The Storm Prediction Center", 3);
  if (!features) throw new Error("The mesoscale discussions aren't available right now. Try again in a minute.");
  return features.filter((f) => f.properties.name !== "NoArea").map((f) => ({ name: f.properties.name, polygons: polygonsOf(f.geometry) }));
}
