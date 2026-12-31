/** One live warning at a time: its shape, threats, storm motion and clock, straight from the National Weather Service. */
import { getJson } from "./fetch";
import type { Colors } from "@/lib/colors/pick";
import { pick } from "@/lib/colors/pick";
import { polygonsOf, type Geometry } from "./maps/areas";
import type { Line } from "./scene3d";
import { EVENTS } from "./severe";

export type Warned = {
  id: string; event: string; color: string; rank: number; area: string; states: string[]; sent: number; ends: number | null; issued: string; until: string; office: string;
  /** Outer rings; empty for a warning given by counties until `shapeOf` fills it. */
  rings: Line[]; threats: { k: string; v: string; hot?: boolean }[]; level: 0 | 1 | 2;
  motion: { at: number; lon: number; lat: number; toward: number; mph: number } | null;
};
type Raw = { properties: { id: string; event: string; headline?: string; areaDesc: string; sent: string; ends?: string | null; expires: string; senderName: string; geocode?: { UGC?: string[] }; parameters?: Record<string, string[]> }; geometry: Geometry | null };

/** The time as the issuing office wrote it, so it is right for the people warned wherever the video is made. */
const local = (iso: string, headline = "") => {
  const m = /T(\d{2}):(\d{2})/.exec(iso), zone = /\d{1,2}:\d{2}\s?[AP]M\s([A-Z]{2,4})\b/.exec(headline)?.[1] ?? "";
  return m ? `${+m[1] % 12 || 12}:${m[2]} ${+m[1] < 12 ? "AM" : "PM"}${zone ? ` ${zone}` : ""}` : "";
};
const say = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export async function loadWarned(colors?: Colors): Promise<Warned[]> {
  const got = await getJson<{ features?: Raw[] }>("https://api.weather.gov/alerts/active?status=actual&region_type=land", "The National Weather Service", 1);
  if (!got.features) throw new Error("The National Weather Service didn't send its warning list. Try again in a minute.");
  const known = new Map(EVENTS.filter((e) => e.group === "warnings").map((e) => [e.event, e])), now = Date.now();
  return got.features.flatMap(({ properties: p, geometry }): Warned[] => {
    const kind = known.get(p.event), x = p.parameters ?? {}, one = (k: string) => (x[k]?.[0] ?? "").toUpperCase();
    // River warnings often run "until further notice", which the feed sends as no end at all.
    const open = !p.ends && /000000T0000Z\//.test(x.VTEC?.[0] ?? ""), end = p.ends ?? p.expires, ends = open ? null : Date.parse(end);
    if (!kind || (ends !== null && ends < now)) return [];
    const harm = `${one("tornadoDamageThreat")} ${one("thunderstormDamageThreat")} ${one("flashFloodDamageThreat")}`, level = /CATASTROPHIC/.test(harm) ? 2 : /CONSIDERABLE|DESTRUCTIVE/.test(harm) ? 1 : 0, threats: Warned["threats"] = [];
    const tor = one("tornadoDetection"), hail = parseFloat(one("maxHailSize").replace(/[^\d.]/g, "")), wind = parseInt(one("maxWindGust").replace(/[^\d]/g, "")), ff = one("flashFloodDetection");
    if (tor && tor !== "POSSIBLE") threats.push({ k: "Tornado", v: tor === "OBSERVED" ? "On the ground" : say(tor), hot: tor === "OBSERVED" });
    else if (tor) threats.push({ k: "Tornado", v: "Possible" });
    if (level) threats.push({ k: "Damage threat", v: say(harm.trim().split(" ")[0]), hot: true });
    if (hail > 0) threats.push({ k: "Hail up to", v: `${hail} in` });
    if (wind > 0) threats.push({ k: "Wind up to", v: `${wind} mph` });
    if (ff) threats.push({ k: "Flooding", v: say(ff), hot: ff === "OBSERVED" });
    const mv = /(\d{4}-\d\d-\d\dT[\d:]+[^.]*)\.\.\..*?(\d+)DEG\.\.\.(\d+)KT\.\.\.(-?[\d.]+),(-?[\d.]+)/.exec(x.eventMotionDescription?.[0] ?? "");
    return [{
      id: p.id, event: p.event, color: pick(colors, kind.key, kind.color), rank: kind.rank, area: p.areaDesc, states: [...new Set((p.geocode?.UGC ?? []).map((u) => u.slice(0, 2)))], sent: Date.parse(p.sent), ends,
      issued: local(p.sent, p.headline), until: ends === null ? "further notice" : `${ends - now > 20 * 3600e3 ? `${new Date(`${end.slice(0, 10)}T12:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} ` : ""}${local(end, p.headline)}`,
      office: p.senderName.replace(/^NWS\s*/, "NWS "), rings: geometry ? polygonsOf(geometry).map((r) => r[0]) : [], threats, level,
      motion: mv && +mv[3] > 4 ? { at: Date.parse(mv[1]), toward: (+mv[2] + 180) % 360, mph: +mv[3] * 1.15078, lat: +mv[4], lon: +mv[5] } : null,
    }];
  }).sort((a, b) => a.rank - b.rank || b.level - a.level || Number(b.rings.length > 0) - Number(a.rings.length > 0) || b.sent - a.sent);
}
/** The county or zone shapes of a warning that has no polygon of its own. */
export async function shapeOf(w: Warned): Promise<Line[]> {
  if (w.rings.length) return w.rings;
  const q = new URLSearchParams({ where: `cap_id='${w.id.replace(/'/g, "")}'`, outFields: "cap_id", returnGeometry: "true", maxAllowableOffset: "0.01", geometryPrecision: "3", f: "geojson" });
  const got = await getJson<{ features?: { geometry: Geometry }[] }>(`https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1/query?${q}`, "The National Weather Service", 5);
  return (got.features ?? []).flatMap((f) => polygonsOf(f.geometry).map((r) => r[0]));
}
/** "Osage and Washington, Oklahoma" from the feed's "Osage, OK; Washington, OK". */
export function placesIn(area: string, names: Record<string, string>, most = 3) {
  const by = new Map<string, string[]>();
  for (const bit of area.split(/;\s*/)) { const m = /^(.*?),\s*([A-Z]{2})$/.exec(bit.trim()), st = m?.[2] ?? ""; by.set(st, [...(by.get(st) ?? []), m?.[1] ?? bit.trim()]); }
  return [...by].slice(0, 2).map(([st, l]) => { const few = l.slice(0, most), more = l.length - few.length; return `${more > 0 ? `${few.join(", ")} and ${more} more` : few.length > 1 ? `${few.slice(0, -1).join(", ")} and ${few[few.length - 1]}` : few[0]}${st ? `, ${names[st] ?? st}` : ""}`; }).join("; ");
}
/** What to do, in the National Weather Service's own plain words. */
export function advice(event: string): [big: string, small: string] {
  if (/Tornado/.test(event)) return ["TAKE COVER NOW", "Lowest floor, an inside room, away from windows"];
  if (/Severe Thunder|Extreme Wind/.test(event)) return ["MOVE INDOORS", "Stay away from windows until the storm passes"];
  if (/Flash Flood/.test(event)) return ["TURN AROUND, DON'T DROWN", "Get to higher ground. Never drive through flood water"];
  if (/Hurricane|Surge|Tropical/.test(event)) return ["FOLLOW EVACUATION ORDERS", "Leave now if officials tell you to"];
  if (/Flood/.test(event)) return ["AVOID FLOODED ROADS", "Move to higher ground if told to"];
  if (/Squall|Blizzard|Snow|Winter|Ice/.test(event)) return ["TRAVEL IS DANGEROUS", "Wait it out if you can. Carry a winter kit if you must go"];
  if (/Wind|Dust/.test(event)) return ["SECURE LOOSE ITEMS", "Stay clear of trees and power lines"];
  if (/Heat/.test(event)) return ["LIMIT TIME OUTSIDE", "Drink water, rest in the shade, check on neighbors"];
  if (/Cold|Freeze/.test(event)) return ["COVER UP AND CHECK IN", "Protect people, pets, plants and pipes"];
  if (/Red Flag/.test(event)) return ["NO OUTDOOR FIRES", "Any spark can spread fast today"];
  return ["STAY ALERT", "Follow local officials and the National Weather Service"];
}
