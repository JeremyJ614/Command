/** Where the National Hurricane Center expects new tropical systems in seven days, with any storms already out there. */
import { TEXT, alpha, clamp, ease, halo } from "../broadcast";
import { getJson } from "../fetch";
import { toBox, type Bounds } from "../geo";
import { paintAreas, polygonsOf, vivid, type Area, type Geometry } from "../maps/areas";
import { frame, heading } from "../maps/board";
import { drapeAreas } from "../maps/build";
import { mapFilm } from "../maps/film";
import { stepsOf } from "../maps/palettes";
import { loadStage, mapLayout } from "../stage";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

const NHC = "https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather_summary/MapServer/", WHO = "The National Hurricane Center";
type Region = { features?: { properties: { basin: string; prob2day: string; prob7day: string; idp_filedate: number }; geometry: Geometry }[] };
type Points = { features?: { properties: { stormname: string; maxwind: number; tau: number; tcdvlp: string; ssnum: number }; geometry: { coordinates: [number, number] } }[] };
type Cone = { features?: { properties: { stormname: string }; geometry: Geometry }[] };
type Motion = { features?: { geometry: { type: string; coordinates: [number, number][] | [number, number][][] } }[] };
const BASIN: Record<string, { name: string; view: Bounds; has: RegExp; season: string }> = {
  al: { name: "Atlantic", view: [-99, 5, -12, 43], has: /atlantic/i, season: "June 1 to November 30" },
  gulf: { name: "Gulf and Caribbean", view: [-99, 8, -58, 33], has: /atlantic/i, season: "June 1 to November 30" },
  ep: { name: "Eastern Pacific", view: [-142, 4, -84, 34], has: /east/i, season: "May 15 to November 30" },
  cp: { name: "Central Pacific", view: [-178, 3, -136, 33], has: /central/i, season: "June 1 to November 30" },
};
/** Names for the water and the islands, so an open ocean still reads as a place. */
const SEAS: [string, number, number][] = [["Gulf", -90, 25.2], ["Caribbean Sea", -74.5, 14.6], ["Atlantic Ocean", -48, 30], ["Pacific Ocean", -118, 15], ["Pacific Ocean", -160, 12]];
const ISLES: [string, number, number][] = [["Miami", -80.2, 25.8], ["New Orleans", -90.1, 29.95], ["Houston", -95.4, 29.8], ["Charleston", -79.9, 32.8], ["Bermuda", -64.8, 32.3], ["San Juan", -66.1, 18.45], ["Havana", -82.4, 23.1], ["Kingston", -76.8, 18], ["Cancún", -86.85, 21.2], ["Barbados", -59.6, 13.1], ["Cabo Verde", -23.6, 15.1], ["New York", -74, 40.7], ["Cabo San Lucas", -109.9, 22.9], ["Acapulco", -99.9, 16.85], ["San Diego", -117.2, 32.7], ["Honolulu", -157.9, 21.3], ["Hilo", -155.1, 19.7]];
const spotName = (lon: number, lat: number, basin: string) =>
  basin === "ep" ? (lat < 20 && lon > -105 ? "South of Mexico" : lon > -118 ? "Southwest of Mexico" : "Far eastern Pacific") : basin === "cp" ? (lon > -154 ? "East of Hawaii" : lat < 17 ? "South of Hawaii" : "West of Hawaii")
  : lon < -81 && lat > 20.5 && lat < 31 ? (lon < -89 ? "Western Gulf" : "Eastern Gulf") : lat < 21 && lon < -76 ? "Western Caribbean" : lat < 19 && lon < -61 ? "Eastern Caribbean"
  : lat < 21 && lon > -35 ? "Off Africa" : lat < 21 ? "Tropical Atlantic" : lon < -65 && lat < 37 ? "Off the Southeast coast" : "Open Atlantic";
const kind = (wind: number) => (wind >= 137 ? "Category 5" : wind >= 113 ? "Category 4" : wind >= 96 ? "Category 3" : wind >= 83 ? "Category 2" : wind >= 64 ? "Category 1" : wind >= 34 ? "Tropical storm" : "Depression");

export const development: Studio = {
  area: "none",
  seconds: { choices: [8, 12, 20], value: 12 },
  options: [
    { key: "basin", label: "Ocean", kind: "choice", choices: Object.entries(BASIN).map(([value, b]) => ({ value, label: b.name })), value: "al" },
    { key: "storms", label: "Storms already out there", kind: "toggle", value: true },
    { key: "lift", label: "Area height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const v = ask.values, key = String(v.basin), basin = BASIN[key] ?? BASIN.al, ask2 = <T,>(layer: number) => getJson<T>(`${NHC}${layer}/query?where=1%3D1&outFields=*&f=geojson`, WHO, 15);
    const loading = Promise.all([ask2<Region>(3), ask2<Motion>(33).catch((): Motion => ({})), v.storms ? ask2<Points>(5) : ({} as Points), v.storms ? ask2<Cone>(7) : ({} as Cone)]);
    loading.catch(() => {});
    const stage = await loadStage({ selection: LOWER_48, bounds: basin.view, style: ask.style, layout: mapLayout(ask.ratio, 262), detail: ask.detail }, progress);
    progress("Reading the tropical outlook", 0.9);
    const [regions, motion, points, cones] = await loading, steps = stepsOf("nhcodds", ask.colors), pct = (s: string) => parseInt(s) || 0, step = (p: number) => (p >= 70 ? 2 : p >= 40 ? 1 : 0);
    const inside = (u: number, w: number) => u > stage.focus[0] - 0.02 && u < stage.focus[2] + 0.02 && w > stage.focus[1] - 0.02 && w < stage.focus[3] + 0.02;
    const mid = (g: Geometry) => { const ring = polygonsOf(g).flatMap((p) => p[0]), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] as const; };
    const all = (regions.features ?? []).map((f) => { const [lon, lat] = mid(f.geometry), [u, w] = toBox(stage.box, lon, lat); return { seven: pct(f.properties.prob7day), two: pct(f.properties.prob2day), basin: f.properties.basin, geometry: f.geometry, lon, lat, u, w, filed: f.properties.idp_filedate }; });
    const list = all.filter((a) => a.seven >= 10 && basin.has.test(a.basin) && inside(a.u, a.w)).sort((a, b) => b.seven - a.seven);
    const storms = (points.features ?? []).filter((f) => f.properties.tau === 0).map((f) => ({ ...f.properties, at: toBox(stage.box, ...f.geometry.coordinates) })).filter((s) => inside(...s.at));
    const areas: Area[] = [
      ...storms.flatMap((s, i): Area[] => { const polygons = (cones.features ?? []).filter((c) => c.properties.stormname === s.stormname).flatMap((c) => polygonsOf(c.geometry)); return polygons.length ? [{ level: i, polygons, color: "#cfe3ff", opacity: 0.32, raise: 0.12 }] : []; }),
      ...[...list].reverse().map((a, i): Area => ({ level: 20 + i, polygons: polygonsOf(a.geometry), color: steps[step(a.seven)].color, opacity: 0.6, raise: 0.25 + 0.75 * (a.seven / 100), hatch: true })),
    ];
    const painted = paintAreas(stage, areas), filed = Math.max(0, ...all.map((a) => a.filed)), old = filed ? (Date.now() - filed) / 3_600_000 : 0, m = new Date().getMonth(), season = m >= (key === "ep" ? 4 : 5) && m <= 10;
    const tracks = (motion.features ?? []).flatMap((f) => (f.geometry?.type === "MultiLineString" ? (f.geometry.coordinates as [number, number][][]) : f.geometry?.type === "LineString" ? [f.geometry.coordinates as [number, number][]] : [])).map((l) => l.map(([lon, lat]) => toBox(stage.box, lon, lat))).filter((l) => l.length > 1 && inside(...l[0]));
    const best = list[0]?.seven ?? 0;
    return {
      title: "Seven-Day Tropics", sub: `Where new tropical systems could form in the ${basin.name}`,
      notes: [season && old > 14 ? `This outlook is ${Math.round(old)} hours old. Check for a newer one before posting.` : "", !season && !list.length ? `Hurricane season here runs ${basin.season}, so this page is usually quiet now.` : "", stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, v), top: 99, labels: 0, pitch: 0.6, places: [],
        kick: "National Hurricane Center · 7 days", source: filed && old < 48 ? `NOAA NHC · Updated ${new Date(filed).toLocaleString("en-US", { weekday: "short", hour: "numeric" })}` : "NOAA National Hurricane Center",
        over(c, t, at) {
          const { g, u, font } = c, S = stage.layout.stage, taken: number[][] = [];
          const fits = (x: number, y: number, w: number, h: number) => {
            if (x - w / 2 < 14 * u || x + w / 2 > 1066 * u || y - h < S.y * u - 4 * u || y > (S.y + S.h) * u) return false;
            if (taken.some(([a, b, p, q]) => x - w / 2 < a + p && x + w / 2 > a && y - h < b + q && y > b)) return false;
            taken.push([x - w / 2 - 8 * u, y - h - 6 * u, w + 16 * u, h + 12 * u]);
            return true;
          };
          g.save();
          for (const l of tracks) {
            const k = ease((t - 2.4) / 1), p = l.map(([a, b]) => at(a, b)), [ex, ey] = p[p.length - 1], [bx, by] = p[p.length - 2], turn = Math.atan2(ey - by, ex - bx);
            g.globalAlpha = k;
            g.strokeStyle = g.fillStyle = "#fff";
            g.shadowColor = "#000";
            g.shadowBlur = 8 * u;
            g.lineWidth = 5 * u;
            g.beginPath();
            p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            taken.push([ex - 26 * u, ey - 20 * u, 52 * u, 40 * u]);
            g.stroke();
            g.beginPath();
            g.moveTo(ex + Math.cos(turn) * 16 * u, ey + Math.sin(turn) * 16 * u);
            g.lineTo(ex + Math.cos(turn + 2.4) * 15 * u, ey + Math.sin(turn + 2.4) * 15 * u);
            g.lineTo(ex + Math.cos(turn - 2.4) * 15 * u, ey + Math.sin(turn - 2.4) * 15 * u);
            g.fill();
            g.shadowBlur = 0;
          }
          list.forEach((a, i) => {
            const [x, y] = at(a.u, a.w), k = ease((t - 2.2 - i * 0.25) / 0.7), col = vivid(steps[step(a.seven)].color, 0.55);
            g.globalAlpha = k;
            taken.push([x - 70 * u, y - 50 * u, 140 * u, 84 * u]);
            halo(c, `${a.seven}%`, x, y + 14 * u, { font: `800 ${64 * u * (0.8 + 0.2 * k)}px ${font.display}`, color: "#fff", glow: col, width: 10 });
          });
          storms.forEach((s, i) => {
            const [x, y] = at(...s.at), k = ease((t - 2 - i * 0.2) / 0.7), R = 21 * u, col = s.maxwind >= 64 ? "#ff5a63" : "#59e0c2";
            g.globalAlpha = k;
            g.save();
            g.translate(x, y);
            g.rotate(-t * 1.6);
            g.fillStyle = col;
            g.shadowColor = col;
            g.shadowBlur = 20 * u;
            for (const half of [0, Math.PI]) {
              g.save();
              g.rotate(half);
              g.beginPath();
              g.arc(0, 0, R * 0.62, -Math.PI / 2, Math.PI / 2);
              g.bezierCurveTo(-R * 0.6, R * 0.6, -R * 0.62, -R * 1.0, R * 1.05, -R * 1.35);
              g.bezierCurveTo(R * 0.4, -R * 1.05, 0, -R * 0.8, 0, -R * 0.62);
              g.fill();
              g.restore();
            }
            g.fillStyle = "#0a1024";
            g.shadowBlur = 0;
            g.beginPath();
            g.arc(0, 0, R * 0.27, 0, Math.PI * 2);
            g.fill();
            g.restore();
            taken.push([x - 90 * u, y - 30 * u, 180 * u, 96 * u]);
            halo(c, s.stormname, x, y + 52 * u, { font: `800 ${28 * u}px ${font.display}`, color: "#fff", glow: col });
          });
          g.globalAlpha = 0.95 * ease((t - 1.6) / 0.8);
          for (const [name, lon, lat] of ISLES) {
            const [a, b] = toBox(stage.box, lon, lat);
            if (!inside(a, b)) continue;
            const [x, y] = at(a, b);
            if (!fits(x, y - 12 * u, name.length * 11.5 * u, 26 * u)) continue;
            g.fillStyle = "#fff";
            g.beginPath();
            g.arc(x, y, 4 * u, 0, Math.PI * 2);
            g.fill();
            halo(c, name.toUpperCase(), x, y - 13 * u, { font: `700 ${18 * u}px ${font.mono}`, color: TEXT, width: 6 });
          }
          g.letterSpacing = `${5 * u}px`;
          for (const [name, lon, lat] of SEAS) {
            const [a, b] = toBox(stage.box, lon, lat);
            if (!inside(a, b)) continue;
            const [x, y] = at(a, b);
            if (!fits(x, y, name.length * 15 * u, 30 * u)) continue;
            g.font = `italic 600 ${23 * u}px ${font.body}`;
            g.textAlign = "center";
            g.fillStyle = "rgba(168,200,255,0.75)";
            g.fillText(name, x, y);
          }
          g.letterSpacing = "0px";
          g.restore();
        },
        panel(c, b, t) {
          const { g, u, font } = c, pad = 24 * u, lead = best ? vivid(steps[step(best)].color, 0.5) : "#59e0c2";
          frame(c, b.x, b.y, b.w, b.h, lead);
          heading(c, b, list.length ? "Chance a tropical system forms" : "The next seven days", list.length ? "Dials show 7 days" : "");
          g.save();
          if (!list.length) {
            halo(c, storms.length ? "No new systems expected" : "The tropics are quiet", b.x + b.w / 2, b.y + 116 * u, { font: `800 ${54 * u}px ${font.display}`, color: "#fff", glow: lead });
            g.textAlign = "center";
            g.textBaseline = "alphabetic";
            g.font = `500 ${23 * u}px ${font.body}`;
            g.fillStyle = TEXT;
            g.fillText(storms.length ? `${storms.map((s) => `${s.stormname}, ${kind(s.maxwind).toLowerCase()}`).slice(0, 3).join(" · ")}` : "The Hurricane Center gives no area a 10% chance or better", b.x + b.w / 2, b.y + 160 * u, b.w - pad * 2);
            g.fillStyle = alpha(TEXT, 0.72);
            g.font = `500 ${20 * u}px ${font.body}`;
            g.fillText(season ? `Hurricane season here runs ${basin.season}` : `Hurricane season here runs ${basin.season}, so quiet is normal now`, b.x + b.w / 2, b.y + 198 * u, b.w - pad * 2);
          }
          const shown = list.slice(0, 3), n = Math.max(1, shown.length), gap = 16 * u, w = (b.w - pad * 2 - gap * (n - 1)) / n;
          shown.forEach((a, i) => {
            const x = b.x + pad + i * (w + gap), y = b.y + 54 * u, h = b.h - 76 * u, k = ease((t - 1.2 - i * 0.16) / 1.2), col = vivid(steps[step(a.seven)].color, 0.45), R = 62 * u, cx = x + R + 20 * u, cy = y + h / 2 + 4 * u;
            g.globalAlpha = ease((t - 0.9 - i * 0.16) / 0.5);
            g.beginPath();
            g.roundRect(x, y, w, h, 14 * u);
            g.fillStyle = alpha(col, 0.08);
            g.fill();
            g.strokeStyle = alpha(col, 0.4);
            g.lineWidth = 1.4 * u;
            g.stroke();
            g.lineWidth = 15 * u;
            g.lineCap = "round";
            g.strokeStyle = "rgba(255,255,255,0.1)";
            g.beginPath();
            g.arc(cx, cy, R, 0, Math.PI * 2);
            g.stroke();
            g.strokeStyle = col;
            g.shadowColor = col;
            g.shadowBlur = 18 * u;
            g.beginPath();
            g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(a.seven / 100) * k);
            g.stroke();
            g.shadowBlur = 0;
            halo(c, `${Math.round(a.seven * k)}%`, cx, cy + 16 * u, { font: `800 ${46 * u}px ${font.display}`, color: "#fff" });
            const tx = cx + R + 26 * u, room = x + w - tx - 12 * u;
            g.textAlign = "left";
            g.textBaseline = "alphabetic";
            // Long place names take two lines rather than shrinking.
            const words = spotName(a.lon, a.lat, key === "gulf" ? "al" : key).split(" "), rows: string[] = [];
            g.font = `800 ${26 * u}px ${font.display}`;
            for (const s of words) { const last = rows[rows.length - 1]; if (last && g.measureText(`${last} ${s}`).width <= room) rows[rows.length - 1] = `${last} ${s}`; else rows.push(s); }
            g.fillStyle = "#fff";
            rows.slice(0, 3).forEach((s, j) => g.fillText(s, tx, cy - 26 * u + j * 28 * u, room));
            const ty = cy - 26 * u + rows.length * 28 * u + 6 * u;
            g.font = `500 ${18 * u}px ${font.body}`;
            g.fillStyle = TEXT;
            g.fillText(`${a.two}% by`, tx, ty, room);
            g.fillText("2 days", tx, ty + 22 * u, room);
          });
          g.restore();
        },
      }),
    };
  },
};
