/** Power outages by county, from the power companies' own outage maps (collected every 30 minutes by the Weather Center). */
import { getJson } from "../fetch";
import { levelAt, levelGrid, paintAreas, polygonsOf, vivid, type Area, type Geometry } from "../maps/areas";
import { counter, frame, heading, keys, ranks } from "../maps/board";
import { drapeAreas } from "../maps/build";
import { closeUp, mapFilm, townsOver } from "../maps/film";
import { stepsOf } from "../maps/palettes";
import { alpha, GOLD } from "../broadcast";
import { onMask } from "../severe";
import { loadStage, mapLayout } from "../stage";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

type File = {
  built: string; utilities: { name: string; out: number }[]; missing: string[];
  counties: Record<string, [name: string, state: string]>;
  rows: [fips: string, utility: string, out: number, served: number | null, back: string | null][];
  geo: Record<string, Geometry>;
};
const LIMITS = [1, 100, 1000, 10_000, 50_000];
const n = (v: number) => v.toLocaleString("en-US");

export const outages: Studio = {
  area: LOWER_48,
  seconds: { choices: [8, 12, 20], value: 12 },
  options: [
    { key: "rank", label: "Rank counties by", kind: "choice", choices: [{ value: "out", label: "Customers out" }, { value: "share", label: "Share of customers out" }], value: "out" },
    { key: "fly", label: "Fly in to the hardest-hit area", kind: "toggle", motion: true, value: true },
    { key: "lift", label: "County height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const loading = getJson<File>("https://raw.githubusercontent.com/JeremyJ614/Weather/outages/outages.json", "The power outage feed", 10);
    loading.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 270), detail: ask.detail }, progress);
    progress("Reading the outages", 0.9);
    const file = await loading, steps = stepsOf("outage", ask.colors), { selection } = stage;
    const by = new Map<string, { out: number; served: number; known: boolean; companies: Set<string> }>();
    for (const [fips, company, out, served] of file.rows) {
      const c = by.get(fips) ?? { out: 0, served: 0, known: true, companies: new Set<string>() };
      c.out += out;
      if (served === null) c.known = false;
      else c.served += served;
      c.companies.add(company);
      by.set(fips, c);
    }
    const inside = (fips: string) => {
      if (selection.kind === "states") return selection.states.includes(file.counties[fips]?.[1]);
      return !!file.geo[fips] && polygonsOf(file.geo[fips]).some((p) => p[0].some(([lon, lat]) => onMask(stage, lon, lat)));
    };
    const here = [...by].filter(([fips]) => inside(fips)), hit = here.filter(([, c]) => c.out > 0);
    const covered = new Set(here.map(([fips]) => file.counties[fips][1])), companies = new Set(here.flatMap(([, c]) => [...c.companies]));
    if (!here.length) throw new Error("None of the power companies in this feed serve that area. Pick another state.");
    const total = hit.reduce((a, [, c]) => a + c.out, 0), share = (c: { out: number; served: number; known: boolean }) => (c.known && c.served > 200 ? c.out / c.served : 0);
    // Height follows the count smoothly; color follows the plain bands.
    const band = (out: number) => LIMITS.findLastIndex((x) => out >= x), step = (out: number) => Math.min(11, Math.floor(Math.log10(out) * 2.4)), groups = new Map<number, Area>();
    for (const [fips, c] of hit) {
      if (!file.geo[fips]) continue;
      const level = step(c.out), key = level * 10 + band(c.out), had = groups.get(key), polygons = polygonsOf(file.geo[fips]);
      if (had) had.polygons.push(...polygons);
      else groups.set(key, { level: key, polygons, color: steps[band(c.out)].color, opacity: [0.34, 0.6, 0.88, 0.95, 0.95][band(c.out)], raise: 0.03 + 0.97 * (level / 11) ** 1.7, plain: band(c.out) < 2 });
    }
    const areas = [...groups.values()], painted = paintAreas(stage, areas), grid = levelGrid(stage, areas), top = Math.max(0, ...areas.map((a) => a.level));
    const byShare = ask.values.rank === "share";
    const list = [...hit].sort(([, a], [, b]) => (byShare ? share(b) - share(a) : b.out - a.out)).slice(0, 5).map(([fips, c]) => {
      const [name, state] = file.counties[fips];
      return { label: `${name}, ${state}`, note: byShare ? `${n(c.out)} out` : share(c) ? `${share(c) < 0.01 ? "under 1" : Math.round(share(c) * 100)}% of customers` : "", value: byShare ? share(c) : c.out, text: byShare ? `${(share(c) * 100).toFixed(share(c) < 0.1 ? 1 : 0)}%` : n(c.out), color: steps[Math.max(0, band(c.out))].color };
    });
    const built = Date.parse(file.built), hours = (Date.now() - built) / 3_600_000, when = new Date(built);
    const stamp = `${when.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" })}`;
    const absent = selection.kind === "states" ? selection.states.filter((s) => !covered.has(s)).length : 0;
    return {
      title: total ? `${n(total)} Without Power` : "Power Outages",
      sub: total ? `Customers out, reported by ${companies.size} power ${companies.size === 1 ? "company" : "companies"} in ${covered.size} ${covered.size === 1 ? "state" : "states"}` : "The power companies covered here report no outages right now",
      notes: [
        hours > 3 ? `These counts are ${Math.round(hours)} hours old. Don't post them as current.` : "",
        absent ? `${absent} of the chosen states have no power company in this feed, so they stay blank. The real total is higher.` : "Smaller power companies aren't in this feed, so the real total can be higher.",
        file.missing.length ? `Not answering this time: ${file.missing.join(", ")}.` : "",
        stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : "",
      ].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, ask.values, 0.5), top, labels: 8,
        close: ask.values.fly && areas.length ? closeUp(stage, (i) => grid[i] >= Math.max(70, top - 15)) : null,
        kick: "Power outages · Live", source: `Power company outage maps · ${stamp}`,
        places: townsOver(stage, (u, v) => Math.min(1.5, levelAt(stage, grid, u, v) / 40), () => "#ffffff"),
        panel(c, b, t) {
          const { g, u } = c, left = b.w * 0.36, hot = steps[Math.max(0, band(Math.max(1, ...hit.map(([, x]) => x.out))))].color;
          frame(c, b.x, b.y, b.w, b.h, total ? vivid(hot, 0.5) : GOLD);
          heading(c, b, "Without power now", byShare ? "HIGHEST SHARE OUT" : "HARDEST HIT COUNTIES");
          counter(c, b.x + 24 * u, b.y + 132 * u, left - 40 * u, t - 0.9, total, "customers out", hot);
          g.save();
          g.font = `500 ${18 * u}px ${c.font.body}`;
          g.fillStyle = alpha("#f4efe2", 0.75);
          g.fillText(`${n(hit.length)} ${hit.length === 1 ? "county" : "counties"} with outages`, b.x + 24 * u, b.y + 194 * u, left - 40 * u);
          g.fillStyle = alpha(GOLD, 0.25);
          g.fillRect(b.x + left, b.y + 52 * u, 1.5 * u, 158 * u);
          g.restore();
          ranks(c, { x: b.x + left + 24 * u, y: b.y + 48 * u, w: b.w - left - 48 * u, h: 172 * u }, t - 1.4, list);
          keys(c, b.x + 24 * u, b.y + b.h - 24 * u, b.w - 40 * u, t - 2, steps.map((s) => ({ label: s.label.replace(" out", ""), color: s.color })));
        },
      }),
    };
  },
};
