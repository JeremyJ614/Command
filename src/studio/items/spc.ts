/** The Storm Prediction Center's outlooks: threat level and each hazard (Days 1-3), and severe probability (Days 1-7). */
import type { Colors } from "@/lib/colors/pick";
import { getJson } from "../fetch";
import { levelAt, levelGrid, paintAreas, polygonsOf, statesIn, vivid, type Area, type Geometry } from "../maps/areas";
import { drapeAreas } from "../maps/build";
import { closeUp, mapFilm, townsOver } from "../maps/film";
import { ladder } from "../maps/ladder";
import { stepsOf, type PaletteId } from "../maps/palettes";
import { REGIONS } from "../places";
import { loadStage, mapLayout } from "../stage";
import type { Ask, Progress, Ready, Studio } from "./types";

type Outlook = { features: { properties: { LABEL?: string; VALID_ISO?: string; EXPIRE_ISO?: string; ISSUE_ISO?: string }; geometry: Geometry }[] };
const SITE = "https://www.spc.noaa.gov/products/";
export const LOWER_48 = { kind: "states" as const, states: REGIONS.find((r) => r.name === "Lower 48")!.states };

const percent = (label: string) => {
  const f = parseFloat(label);
  return Number.isNaN(f) ? null : f <= 1 ? Math.round(f * 100) : Math.round(f);
};
const CATEGORY = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
/** SPC's odds to the five likelihood steps. Tornado odds climb on their own scale. */
const likelihood = (hazard: string, pct: number) => (hazard === "torn" ? [5, 10, 15, 30] : [15, 30, 45, 60]).filter((x) => pct >= x).length;
/** A Level 1 risk is a Level 2 probability, and so on up; Days 4-7 come as percents. */
const chance = (label: string, far: boolean) => {
  if (!far) {
    const c = CATEGORY.indexOf(label);
    return c < 0 ? null : Math.min(4, c);
  }
  const pct = percent(label);
  return pct === null ? null : [5, 15, 30, 45].filter((x) => pct >= x).length;
};

const dayName = (day: number) => (day === 1 ? "Today" : day === 2 ? "Tomorrow" : new Date(Date.now() + (day - 1) * 86_400_000).toLocaleDateString("en-US", { weekday: "long" }));
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(",", "") : "");
const zone = () => new Date().toLocaleTimeString("en-US", { timeZoneName: "short" }).split(" ").pop()!;

/** SPC's own Day 4-8 files can sit unchanged for weeks, so those days come from the NWS map service. */
const NWS = "https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/SPC_wx_outlks/MapServer/";
type Far = { features: { properties: { dn: number | null; label?: string | null; idp_filedate?: number }; geometry: Geometry }[] };
async function readOutlook(day: number, path: string): Promise<Outlook> {
  if (day < 4) return getJson<Outlook>(`${SITE}${path}.lyr.geojson`, "The Storm Prediction Center");
  const far = await getJson<Far>(`${NWS}${17 + day}/query?where=1%3D1&outFields=*&f=geojson`, "The National Weather Service");
  const filed = far.features[0]?.properties.idp_filedate;
  if (!filed) throw new Error("The Day 4 to 7 outlook isn't available right now. Try again in a few minutes.");
  const start = new Date(filed).setUTCHours(12, 0, 0, 0) + (day - 1) * 86_400_000, iso = (t: number) => new Date(t).toISOString();
  return { features: far.features.map(({ properties: p, geometry }) => ({ geometry, properties: { LABEL: p.label ?? (p.dn ? String(p.dn / 100) : ""), ISSUE_ISO: iso(filed), VALID_ISO: iso(start), EXPIRE_ISO: iso(start + 86_400_000) } })) };
}

type Plan = { path: string; palette: PaletteId; head: string; title: string; step: (label: string) => number | null; nothing: string };

/** SPC's shapes as painted levels, and whether the file is still in force. */
function areasOf(features: Outlook["features"], day: number, plan: Pick<Plan, "palette" | "step">, colors?: Colors) {
  const info = features[0]?.properties;
  // SPC can leave an old file up when it has nothing to draw; past its time it is no outlook.
  // The far days are filed daily, so two days without a new one is just as stale.
  const old = !info?.EXPIRE_ISO || Date.parse(info.EXPIRE_ISO) < Date.now() - 3_600_000 || (day > 3 && Date.now() - Date.parse(info.ISSUE_ISO!) > 48 * 3_600_000);
  const steps = stepsOf(plan.palette, colors), found = new Map<number, Area>();
  for (const f of old ? [] : features) {
    const level = plan.step(String(f.properties.LABEL ?? "").trim().toUpperCase()), polygons = polygonsOf(f.geometry);
    if (level === null || !polygons.length) continue;
    const thunder = plan.palette === "spccat" && level === 0;
    const had = found.get(level);
    if (had) had.polygons.push(...polygons);
    else found.set(level, { level, polygons, color: steps[level].color, opacity: thunder ? 0.2 : plan.palette === "sevprob" && !level ? 0.24 : 0.7, raise: thunder ? 0.05 : (0.28 + 0.72 * (level / Math.max(1, steps.length - 1))), dashed: thunder, hatch: plan.palette.endsWith("i") && level > 0 });
  }
  const areas = [...found.values()], top = Math.max(-1, ...found.keys());
  return { areas, top, steps, old, info };
}

const category = (label: string) => (CATEGORY.includes(label) ? CATEGORY.indexOf(label) : null);
/** The threat-level areas alone, for pages that lay other things over them. */
export const outlookAreas = async (day: number, colors?: Colors) => areasOf((await readOutlook(day, `outlook/day${day}otlk_cat`)).features, day, { palette: "spccat", step: category }, colors);

async function draw(ask: Ask, progress: Progress, day: number, plan: Plan): Promise<Ready> {
  const loading = readOutlook(day, plan.path);
  loading.catch(() => {});
  const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 224), detail: ask.detail }, progress);
  progress("Reading the outlook", 0.9);
  const { features } = await loading;
  const { areas, top, steps, old, info } = areasOf(features, day, plan, ask.colors), found = new Set(areas.map((a) => a.level));
  const painted = paintAreas(stage, areas), grid = levelGrid(stage, areas);
  // Thunder alone isn't worth flying to; everything severe is.
  const severe = [...found.keys()].filter((l) => plan.palette !== "spccat" || l > 0).sort((a, b) => a - b)[0] ?? -1;
  const label = (i: number) => steps[i].label.split(" · ")[0];
  const lines = [top, [...found.keys()].filter((l) => l < top).sort((a, b) => b - a)[0]].flatMap((l) => {
    if (l === undefined || l < 0) return [];
    const names = statesIn(stage, grid, l);
    return [{ tag: label(l), color: vivid(steps[l].color, 0.5), text: names.length ? names.join(", ") : "Not over the states on this map" }];
  });
  const said = features.map((f) => String(f.properties.LABEL ?? "").trim()).find((x) => /[a-z]{4}/i.test(x) && !CATEGORY.includes(x.toUpperCase()));
  if (old) lines.push({ tag: "No current outlook", color: "#ffb36b", text: "The newest file for this day is out of date" });
  else if (top < 0) lines.push({ tag: "Nothing outlined", color: "#8fe3b0", text: said ? `SPC: ${said.toLowerCase()}` : plan.nothing });
  if (top === 0 && plan.palette === "spccat") lines.push({ tag: "", color: "#fff", text: "No organized severe storms are outlined" });

  const issued = info?.ISSUE_ISO ? Date.parse(info.ISSUE_ISO) : 0, hours = Math.round((Date.now() - issued) / 3_600_000);
  return {
    title: plan.title,
    sub: old || !info?.VALID_ISO ? `Day ${day} outlook` : `Valid ${when(info.VALID_ISO)} to ${when(info.EXPIRE_ISO)} ${zone()}`,
    notes: [
      issued && hours > (day > 3 ? 30 : 14) ? `This outlook was issued ${hours} hours ago.` : "",
      old ? "The newest file for this day is out of date, so nothing is drawn. Don't post this one." : top < 0 ? "Nothing is outlined for this day, and the graphic says so." : "",
      stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : "",
    ].filter(Boolean),
    film(o) {
      const scene = drapeAreas(stage, painted, ask.values);
      return mapFilm({
        ...o, stage, scene, top: Math.max(top, 0),
        close: ask.values.fly && severe >= 0 ? closeUp(stage, (i) => grid[i] >= severe) : null,
        kick: `Storm Prediction Center · Day ${day}`,
        source: issued ? `NOAA SPC · Issued ${when(info!.ISSUE_ISO)} ${zone()}` : "NOAA Storm Prediction Center",
        places: townsOver(stage, (u, v) => levelAt(stage, grid, u, v), (l) => vivid(steps[l].color, 0.5)),
        panel: (c, box, t) => ladder(c, box, t, { head: `${plan.head} · Day ${day}`, right: top < 0 ? "" : `HIGHEST: ${label(top).toUpperCase()}`, steps, on: found, top, lines }),
      });
    },
  };
}

const LOOK: Studio["options"] = [
  { key: "fly", label: "Fly in to the risk area", kind: "toggle", motion: true, value: true },
  { key: "lift", label: "Risk area height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
];
const days = (n: number) => Array.from({ length: n }, (_, i) => ({ value: String(i + 1), label: `Day ${i + 1}` }));
const seconds = { choices: [8, 12, 20], value: 12 };

export const outlook: Studio = {
  area: LOWER_48,
  seconds,
  options: [
    { key: "day", label: "Day", kind: "choice", choices: days(3), value: "1" },
    { key: "hazard", label: "Hazard", hint: "SPC draws each hazard for Days 1 and 2. Day 3 has the overview only.", kind: "choice", choices: [{ value: "cat", label: "Overview" }, { value: "torn", label: "Tornado" }, { value: "hail", label: "Hail" }, { value: "wind", label: "Wind" }], value: "cat", when: (v) => v.day !== "3" },
    { key: "show", label: "Show", kind: "choice", choices: [{ value: "", label: "Likelihood" }, { value: "i", label: "Intensity or size" }], value: "", when: (v) => v.day !== "3" && v.hazard !== "cat" },
    ...LOOK,
  ],
  gather(ask, progress) {
    const day = Number(ask.values.day), hazard = day === 3 ? "cat" : String(ask.values.hazard), strong = hazard !== "cat" && ask.values.show === "i";
    const word = { cat: "Severe Risk", torn: strong ? "Tornado Intensity" : "Tornado Risk", hail: strong ? "Hail Size" : "Hail Risk", wind: strong ? "Wind Intensity" : "Wind Risk" }[hazard]!;
    return draw(ask, progress, day, {
      path: `outlook/day${day}otlk_${hazard}`,
      palette: (hazard === "cat" ? "spccat" : hazard + (strong ? "i" : "")) as PaletteId,
      head: hazard === "cat" ? "Threat level" : word,
      title: `${dayName(day)}'s ${word}`,
      nothing: `No ${hazard === "cat" ? "thunderstorm" : hazard === "torn" ? "tornado" : hazard === "wind" ? "damaging wind" : "hail"} area is drawn`,
      step(label) {
        if (hazard === "cat") return category(label);
        const cig = /^CIG([123])$/.exec(label), pct = percent(label);
        if (strong) return cig ? Math.min(Number(cig[1]), hazard === "hail" ? 2 : 3) : pct === null ? null : 0;
        return pct === null ? null : likelihood(hazard, pct);
      },
    });
  },
};

export const probability: Studio = {
  area: LOWER_48,
  seconds,
  options: [{ key: "day", label: "Day", kind: "choice", choices: days(7), value: "1" }, ...LOOK],
  gather(ask, progress) {
    const day = Number(ask.values.day), far = day > 3;
    return draw(ask, progress, day, {
      path: `outlook/day${day}otlk_cat`,
      palette: "sevprob",
      head: "Chance of severe storms",
      title: `${dayName(day)}'s Severe Probability`,
      nothing: "No severe area is drawn",
      step: (label) => chance(label, far),
    });
  },
};
