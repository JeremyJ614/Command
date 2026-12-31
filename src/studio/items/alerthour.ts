/** Alert of the Hour (poster): the most dangerous alert in the country, its real shape lit up with live radar inside. */
import { pick } from "@/lib/colors/pick";
import { GOLD, TEXT, alpha, clamp, ease, panel as glass, pulse, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { toBox } from "../geo";
import { heartOf, levelAt, levelGrid, paintAreas, polygonsOf, vivid, type Area, type Geometry } from "../maps/areas";
import { heading } from "../maps/board";
import { drapeAreas } from "../maps/build";
import { SWEEP, mapFilm, townsOver } from "../maps/film";
import { tile } from "../painted";
import { paintEcho, radarEcho } from "../radar";
import type { Line } from "../scene3d";
import { EVENTS } from "../severe";
import { mix } from "../sky/kit";
import { loadStage, mapLayout } from "../stage";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

type Props = { id: string; event: string; headline: string | null; areaDesc: string; sent: string; onset: string | null; expires: string; ends: string | null; senderName: string; description: string | null; geocode?: { UGC?: string[] }; affectedZones?: string[]; parameters?: Record<string, string[]> };
type Feed = { features?: { properties: Props; geometry: Geometry }[] };
const NWS = "The National Weather Service";
const KINDS: Record<string, RegExp> = { auto: /./, tornado: /^Tornado/, severe: /^Severe Thunderstorm/, flash: /Flood/, winter: /Winter|Blizzard|Ice Storm|Snow/, wind: /High Wind|Extreme Wind|Dust/, fire: /Red Flag|Fire Weather/ };
const RANK = new Map(EVENTS.map((e) => [e.event, e]));

/** What to do, in the National Weather Service's own plain words. */
function advice(event: string): [string, string] {
  if (event === "Tornado Warning") return ["Take cover now", "Go to the lowest floor, an inside room, away from windows."];
  if (event === "Severe Thunderstorm Warning") return ["Move indoors", "Damaging wind and large hail. Stay away from windows."];
  if (event === "Flash Flood Warning") return ["Turn around, don't drown", "Get to higher ground now. Never drive through flood water."];
  if (/flood/i.test(event)) return ["Avoid flooded roads", "Move to higher ground if officials tell you to."];
  if (/winter|blizzard|ice|snow/i.test(event)) return ["Travel is dangerous", "Delay trips if you can. Carry a winter kit if you must go."];
  if (/hurricane|tropical|surge/i.test(event)) return ["Finish getting ready", "Follow evacuation orders. Stay inside once the wind arrives."];
  if (/red flag|fire/i.test(event)) return ["No outdoor burning", "Fires can start easily and spread fast."];
  if (/heat/i.test(event)) return ["Limit time outside", "Drink water, rest in the shade and check on neighbors."];
  if (/cold|freeze/i.test(event)) return ["Bundle up, stay warm", "Protect pets, pipes and plants. Cover bare skin."];
  if (/wind|storm/i.test(event)) return ["Secure loose items", "Damaging wind. Stay away from trees and power lines."];
  if (/tornado|thunder/i.test(event)) return ["Be ready to act", "Know your safe place and keep alerts turned on."];
  return ["Stay alert", "Follow your local officials and the National Weather Service."];
}
/** The clock as the issuing office wrote it, with its own zone. */
function officeClock(iso: string, headline: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return { time: "", day: "", zone: "" };
  const h = Number(m[4]), day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  return { time: `${h % 12 || 12}:${m[5]} ${h < 12 ? "AM" : "PM"}`, day, zone: /\d{1,2}:\d{2}\s?[AP]M\s([A-Z]{2,4})\b/.exec(headline ?? "")?.[1] ?? "" };
}
const tagsOf = (p: Props) => {
  const v = (k: string) => p.parameters?.[k]?.[0] ?? "", out: string[] = [], hail = parseFloat(v("maxHailSize")), wind = v("maxWindGust");
  if (/PARTICULARLY DANGEROUS/i.test(p.description ?? "")) out.push("Particularly dangerous");
  if (v("tornadoDamageThreat")) out.push(`${v("tornadoDamageThreat")} damage threat`);
  if (v("flashFloodDamageThreat")) out.push(`${v("flashFloodDamageThreat")} flood threat`);
  if (v("thunderstormDamageThreat")) out.push(`${v("thunderstormDamageThreat")} storm`);
  if (/OBSERVED/i.test(v("tornadoDetection"))) out.push("Tornado confirmed");
  else if (/RADAR/i.test(v("tornadoDetection"))) out.push("Radar indicated");
  else if (/POSSIBLE/i.test(v("tornadoDetection"))) out.push("Tornado possible");
  if (hail >= 0.75) out.push(`${hail}" hail`);
  if (parseFloat(wind.replace(/\D+/g, "")) >= 40) out.push(`${wind.replace(/\D+/g, "")} mph gusts`);
  return [...new Set(out)];
};
const danger = (p: Props) => (/CATASTROPHIC/i.test(JSON.stringify(p.parameters ?? {})) ? 3 : /CONSIDERABLE|DESTRUCTIVE/i.test(JSON.stringify(p.parameters ?? {})) || /PARTICULARLY DANGEROUS/i.test(p.description ?? "") ? 2 : /OBSERVED/i.test(p.parameters?.tornadoDetection?.[0] ?? "") ? 1 : 0);

export const alertHour: Studio = {
  area: LOWER_48,
  seconds: { choices: [10, 15, 20], value: 15 },
  options: [
    { key: "kind", label: "Which alert", kind: "choice", choices: [{ value: "auto", label: "Most dangerous" }, { value: "tornado", label: "Tornado" }, { value: "severe", label: "Severe storm" }, { value: "flash", label: "Flood" }, { value: "winter", label: "Winter" }, { value: "wind", label: "Wind" }, { value: "fire", label: "Fire weather" }], value: "auto" },
    { key: "radar", label: "Live radar", kind: "toggle", value: true },
    { key: "lift", label: "Alert height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    progress("Finding the most dangerous alert", 0.05);
    const where = ask.selection.kind === "spot" ? `point=${ask.selection.spot.lat.toFixed(3)},${ask.selection.spot.lon.toFixed(3)}` : "region_type=land", states = ask.selection.kind === "states" ? ask.selection.states : null;
    const feed = await getJson<Feed>(`https://api.weather.gov/alerts/active?status=actual&${where}`, NWS, 1), now = Date.now(), until = (p: Props) => Date.parse(p.ends ?? p.expires);
    if (!feed.features) throw new Error("The National Weather Service alert list isn't answering right now. Try again in a minute.");
    const here = feed.features.filter((f) => RANK.has(f.properties.event) && until(f.properties) > now && (!states || (f.properties.geocode?.UGC ?? []).some((c) => states.includes(c.slice(0, 2)))));
    const best = here.filter((f) => KINDS[String(ask.values.kind)].test(f.properties.event)).sort((a, b) => RANK.get(a.properties.event)!.rank - RANK.get(b.properties.event)!.rank || danger(b.properties) - danger(a.properties) || Number(!!b.geometry) - Number(!!a.geometry) || Date.parse(b.properties.sent) - Date.parse(a.properties.sent))[0];
    if (!best) throw new Error(ask.values.kind === "auto" ? "Nothing dangerous is in effect here right now. Pick a wider area." : "No alert of that kind is in effect here right now. Pick another kind or a wider area.");
    const p = best.properties, known = RANK.get(p.event)!, color = pick(ask.colors, known.key, known.color), bright = vivid(color, 0.5);
    // Storm warnings carry their own shape; county and zone alerts are the outlines of their zones.
    const zones = p.affectedZones ?? [], shapes = best.geometry ? [] : await Promise.all(zones.slice(0, 40).map((z) => getJson<{ geometry: Geometry }>(z, NWS, 1440).catch(() => null)));
    const polygons: Line[][] = best.geometry ? polygonsOf(best.geometry) : shapes.flatMap((s) => polygonsOf(s?.geometry ?? null));
    if (!polygons.length) throw new Error("The Weather Service hasn't sent this alert's shape yet. Try again in a minute.");
    const lost = best.geometry ? 0 : zones.length - shapes.filter((s) => s?.geometry).length;
    const pts = polygons.flatMap((q) => q[0]), lons = pts.map((q) => q[0]), lats = pts.map((q) => q[1]), min = (a: number[]) => a.reduce((x, y) => Math.min(x, y)), max = (a: number[]) => a.reduce((x, y) => Math.max(x, y));
    const lon = (min(lons) + max(lons)) / 2, lat = (min(lats) + max(lats)) / 2, half = Math.max((max(lats) - min(lats)) / 2, ((max(lons) - min(lons)) / 2) * Math.cos((lat * Math.PI) / 180) * 0.8) * 69;
    const layout = mapLayout(ask.ratio, 356), stage = await loadStage({ selection: { kind: "spot", spot: { name: p.event, lat, lon }, miles: Math.round(Math.max(14, half * 1.25)) }, style: ask.style, layout, detail: ask.detail }, progress);
    progress("Reading the radar", 0.92);
    const radar = ask.values.radar ? await radarEcho(stage.box, stage.depth) : null;
    const areas: Area[] = [{ level: 0, polygons, color, opacity: radar ? 0.5 : 0.62, raise: 0.8, merge: !best.geometry }], painted = paintAreas(stage, areas), grid = levelGrid(stage, areas);
    if (radar) {
      const cv = painted.frame.color, g = cv.getContext("2d")!;
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
      // Full strength inside the alert, faint outside it, so the alert is what you see.
      g.drawImage(paintEcho(radar, cv.width, cv.height, ask.colors, (u, v) => (levelAt(stage, grid, u, v) >= 0 ? 0.92 : 0.3)), 0, 0);
    }
    for (const e of painted.edges) e.width = 1.9;
    // Everything outside the alert goes quiet.
    const mask = Uint8Array.from(grid, (v) => (v >= 0 ? 255 : 0));
    const heart = heartOf(stage, grid, 0), names = [...new Set((p.geocode?.UGC ?? []).map((c) => c.slice(0, 2)))].map((id) => stage.states.find((s) => s.id === id)?.name ?? id);
    const places = p.areaDesc.split(";").map((x) => x.trim().replace(/, [A-Z]{2}$/, "")).filter(Boolean), end = p.ends ?? p.expires, clock = officeClock(end, p.headline), today = officeClock(p.sent, null).day === clock.day;
    const inside = stage.cities.filter(([, , x, y]) => { const [u, v] = toBox(stage.box, x, y); return u > 0 && u < 1 && v > 0 && v < 1 && levelAt(stage, grid, u, v) >= 0; }).slice(0, 40), tags = tagsOf(p), [act, how] = advice(p.event), same = here.filter((f) => f.properties.event === p.event).length;
    const from = Date.parse(p.onset ?? p.sent) || now, to = until(p), listed = /(?:locations impacted include|(?:some )?locations that .{0,80}?include)[.\s]*([\s\S]+?)(?:\.\s|\n\s*\n|$)/i.exec(p.description ?? "")?.[1].replace(/\s+/g, " ").replace(/ and /, ", ").split(/, ?/).map((x) => x.replace(/^and |\.$/g, "").trim()).filter(Boolean) ?? [], towns = listed.length ? listed.slice(0, 5).join(", ") : inside.length ? inside.slice(0, 5).map((c) => c[0]).join(", ") : places.slice(0, 5).join(", ");
    return {
      title: p.event,
      sub: `${places.slice(0, 2).join(" and ")}${places.length > 2 ? ` and ${places.length - 2} more` : ""}${names.length ? `, ${names.slice(0, 2).join(" and ")}` : ""}`,
      notes: [ask.values.radar && !radar ? "The radar didn't answer, so this shows the alert without it." : "", lost > 0 ? `${lost} of this alert's ${zones.length} zones aren't drawn.` : "", stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas({ ...stage, mask }, painted, ask.values, 0.24), top: 0, labels: 7,
        kick: ask.values.kind === "auto" && !!states && states.length >= 48 ? "The most dangerous alert right now" : "Alert of the hour", source: `${p.senderName} · Sent ${officeClock(p.sent, null).time}`,
        places: townsOver(stage, (u, v) => levelAt(stage, grid, u, v), () => bright, 6000),
        over(c, t, at) {
          if (!heart || t < SWEEP.to - 0.4) return;
          const [x, y] = at(heart[0], heart[1]);
          pulse(c, x, y, t, 0, ease((t - SWEEP.to + 0.4) / 1) * 0.8);
        },
        panel(c, b, t) {
          const { u } = c, gap = 12 * u;
          tape(c, b.y, t, bright, `${p.event}   ◆   Until ${today ? "" : `${clock.day} `}${clock.time}   ◆   ${towns}   ◆   `);
          const y = b.y + 66 * u, h = 122 * u, tw = (b.w - gap * 2) / 3, left = Math.max(0, to - now - t * 1000), m = Math.floor(left / 60_000), d = Math.floor(m / 1440), hrs = Math.floor((m % 1440) / 60), sec = Math.floor(left / 1000) % 60;
          tile(c, b.x, y, tw, h, t - 1, { k: "In effect until", v: clock.time, sub: `${today ? "Today" : clock.day}${clock.zone ? `, ${clock.zone}` : ""}`, color: GOLD });
          tile(c, b.x + tw + gap, y, tw, h, t - 1.15, { k: "Time left", v: d ? `${d}d ${hrs}h ${m % 60}m` : hrs ? `${hrs}h ${m % 60}m ${String(sec).padStart(2, "0")}s` : `${m}m ${String(sec).padStart(2, "0")}s`, sub: from > now ? "Hasn't started yet" : "And counting", color });
          tile(c, b.x + (tw + gap) * 2, y, tw, h, t - 1.3, { k: "Like it right now", v: String(same), sub: same === 1 ? "The only one here" : `${p.event}s`, color: "#7cc4ff" });
          // How much of its life is left, along the bottom of the clock.
          const k = ease((t - 1.8) / 1), share = clamp((to - now - t * 1000) / Math.max(1, to - Math.min(from, now))), bx = b.x + tw + gap + 20 * u, bw = tw - 40 * u;
          c.g.fillStyle = alpha(bright, 0.18 * k);
          c.g.fillRect(bx, y + h - 9 * u, bw, 4 * u);
          c.g.fillStyle = bright;
          c.g.fillRect(bx, y + h - 9 * u, bw * share * k, 4 * u);
          act2(c, { x: b.x, y: y + h + gap, w: b.w, h: b.h - 66 * u - h - gap }, t, { act, how, tags, towns, bright, zone: listed.length || inside.length ? "Towns inside" : "Where" });
        },
      }),
    };
  },
};

/** Hazard tape running the full width between the map and the board. */
function tape(c: Ctx, y: number, t: number, color: string, words: string) {
  const { g, u, font } = c, k = ease((t - 0.6) / 0.8), w = 1080 * u, h = 50 * u, text = words.toUpperCase();
  if (k <= 0) return;
  g.save();
  g.translate(-(1 - k) * w, 0);
  g.shadowColor = alpha(color, 0.8);
  g.shadowBlur = 26 * u;
  g.fillStyle = color;
  g.fillRect(0, y, w, h);
  g.shadowBlur = 0;
  g.beginPath();
  g.rect(0, y, w, h);
  g.clip();
  // Slanted black bars along both edges.
  g.fillStyle = "#06070c";
  for (let x = -40 * u - ((t * 26 * u) % (28 * u)); x < w + 40 * u; x += 28 * u) for (const [a, b] of [[y, y + 7 * u], [y + h - 7 * u, y + h]]) {
    g.beginPath();
    g.moveTo(x, b); g.lineTo(x + 7 * u, a); g.lineTo(x + 21 * u, a); g.lineTo(x + 14 * u, b);
    g.fill();
  }
  g.fillStyle = "rgba(5,7,14,0.95)";
  g.fillRect(0, y + 7 * u, w, h - 14 * u);
  g.font = `800 ${26 * u}px ${font.display}`;
  g.letterSpacing = `${2 * u}px`;
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillStyle = mix(color, "#ffffff", 0.25);
  const len = g.measureText(text).width;
  for (let x = -((t * 62 * u) % len); x < w; x += len) g.fillText(text, x, y + h / 2 + 1.5 * u);
  g.letterSpacing = "0px";
  g.restore();
}

function act2(c: Ctx, b: { x: number; y: number; w: number; h: number }, t: number, o: { act: string; how: string; tags: string[]; towns: string; bright: string; zone: string }) {
  const { g, u, font } = c, k = ease((t - 1.5) / 0.7);
  g.save();
  g.globalAlpha *= k;
  glass(c, b.x, b.y, b.w, b.h, o.bright);
  heading(c, b, "What to do", "");
  g.textAlign = "right";
  g.textBaseline = "middle";
  g.font = `700 ${15 * u}px ${font.mono}`;
  let x = b.x + b.w - 20 * u;
  for (const tag of o.tags.slice(0, 3).map((v) => v.toUpperCase())) {
    const w = g.measureText(tag).width + 26 * u;
    if (x - w < b.x + 260 * u) break;
    g.fillStyle = o.bright;
    g.beginPath();
    g.roundRect(x - w, b.y + 13 * u, w, 29 * u, 15 * u);
    g.fill();
    g.fillStyle = "#06070c";
    g.fillText(tag, x - 13 * u, b.y + 28.5 * u);
    x -= w + 9 * u;
  }
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = `800 ${46 * u}px ${font.display}`;
  g.shadowColor = alpha(o.bright, 0.5 + 0.35 * Math.sin(t * 3));
  g.shadowBlur = 24 * u;
  g.fillStyle = "#fff";
  g.fillText(o.act.toUpperCase(), b.x + 24 * u, b.y + 84 * u, b.w * 0.5);
  const aw = Math.min(b.w * 0.5, g.measureText(o.act.toUpperCase()).width);
  g.shadowBlur = 0;
  g.font = `500 ${21 * u}px ${font.body}`;
  g.fillStyle = alpha(TEXT, 0.9);
  g.fillText(o.how, b.x + 24 * u + aw + 24 * u, b.y + 79 * u, b.w - aw - 72 * u);
  g.font = `800 ${22 * u}px ${font.display}`;
  g.fillStyle = o.bright;
  g.fillText(o.zone.toUpperCase(), b.x + 24 * u, b.y + 122 * u);
  const zw = g.measureText(o.zone.toUpperCase()).width;
  g.font = `500 ${21 * u}px ${font.body}`;
  g.fillStyle = TEXT;
  g.fillText(o.towns, b.x + 36 * u + zw, b.y + 122 * u, b.w - zw - 64 * u);
  g.restore();
}
