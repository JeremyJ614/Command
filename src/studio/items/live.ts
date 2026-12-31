/** Live severe weather: every alert on one map, alerts with storm reports, and the owner's build-your-own severe page. */
import { alpha, GOLD } from "../broadcast";
import { toBox } from "../geo";
import { levelAt, levelGrid, paintAreas, vivid, type Area } from "../maps/areas";
import { dots, feed, frame, heading, tiles, type Dot, type Tile } from "../maps/board";
import { drapeAreas } from "../maps/build";
import { SWEEP, mapFilm, townsOver } from "../maps/film";
import { ladder } from "../maps/ladder";
import { stepsOf } from "../maps/palettes";
import { EVENTS, GROUPS, REPORTS, alertAreas, loadAlerts, loadDiscussions, loadReports, onMap, onMask, reportColor, type AlertType, type Group, type Report, type ReportKind } from "../severe";
import { loadStage, mapLayout, type Stage } from "../stage";
import { LOWER_48, outlookAreas } from "./spc";
import type { Ask, Option, Studio } from "./types";

const clock = (t: number) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const stamp = (t: number) => `${new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${clock(t)} ${new Date().toLocaleTimeString("en-US", { timeZoneName: "short" }).split(" ").pop()}`;
const seconds = { choices: [8, 12, 20], value: 12 };
const LOOK: Option[] = [
  { key: "lift", label: "Alert height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
];
const backup = (stage: Stage) => (stage.plate.provider !== "mapbox" ? ["Your map provider didn't answer, so the free backup map is used."] : []);
const REPORT_CHOICES = (Object.keys(REPORTS) as ReportKind[]).map((value) => ({ value, label: REPORTS[value].label }));

const inArea = (stage: Stage, r: Report) => onMask(stage, r.lon, r.lat, 20);
const asDots = (stage: Stage, reports: Report[], ask: Ask): Dot[] => {
  const first = Math.min(...reports.map((r) => r.time)), span = Math.max(1, Math.max(...reports.map((r) => r.time)) - first);
  return [...reports].reverse().sort((a, b) => Number(a.kind === "tornado") - Number(b.kind === "tornado")).map((r) => {
    const [u, v] = toBox(stage.box, r.lon, r.lat);
    return { u, v, color: reportColor(r.kind, ask.colors), size: r.kind === "tornado" ? 9 : 5.5, at: (r.time - first) / span };
  });
};

export const alerts: Studio = {
  area: LOWER_48,
  seconds,
  options: [
    { key: "groups", label: "Show", kind: "many", choices: GROUPS, value: ["warnings", "watches", "advisories"] },
    { key: "exact", label: "Pick exact alert types", kind: "toggle", value: false },
    { key: "events", label: "Alert types", kind: "many", choices: EVENTS.map((e) => ({ value: e.event, label: e.event })), value: EVENTS.filter((e) => e.group === "warnings").map((e) => e.event), when: (v) => v.exact === true },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const exact = ask.values.exact === true, picked = ask.values.events as string[];
    const groups = exact ? GROUPS.map((g) => g.value).filter((g) => EVENTS.some((e) => e.group === g && picked.includes(e.event))) : (ask.values.groups as Group[]);
    if (!groups.length) throw new Error("Tick at least one kind of alert to show.");
    const loading = loadAlerts(groups, ask.colors);
    loading.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 224), detail: ask.detail }, progress);
    progress("Reading the alerts", 0.9);
    const live = await loading, { types, states } = onMap(stage, live.types.filter((t) => !exact || picked.includes(t.event)));
    const areas = alertAreas(stage, types), painted = paintAreas(stage, areas), grid = levelGrid(stage, areas);
    const total = types.reduce((n, t) => n + t.count, 0);
    const word = exact ? "Alerts" : groups.length === 1 ? GROUPS.find((g) => g.value === groups[0])!.label : "Weather Alerts";
    const list: Tile[] = types.map((t) => ({ label: t.event, count: t.count, color: t.color }));
    const shown = list.length > 8 ? [...list.slice(0, 7), { label: `${list.length - 7} more kinds`, count: list.slice(7).reduce((n, t) => n + t.count, 0), color: "#8fa3d8" }] : list;
    return {
      title: total ? `${total} Active ${total === 1 ? word.replace(/s$/, "") : word}` : `No Active ${word}`,
      sub: total ? `In effect across ${states.length} ${states.length === 1 ? "state" : "states"} right now` : "Nothing is in effect on this map right now",
      notes: [...(total ? [] : ["Nothing is in effect for these choices, and the graphic says so."]), ...backup(stage)],
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, ask.values), top: areas.length - 1,
        kick: "National Weather Service · Live", source: `NOAA NWS · ${stamp(live.filed)}`, labels: 8,
        places: townsOver(stage, (u, v) => Math.min(1, levelAt(stage, grid, u, v)), () => "#ffffff"),
        panel(c, b, t) {
          frame(c, b.x, b.y, b.w, b.h, types[0]?.color ? vivid(types[0].color, 0.5) : GOLD);
          heading(c, b, "In effect now", stamp(live.filed));
          const { u } = c, cols = shown.length > 6 ? 4 : shown.length > 4 ? 3 : 2;
          if (shown.length) tiles(c, { x: b.x + 20 * u, y: b.y + 50 * u, w: b.w - 40 * u, h: b.h - 68 * u }, t, shown, cols, Math.ceil(shown.length / cols));
          else feed(c, { x: b.x + 24 * u, y: b.y + 60 * u, w: b.w - 48 * u, h: 60 * u }, t, [], "No alerts of these kinds are in effect.");
        },
      }),
    };
  },
};

export const warnReports: Studio = {
  area: LOWER_48,
  seconds,
  options: [
    { key: "kinds", label: "Reports to show", kind: "many", choices: REPORT_CHOICES, value: ["tornado", "funnel", "hail", "wind", "flood"] },
    { key: "hours", label: "Reports from the last", kind: "choice", choices: [{ value: "6", label: "6 hours" }, { value: "12", label: "12 hours" }, { value: "24", label: "24 hours" }], value: "24" },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const hours = Number(ask.values.hours), loading = Promise.all([loadAlerts(["warnings"], ask.colors), loadReports(hours)]);
    loading.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 296), detail: ask.detail }, progress);
    progress("Reading warnings and reports", 0.9);
    const [live, all] = await loading, { types } = onMap(stage, live.types);
    const reports = all.filter((r) => (ask.values.kinds as string[]).includes(r.kind) && inArea(stage, r));
    const areas = alertAreas(stage, types), painted = paintAreas(stage, areas), grid = levelGrid(stage, areas);
    const total = types.reduce((n, t) => n + t.count, 0), points = asDots(stage, reports, ask);
    const counts = (Object.keys(REPORTS) as ReportKind[]).map((k) => ({ label: REPORTS[k].label, count: reports.filter((r) => r.kind === k).length, color: reportColor(k, ask.colors) })).filter((x) => x.count);
    const right = [...types.slice(0, counts.length > 3 ? 4 : 5).map((t) => ({ label: t.event.replace(" Warning", ""), count: t.count, color: t.color })), ...counts].slice(0, 8);
    return {
      title: `${total} Warnings, ${reports.length} Reports`,
      sub: `Warnings in effect now and storm reports from the last ${hours} hours`,
      notes: [...(total || reports.length ? [] : ["Nothing is in effect or reported here, and the graphic says so."]), ...backup(stage)],
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, ask.values), top: areas.length - 1, labels: 5,
        kick: "Live storm desk", source: `NOAA NWS, Iowa State Mesonet · ${stamp(live.filed)}`,
        places: townsOver(stage, (u, v) => Math.min(0, levelAt(stage, grid, u, v)), () => "#ffffff"),
        over: (c, t, at) => dots(c, t, points, at, SWEEP.to - 0.6, Math.min(4, o.seconds * 0.35)),
        panel(c, b, t) {
          const { g, u } = c, half = b.w * 0.5;
          frame(c, b.x, b.y, b.w, b.h, GOLD);
          heading(c, b, "Latest storm reports", "ON THE MAP");
          g.fillStyle = alpha(GOLD, 0.25);
          g.fillRect(b.x + half, b.y + 52 * u, 1.5 * u, b.h - 70 * u);
          feed(c, { x: b.x + 24 * u, y: b.y + 56 * u, w: half - 48 * u, h: b.h - 72 * u }, t,
            reports.slice(0, 4).map((r) => ({ color: reportColor(r.kind, ask.colors), head: [REPORTS[r.kind].label, r.mag].filter(Boolean).join(" · "), text: `${r.city}, ${r.st}`, time: clock(r.time) })),
            `No reports in the last ${hours} hours.`);
          const box = { x: b.x + half + 20 * u, y: b.y + 52 * u, w: half - 40 * u, h: b.h - 70 * u };
          if (right.length) tiles(c, box, t, right, 2, Math.max(2, Math.ceil(right.length / 2)));
          else feed(c, box, t, [], "No warnings in effect.");
        },
      }),
    };
  },
};

const LAYERS = [
  { value: "outlook", label: "SPC outlook" }, { value: "warnings", label: "Warnings" }, { value: "watches", label: "Watches" }, { value: "advisories", label: "Advisories" },
  { value: "discussions", label: "Mesoscale discussions" }, { value: "reports", label: "Storm reports" },
];
const STORMS = /Tornado|Severe Thunderstorm|Flash Flood|Extreme Wind/;

export const severeLive: Studio = {
  area: LOWER_48,
  seconds,
  options: [
    { key: "layers", label: "Turn layers on or off", kind: "many", choices: LAYERS, value: ["outlook", "warnings", "watches", "discussions", "reports"] },
    { key: "all", label: "Include winter, flood, wind and other alerts", kind: "toggle", value: false, when: (v) => ["warnings", "watches"].some((x) => (v.layers as string[]).includes(x)) },
    { key: "kinds", label: "Reports to show", kind: "many", choices: REPORT_CHOICES, value: ["tornado", "funnel", "hail", "wind"], when: (v) => (v.layers as string[]).includes("reports") },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const on = new Set(ask.values.layers as string[]);
    if (!on.size) throw new Error("Turn on at least one layer to show.");
    const groups = (["warnings", "watches", "advisories"] as Group[]).filter((g) => on.has(g));
    const loading = Promise.all([
      on.has("outlook") ? outlookAreas(1, ask.colors) : null,
      groups.length ? loadAlerts(groups, ask.colors) : null,
      on.has("discussions") ? loadDiscussions() : null,
      on.has("reports") ? loadReports(24) : null,
    ]);
    loading.catch(() => {});
    const count = (on.has("warnings") ? (ask.values.all ? 4 : 3) : 0) + ["watches", "advisories", "discussions", "reports"].filter((x) => on.has(x)).length;
    const rows = on.has("outlook") && count <= 5 ? 1 : 2;
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, on.has("outlook") ? (rows > 1 ? 316 : 262) : 190), detail: ask.detail }, progress);
    progress("Reading live severe weather", 0.9);
    const [spc, live, mds, lsr] = await loading;
    const { types } = onMap(stage, (live?.types ?? []).filter((t) => ask.values.all === true || t.group === "advisories" || STORMS.test(t.event)));
    const reports = (lsr ?? []).filter((r) => (ask.values.kinds as string[]).includes(r.kind) && inArea(stage, r)), points = asDots(stage, reports, ask);
    // Outlook on the ground, alerts standing over it, discussions ringed on top.
    const base: Area[] = (spc?.areas ?? []).map((a) => ({ ...a, opacity: a.opacity * 0.72, raise: a.raise * 0.45 }));
    const over = alertAreas(stage, types, 10);
    const talk: Area[] = (mds ?? []).map((m, i) => ({ level: 90 + i, polygons: m.polygons, color: "#7ce0ff", opacity: 0.2, raise: 0.5, dashed: true }));
    const areas = [...base, ...over, ...talk], painted = paintAreas(stage, areas), grid = levelGrid(stage, areas);
    const steps = stepsOf("spccat", ask.colors), top = spc?.top ?? -1;
    const sum = (test: (t: AlertType) => boolean) => types.filter(test).reduce((n, t) => n + t.count, 0);
    const color = (event: string) => types.find((t) => t.event === event)?.color ?? EVENTS.find((e) => e.event === event)!.color;
    const list: Tile[] = [
      ...(on.has("warnings") ? [
        { label: "Tornado warnings", count: sum((t) => t.event === "Tornado Warning"), color: color("Tornado Warning") },
        { label: "Severe storm warnings", count: sum((t) => t.event === "Severe Thunderstorm Warning"), color: color("Severe Thunderstorm Warning") },
        { label: "Flash flood warnings", count: sum((t) => t.event === "Flash Flood Warning"), color: color("Flash Flood Warning") },
      ] : []),
      ...(on.has("warnings") && ask.values.all ? [{ label: "Other warnings", count: sum((t) => t.group === "warnings" && !/^(Tornado|Severe Thunderstorm|Flash Flood) W/.test(t.event)), color: "#ff8d9b" }] : []),
      ...(on.has("watches") ? [{ label: "Watches", count: sum((t) => t.group === "watches"), color: color("Tornado Watch") }] : []),
      ...(on.has("advisories") ? [{ label: "Advisories", count: sum((t) => t.group === "advisories"), color: "#c9b28a" }] : []),
      ...(on.has("discussions") ? [{ label: "Mesoscale discussions", count: mds!.length, color: "#7ce0ff" }] : []),
      ...(on.has("reports") ? [{ label: "Reports, 24 hours", count: reports.length, color: "#c084fc" }] : []),
    ];
    const filed = live?.filed || Date.now();
    return {
      title: "Severe Weather Right Now",
      sub: [top > 0 ? `${steps[top].label.split(" · ")[0]} risk today` : on.has("outlook") && !spc?.old ? "No severe risk outlined today" : "", types.length ? `${sum(() => true)} ${sum(() => true) === 1 ? "alert" : "alerts"} in effect` : on.has("warnings") ? "no storm warnings in effect" : ""].filter(Boolean).join(", ").replace(/^./, (x) => x.toUpperCase()),
      notes: [...(spc?.old ? ["Today's outlook file is out of date, so the risk areas are left off. Don't post this one."] : []), ...backup(stage)],
      film: (o) => mapFilm({
        ...o, stage, scene: drapeAreas(stage, painted, ask.values), top: over.length ? 10 : Math.max(0, top), labels: 7,
        kick: "Live severe weather", source: `NOAA SPC and NWS · ${stamp(filed)}`,
        places: townsOver(stage, (u, v) => Math.min(1, levelAt(stage, grid, u, v)), () => "#ffffff"),
        over: points.length ? (c, t, at) => dots(c, t, points, at, SWEEP.to - 0.6, Math.min(4, o.seconds * 0.35)) : undefined,
        panel(c, b, t) {
          const { u } = c;
          if (on.has("outlook")) ladder(c, b, t, { head: "Today's threat level", right: top < 0 ? "" : `HIGHEST: ${steps[top].label.split(" · ")[0].toUpperCase()}`, steps, on: new Set(base.map((a) => a.level)), top, lines: [] });
          else {
            frame(c, b.x, b.y, b.w, b.h, GOLD);
            heading(c, b, "In effect now", stamp(filed));
          }
          const y = b.y + (on.has("outlook") ? 154 : 50) * u;
          tiles(c, { x: b.x + 24 * u, y, w: b.w - 48 * u, h: b.y + b.h - y - 18 * u }, t, list, Math.max(2, Math.ceil(list.length / rows)), rows);
        },
      }),
    };
  },
};
