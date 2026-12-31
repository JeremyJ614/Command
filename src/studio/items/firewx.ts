/** SPC fire weather: any of eight days on the map, all eight in the panel. */
import { TEXT, alpha, clamp, ease } from "../broadcast";
import { getJson } from "../fetch";
import { heartOf, levelAt, levelGrid, paintAreas, polygonsOf, statesIn, vivid, type Area, type Geometry } from "../maps/areas";
import { facts, frame, heading, type Fact } from "../maps/board";
import { drapeAreas } from "../maps/build";
import { mapFilm, townsOver } from "../maps/film";
import { stepsOf } from "../maps/palettes";
import { loadStage, mapLayout } from "../stage";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

const NWS = "https://mapservices.weather.noaa.gov/vector/rest/services/fire_weather/SPC_firewx/MapServer/", WHO = "The fire weather outlook";
type Outlook = { features?: { properties: { dn: number; valid?: string; expire?: string; label?: string; idp_filedate?: number }; geometry: Geometry }[] };
/** Wind and dry-storm layers for Day 1 to 8. The service lists them the other way round from Day 3 on. */
const layers = (day: number) => (day < 3 ? [day * 3 - 2, day * 3 - 1] : [day * 3 - 1, day * 3 - 2]);
/** 0 a few dry storms, 1 scattered dry storms, 2 elevated, 3 critical, 4 extreme. Days 3 to 8 come as odds. */
const levelOf = (dn: number, storms: boolean, far: boolean) => {
  if (!dn) return -1;
  if (far) return storms ? (dn >= 40 ? 1 : 0) : dn >= 70 ? 3 : 2;
  return storms ? (dn >= 8 ? 1 : 0) : dn >= 10 ? 4 : dn >= 8 ? 3 : 2;
};
const stamp = (s = "") => (s.length >= 12 ? Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12)) : NaN);
const COUNT = ["No", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const MEANS = ["A few lightning strikes with little rain", "Lightning with little rain could start fires", "Fires that start could spread", "Fires that start can spread fast", "Fires can explode out of control"];

export const fireWeather: Studio = {
  area: LOWER_48,
  seconds: { choices: [8, 12, 20], value: 12 },
  options: [
    { key: "day", label: "Day on the map", kind: "choice", choices: [{ value: "auto", label: "Most dangerous day" }, ...Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: i ? `Day ${i + 1}` : "Today" }))], value: "auto" },
    { key: "storms", label: "Dry thunderstorms", kind: "toggle", value: true },
    { key: "lift", label: "Risk area height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const v = ask.values, steps = stepsOf("firewx", ask.colors), read = (layer: number) => getJson<Outlook>(`${NWS}${layer}/query?where=1%3D1&outFields=*&maxAllowableOffset=0.01&geometryPrecision=3&f=geojson`, WHO, 15);
    const loading = Promise.all(Array.from({ length: 8 }, (_, i) => Promise.all(layers(i + 1).map(read))));
    loading.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 300), detail: ask.detail }, progress);
    progress("Reading eight days of fire weather", 0.9);
    const now = Date.now(), every = (await loading).map(([wind, dry], i) => {
      const info = [...(wind.features ?? []), ...(dry.features ?? [])].map((f) => f.properties), start = stamp(info[0]?.valid), end = stamp(info[0]?.expire), found = new Map<number, Area>();
      // An outlook past its time is no outlook.
      const good = end > now - 3_600_000;
      for (const [list, storms] of [[wind, false], [dry, true]] as const) for (const f of good && (!storms || v.storms) ? (list.features ?? []) : []) {
        const level = levelOf(f.properties.dn, storms, i > 1), polygons = polygonsOf(f.geometry), had = found.get(level);
        if (level < 0 || !polygons.length) continue;
        if (had) had.polygons.push(...polygons);
        else found.set(level, { level, polygons, color: steps[level].color, opacity: storms ? 0.42 : 0.74, raise: [0.12, 0.22, 0.42, 0.72, 1][level], dashed: storms, hatch: storms });
      }
      const areas = [...found.values()], grid = levelGrid(stage, areas);
      return { areas, grid, good, far: i > 1, start: Number.isNaN(start) ? now + i * 86_400_000 : start, end, issued: Math.max(0, ...info.map((p) => p.idp_filedate ?? 0)), top: grid.reduce((n, l, k) => (stage.mask[k] > 127 && l > n ? l : n), -1) };
    });
    // Days 3 to 8 are filed the afternoon before, so by morning their first day can be tomorrow again: the newer, sharper outlook keeps the date.
    const taken = new Set<string>(), days = every.filter((d) => { const key = new Date(d.start + 6 * 3_600_000).toDateString(); return d.end > now - 3_600_000 || !d.far ? !taken.has(key) && !!taken.add(key) : false; });
    const pick = v.day === "auto" ? days.reduce((best, d, i) => (d.top > days[best].top ? i : best), 0) : Math.min(days.length, Number(v.day)) - 1, day = days[pick], { top, grid, far } = day;
    const painted = paintAreas(stage, day.areas), name = (i: number, long = false) => (i === 0 ? "Today" : new Date(days[i].start + 6 * 3_600_000).toLocaleDateString("en-US", { weekday: long ? "long" : "short" }));
    const label = (l: number) => (far && l > 1 ? `${l === 3 ? 70 : 40}% chance of critical` : steps[l].label);
    const levels = [...new Set(grid)].filter((l) => l >= 0).sort((a, b) => b - a), exact = (l: number) => statesIn(stage, grid.map((x) => (x === l ? 1 : -1)), 1).join(", ") || "A small area";
    const lines: Fact[] = top >= 0 ? levels.slice(0, 2).map((l) => ({ tag: label(l), color: vivid(steps[l].color, 0.52), text: exact(l) })) : [{ tag: "Quiet", color: "#8fe3b0", text: day.good ? "No fire weather areas are outlined on this map" : "The outlook for this day is out of date" }];
    if (lines.length === 1 && top >= 0) lines.push({ tag: "", color: "#fff", text: MEANS[top] });
    const spot = top > 1 ? heartOf(stage, grid, top) : null, quiet = days.every((d) => d.top < 0), stale = days.slice(0, 2).some((d) => !d.good);
    return {
      title: pick ? `${name(pick, true)}'s Fire Weather` : "Today's Fire Weather",
      sub: quiet ? `No fire weather areas in the next ${COUNT[days.length]} days` : top < 0 ? "Nothing outlined for this day" : far ? "Wind and dry air that could spread fires, several days out" : "Where wind, dry air and dry ground can spread fires",
      notes: [stale ? "The outlook for today or tomorrow is out of date, so it isn't drawn. Check before posting." : "", quiet ? "The SPC has nothing outlined for any of these days, and the page says so." : "", stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, v), top: Math.max(0, top), labels: 8,
        kick: `Storm Prediction Center · Day ${pick + 1}`, source: day.issued ? `NOAA SPC · Updated ${new Date(day.issued).toLocaleString("en-US", { weekday: "short", hour: "numeric" })}` : "NOAA Storm Prediction Center",
        places: townsOver(stage, (u, w) => levelAt(stage, grid, u, w), (l) => vivid(steps[l].color, 0.52), 14),
        flags: spot ? [{ u: spot[0], v: spot[1], value: far ? `${top === 3 ? 70 : 40}%` : steps[top].label.toUpperCase(), words: far ? "chance of critical" : "fire weather", color: steps[top].color, size: 40 }] : [],
        panel(c, b, t) {
          const { g, u, font } = c, pad = 24 * u, gap = 9 * u, w = (b.w - pad * 2 - gap * (days.length - 1)) / days.length, y = b.y + 52 * u, h = 142 * u;
          frame(c, b.x, b.y, b.w, b.h, vivid(steps[Math.max(0, top)].color, top < 0 ? 0.35 : 0.5));
          heading(c, b, `${COUNT[days.length]} days of fire weather`, "Tallest is most dangerous");
          g.save();
          days.forEach((d, i) => {
            const x = b.x + pad + i * (w + gap), k = ease((t - 0.8 - i * 0.09) / 0.7), on = i === pick, col = d.top < 0 ? "#4c5a80" : vivid(steps[d.top].color, 0.42);
            g.globalAlpha = k;
            g.beginPath();
            g.roundRect(x, y, w, h, 12 * u);
            g.fillStyle = on ? alpha(col, 0.16) : "rgba(255,255,255,0.035)";
            g.fill();
            if (on) { g.shadowColor = col; g.shadowBlur = 16 * u; }
            g.strokeStyle = on ? (d.top < 0 ? "#f5c86b" : col) : "rgba(255,255,255,0.12)";
            g.lineWidth = (on ? 2.2 : 1.2) * u;
            g.stroke();
            g.shadowBlur = 0;
            // A flame as tall as the danger; a small green dot when the day is clear.
            const cx = x + w / 2, foot = y + 104 * u;
            if (d.top >= 0) {
              const tall = [30, 40, 50, 62, 74][d.top] * u * clamp((t - 0.9 - i * 0.09) / 0.7), wide = tall * 0.36;
              for (const [s, a, color] of [[1, 0.95, steps[d.top].color], [0.66, 0.95, vivid(steps[d.top].color, 0.62)], [0.36, 0.95, "#fff6d8"]] as const) {
                const H = tall * s, W = wide * s, sway = Math.sin(t * 3 + i + s * 4) * 2.4 * u;
                g.globalAlpha = k * a;
                g.fillStyle = color;
                g.shadowColor = steps[d.top].color;
                g.shadowBlur = s === 1 ? 18 * u : 0;
                g.beginPath();
                g.moveTo(cx + sway, foot - H);
                g.bezierCurveTo(cx + W * 0.35, foot - H * 0.72, cx + W * 1.25, foot - H * 0.5, cx + W, foot - H * 0.22);
                g.bezierCurveTo(cx + W * 0.8, foot + H * 0.04, cx - W * 0.8, foot + H * 0.04, cx - W, foot - H * 0.22);
                g.bezierCurveTo(cx - W * 1.15, foot - H * 0.46, cx - W * 0.4, foot - H * 0.6, cx + sway, foot - H);
                g.fill();
              }
              g.shadowBlur = 0;
              g.globalAlpha = k;
            } else {
              g.fillStyle = "#58c98a";
              g.shadowColor = "#58c98a";
              g.shadowBlur = 12 * u;
              g.beginPath();
              g.arc(cx, foot - 26 * u, 7 * u, 0, Math.PI * 2);
              g.fill();
              g.shadowBlur = 0;
            }
            g.textAlign = "center";
            g.textBaseline = "alphabetic";
            g.font = `800 ${21 * u}px ${font.display}`;
            g.fillStyle = on ? "#fff" : alpha(TEXT, 0.85);
            g.fillText(name(i).toUpperCase(), cx, y + 26 * u, w - 10 * u);
            g.font = `700 ${15.5 * u}px ${font.body}`;
            g.fillStyle = d.top < 0 ? alpha(TEXT, 0.6) : col;
            g.fillText(!d.good ? "No data" : d.top < 0 ? "Clear" : d.far && d.top > 1 ? `${d.top === 3 ? 70 : 40}% odds` : d.top < 2 ? "Dry storms" : steps[d.top].label, cx, y + 129 * u, w - 8 * u);
          });
          g.restore();
          facts(c, b.x + pad, y + h + 36 * u, b.w - pad * 2, t - 2, lines);
        },
      }),
    };
  },
};
