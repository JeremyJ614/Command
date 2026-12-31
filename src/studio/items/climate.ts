/** Climate Prediction Center outlooks and the US Drought Monitor. */
import { getJson } from "../fetch";
import { heartOf, levelAt, levelGrid, paintAreas, polygonsOf, shareOf, statesIn, vivid, type Area, type Geometry } from "../maps/areas";
import { facts, frame, heading, tiles, type Fact, type Flag } from "../maps/board";
import { drapeAreas } from "../maps/build";
import { closeUp, mapFilm, townsOver } from "../maps/film";
import { ladder } from "../maps/ladder";
import { stepsOf } from "../maps/palettes";
import { tilt } from "../maps/tilt";
import { loadStage, mapLayout, type Stage } from "../stage";
import { LOWER_48 } from "./spc";
import type { Option, Studio } from "./types";

const HOST = "https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/";
const LOOK: Option[] = [
  { key: "lift", label: "Color height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
];
const seconds = { choices: [8, 12, 20], value: 12 };
const day = (t: number, year = false) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
const backup = (stage: Stage) => (stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : "");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Feature = { properties: { cat?: string; prob?: number; outlook?: string; fcst_date: number | string; start_date?: number; end_date?: number; valid_seas?: string; target?: string; idp_filedate: number }; geometry: Geometry };
const SERVICE: Record<string, (product: string, lead: number) => string> = {
  "6-10": (p) => `cpc_6_10_day_outlk/MapServer/${p === "temp" ? 0 : 1}`,
  "8-14": (p) => `cpc_8_14_day_outlk/MapServer/${p === "temp" ? 0 : 1}`,
  month: (p) => `cpc_mthly_${p}_outlk/MapServer/0`,
  season: (p, lead) => `cpc_sea_${p}_outlk/MapServer/${lead - 1}`,
};
/** "JFM 2027" as "January to March 2027". */
function season(text = "") {
  const [letters, year] = text.split(" "), at = "JFMAMJJASONDJF".indexOf(letters);
  return letters?.length === 3 && at >= 0 ? `${MONTHS[at % 12]} to ${MONTHS[(at + 2) % 12]} ${year}` : text;
}

export const climate: Studio = {
  area: LOWER_48,
  seconds,
  options: [
    { key: "product", label: "Outlook", kind: "choice", choices: [{ value: "temp", label: "Temperature" }, { value: "precip", label: "Precipitation" }, { value: "drought", label: "Drought" }], value: "temp" },
    { key: "when", label: "Time", kind: "choice", choices: [{ value: "6-10", label: "6 to 10 days" }, { value: "8-14", label: "8 to 14 days" }, { value: "month", label: "Next month" }, { value: "season", label: "3-month season" }], value: "6-10", when: (v) => v.product !== "drought" },
    { key: "lead", label: "Which season", kind: "choice", choices: Array.from({ length: 13 }, (_, i) => ({ value: String(i + 1), label: i ? `${i} ${i > 1 ? "months" : "month"} later` : "The next one" })), value: "1", when: (v) => v.product !== "drought" && v.when === "season" },
    { key: "drought", label: "Time", kind: "choice", choices: [{ value: "month", label: "This month" }, { value: "season", label: "Next 3 months" }], value: "season", when: (v) => v.product === "drought" },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const product = ask.values.product as string, dry = product === "drought", when = (dry ? ask.values.drought : ask.values.when) as string;
    const path = dry ? `cpc_drought_outlk/MapServer/${when === "month" ? 1 : 4}` : SERVICE[when](product, Number(ask.values.lead));
    const loading = getJson<{ features?: Feature[] }>(`${HOST}${path}/query?where=1%3D1&outFields=*&maxAllowableOffset=0.02&geometryPrecision=3&f=geojson`, "The Climate Prediction Center", 30);
    loading.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 232), detail: ask.detail }, progress);
    progress("Reading the outlook", 0.9);
    const { features } = await loading, info = features?.[0]?.properties;
    // This service always carries at least one area, so nothing at all means it is reloading.
    if (!features || !info) throw new Error("The Climate Prediction Center is reloading this outlook. Try again in a minute.");
    const issued = typeof info.fcst_date === "number" ? info.fcst_date : Date.parse(`${info.fcst_date} UTC`), age = (Date.now() - issued) / 86_400_000;
    const late = age > (when === "month" || when === "season" ? 40 : 4) || (info.end_date ?? Infinity) < Date.now() - 86_400_000;
    const notes = (areas: number) => [late ? `This outlook was issued ${day(issued, true)}, so it may be out of date. Check before posting.` : "", areas ? "" : "Nothing is outlined on this one, and the graphic says so.", backup(stage)].filter(Boolean);
    const source = `NOAA CPC · Issued ${day(issued, true)}`;

    if (dry) {
      const steps = stepsOf("doutlook", ask.colors), KEYS = ["Persistence", "Improvement", "Removal", "Development"];
      const areas = KEYS.flatMap((k, level): Area[] => {
        const polygons = features.filter((f) => f.properties.outlook === k).flatMap((f) => polygonsOf(f.geometry));
        return polygons.length ? [{ level, polygons, color: steps[level].color, opacity: 0.74, raise: [0.7, 0.45, 0.3, 0.95][level] }] : [];
      });
      const painted = paintAreas(stage, areas), grid = levelGrid(stage, areas), target = info.target ?? "";
      const lines = [3, 1, 2, 0].filter((l) => areas.some((a) => a.level === l)).map((l): Fact => ({ tag: steps[l].label, color: vivid(steps[l].color, 0.5), text: statesIn(stage, grid, l).filter((_, i) => i < 14).join(", ") })).filter((l) => l.text).slice(0, 2);
      return {
        title: when === "month" ? "Monthly Drought Outlook" : "Seasonal Drought Outlook",
        sub: when === "month" ? `How drought is expected to change in ${target}` : `How drought is expected to change through ${target}`,
        notes: notes(areas.length),
        film: (o) => mapFilm({
          ...o, stage, scene: drapeAreas(stage, painted, ask.values), top: 3, labels: 8,
          kick: "Climate Prediction Center", source,
          places: townsOver(stage, (u, v) => Math.min(1, levelAt(stage, grid, u, v)), () => "#ffffff"),
          panel: (c, b, t) => ladder(c, b, t, { head: "What drought does next", right: "", steps, on: new Set(areas.map((a) => a.level)), top: -1, lines: lines.length ? lines : [{ tag: "No change drawn", color: "#8fe3b0", text: "No drought areas are outlined on this map" }] }),
        }),
      };
    }

    const temp = product === "temp", up = stepsOf(temp ? "warm" : "wet", ask.colors), down = stepsOf(temp ? "cold" : "dry", ask.colors), even = stepsOf("even", ask.colors)[0];
    const [more, less] = temp ? ["Warmer", "Colder"] : ["Wetter", "Drier"];
    const PROBS = [33, 40, 50, 60, 70, 80, 90], found = new Map<number, Area>();
    for (const f of features) {
      const { cat, prob = 33 } = f.properties, i = Math.max(0, PROBS.findLastIndex((x) => prob >= x)), side = cat === "Above" ? 1 : cat === "Below" ? 8 : 0;
      const level = side ? side + i : 0, had = found.get(level), polygons = polygonsOf(f.geometry);
      if (had) had.polygons.push(...polygons);
      else found.set(level, { level, polygons, color: side ? (side === 1 ? up : down)[i].color : even.color, opacity: side ? 0.76 : 0.3, raise: side ? 0.16 + 0.84 * (i / 5) : 0.04 });
    }
    const areas = [...found.values()], painted = paintAreas(stage, areas), grid = levelGrid(stage, areas);
    // What shows over the chosen area, which can be less than what the outlook holds.
    const seen = new Set<number>();
    grid.forEach((l, i) => { if (stage.mask[i] > 127) seen.add(l); });
    const topOf = (from: number) => Math.max(-1, ...[...seen].filter((l) => l >= from && l < from + 7).map((l) => l - from));
    const hi = topOf(1), lo = topOf(8), lines: Fact[] = [], marks: Flag[] = [];
    const say = (i: number, from: number, word: string, steps: typeof up) => {
      if (i < 0) return;
      const spot = heartOf(stage, grid, from + i);
      lines.push({ tag: `${PROBS[i]}% chance ${word.toLowerCase()}`, color: vivid(steps[i].color, 0.5), text: statesIn(stage, grid.map((l) => (l === from + i ? 1 : -1)), 1).join(", ") || "A small area" });
      if (spot && i > 0) marks.push({ u: spot[0], v: spot[1], value: `${PROBS[i]}%`, words: word, color: steps[i].color });
    };
    say(hi, 1, more, up);
    say(lo, 8, less, down);
    if (lines.length === 1 && Math.max(hi, lo) > 0) {
      const [i, from, word, steps] = hi > 0 ? ([hi - 1, 1, more, up] as const) : ([lo - 1, 8, less, down] as const);
      if (seen.has(from + i)) lines.push({ tag: `${PROBS[i]}% chance ${word.toLowerCase()}`, color: vivid(steps[i].color, 0.5), text: statesIn(stage, grid.map((l) => (l === from + i ? 1 : -1)), 1).join(", ") || "A small area" });
    }
    lines.sort((a, b) => parseInt(b.tag) - parseInt(a.tag));
    if (!lines.length) lines.push({ tag: "Even odds", color: vivid(even.color, 0.6), text: `Near normal is favored, or no side is, across this map` });
    const span = info.start_date ? `${day(info.start_date)} to ${day(info.end_date!, true)}` : when === "month" ? (info.valid_seas ?? "").replace(/^\w{3}/, (m) => MONTHS.find((x) => x.startsWith(m)) ?? m) : season(info.valid_seas);
    const name = when === "6-10" ? "6 to 10 Day" : when === "8-14" ? "8 to 14 Day" : when === "month" ? span.split(" ")[0] : "3-Month";
    return {
      title: `${name} ${temp ? "Temperatures" : "Precipitation"}`,
      sub: `${span}, compared with normal`,
      notes: notes(areas.filter((a) => a.level).length),
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, ask.values), top: hi >= lo ? hi + 1 : lo + 8, labels: 6,
        kick: "Climate Prediction Center", source,
        places: townsOver(stage, (u, v) => Math.min(0, levelAt(stage, grid, u, v)), () => "#ffffff"),
        flags: marks,
        panel: (c, b, t) => tilt(c, b, t, {
          head: `Chance of ${more.toLowerCase()} or ${less.toLowerCase()} than normal`, right: "", edge: vivid((hi >= lo ? up[Math.max(0, hi)] : down[lo]).color, 0.5),
          left: { name: less, steps: down, on: new Set([...seen].filter((l) => l >= 8).map((l) => l - 8)) }, mid: even, midOn: seen.has(0),
          other: { name: more, steps: up, on: new Set([...seen].filter((l) => l > 0 && l < 8).map((l) => l - 1)) }, lines,
        }),
      }),
    };
  },
};

export const drought: Studio = {
  area: LOWER_48,
  seconds,
  options: [{ key: "fly", label: "Fly in to the worst drought", kind: "toggle", motion: true, value: false }, ...LOOK],
  async gather(ask, progress) {
    type Week = { features?: { properties: { DM: number; MapDate: number; ReleaseDate: number }; geometry: Geometry }[] };
    const loading = getJson<Week>("https://services5.arcgis.com/0OTVzJS4K09zlixn/arcgis/rest/services/USDM_current/FeatureServer/0/query?where=1%3D1&outFields=DM,MapDate,ReleaseDate&maxAllowableOffset=0.015&geometryPrecision=3&f=geojson", "The US Drought Monitor", 60);
    loading.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 232), detail: ask.detail }, progress);
    progress("Reading this week's drought map", 0.9);
    const { features } = await loading;
    if (!features?.length) throw new Error("The US Drought Monitor is reloading its map. Try again in a minute.");
    const steps = stepsOf("usdm", ask.colors), date = features[0].properties.MapDate, age = (Date.now() - date) / 86_400_000;
    const areas = features.filter((f) => steps[f.properties.DM]).map((f): Area => ({ level: f.properties.DM, polygons: polygonsOf(f.geometry), color: steps[f.properties.DM].color, opacity: 0.8, raise: 0.12 + 0.22 * f.properties.DM }));
    const painted = paintAreas(stage, areas), grid = levelGrid(stage, areas);
    const pct = steps.map((_, i) => areas.filter((a) => a.level === i).reduce((n, a) => n + shareOf(stage, a) * 100, 0)), share = (from: number) => pct.slice(from).reduce((n, p) => n + p, 0), top = pct.findLastIndex((p) => p >= 0.05), inDrought = share(1);
    const area = stage.selection.kind === "states" && stage.selection.states.length > 45 ? "the Lower 48" : stage.selection.kind === "states" && stage.selection.states.length === 1 ? stage.states.find((s) => s.id === (stage.selection as { states: string[] }).states[0])!.name : "this area";
    const worst = [4, 3, 2].filter((l) => pct[l] >= 0.05).slice(0, 2).map((l): Fact => ({ tag: steps[l].label, color: vivid(steps[l].color, 0.5), text: statesIn(stage, grid.map((x) => (x === l ? 1 : -1)), 1).join(", ").replace(/^([^,]+)$/, "Parts of $1") }));
    const marks = [4, 3].flatMap((l): Flag[] => {
      const spot = pct[l] >= 0.05 ? heartOf(stage, grid, l) : null;
      return spot ? [{ u: spot[0], v: spot[1], value: steps[l].label.split(" ")[0].toUpperCase(), words: "drought", size: 36, color: steps[l].color }] : [];
    }).slice(0, 1);
    const small = (v: number) => (v > 0 && v < 1 ? "Under 1%" : `${Math.round(v)}%`);
    return {
      title: "US Drought Monitor",
      sub: inDrought > 0 ? `${small(inDrought)} of ${area} is in drought this week` : `No drought in ${area} this week`,
      notes: [age > 11 ? `This map is from ${day(date, true)}, so a newer one may be out. Check before posting.` : "", backup(stage)].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, ask.values), top: Math.max(0, top), labels: 7,
        close: ask.values.fly && top >= 2 ? closeUp(stage, (i) => grid[i] >= Math.max(2, top - 1)) : null,
        kick: "Weekly drought map", source: `NDMC, USDA, NOAA · Conditions as of ${day(date, true)}`,
        places: townsOver(stage, (u, v) => Math.min(1, levelAt(stage, grid, u, v)), () => "#ffffff"),
        flags: marks,
        panel(c, b, t) {
          const { u } = c;
          frame(c, b.x, b.y, b.w, b.h, vivid(steps[Math.max(0, top)].color, 0.5));
          heading(c, b, `Share of ${area}`);
          tiles(c, { x: b.x + 24 * u, y: b.y + 50 * u, w: b.w - 48 * u, h: 92 * u }, t, steps.map((s, i) => ({ label: s.label, count: pct[i], color: s.color, unit: "%" })), 5, 1);
          facts(c, b.x + 24 * u, b.y + 174 * u, b.w - 48 * u, t - 2.6, worst.length ? worst : [{ tag: "No severe drought", color: "#8fe3b0", text: `Nothing worse than ${top < 0 ? "normal" : steps[top].label.toLowerCase()} here` }]);
        },
      }),
    };
  },
};
