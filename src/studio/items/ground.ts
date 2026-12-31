/** What the ground has taken in: rain against normal, and how wet the soil is. */
import { TEXT, alpha, clamp, ease, halo, type Ctx } from "../broadcast";
import { vivid } from "../maps/areas";
import { frame, heading } from "../maps/board";
import { onStage } from "../maps/build";
import { mapFilm, type Place } from "../maps/film";
import { stepsOf } from "../maps/palettes";
import { DrapeScene } from "../maps/scene";
import { areaName, fieldAt, fieldFrame, identify, ramp, readClasses, shareWhere, smoothField, spacedTowns } from "../raster";
import { loadStage, mapLayout } from "../stage";
import { LOWER_48 } from "./spc";
import type { Option, Studio } from "./types";

const OBS = "https://mapservices.weather.noaa.gov/raster/rest/services/obs/";
const seconds = { choices: [8, 12, 20], value: 12 };
const LOOK: Option[] = [
  { key: "lift", label: "Color height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
];
type Box = { x: number; y: number; w: number; h: number };
const heights = (lift: unknown) => 0.26 * Number(lift ?? 1);

/** NOAA's classes for each length of time, wettest first: the layer for inches and the one for percent. */
const D30 = [8, 5, 4, 3, 2, 1, 0.5, -0.5, -1, -2, -3, -4, -5, -8], D90 = [16, 12, 8, 6, 4, 2, 1, -1, -2, -4, -6, -8, -12, -16], D180 = [20, 16, 12, 8, 6, 4, 2, -2, -4, -6, -8, -12, -16, -20], PCT = [600, 400, 300, 200, 150, 125, 110, 100, 90, 75, 50, 25, 10, 5, 0.01];
const SPAN: Record<string, { words: string; dep: number; pct: number; edges: number[] }> = {
  "7": { words: "the past 7 days", dep: 162, pct: 215, edges: D30 }, "14": { words: "the past 14 days", dep: 170, pct: 223, edges: D30 },
  "30": { words: "the past 30 days", dep: 174, pct: 227, edges: D30 }, "60": { words: "the past 60 days", dep: 178, pct: 231, edges: D90 },
  "90": { words: "the past 90 days", dep: 182, pct: 235, edges: D90 }, "180": { words: "the past 180 days", dep: 190, pct: 243, edges: D180 },
  "365": { words: "the past year", dep: 194, pct: 247, edges: D180 }, month: { words: "this month so far", dep: 198, pct: 251, edges: D30 }, year: { words: "this year so far", dep: 202, pct: 255, edges: D180 },
};
const DEP = ["#fa00fa", "#a338e1", "#7d4be1", "#001496", "#14c8fa", "#00640a", "#00fa14", "#dcdcdc", "#f2faa0", "#fafa00", "#ffd966", "#fa9600", "#fa0000", "#af0000", "#810909"];
const middles = (edges: number[]) => [edges[0] * 1.15, ...edges.slice(1).map((e, i) => (e + edges[i]) / 2), edges[edges.length - 1] * (edges[edges.length - 1] < 0 ? 1.15 : 0.5)];
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}″`;

export const rainDeparture: Studio = {
  area: LOWER_48,
  seconds,
  options: [
    { key: "span", label: "Time", kind: "choice", choices: [{ value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "30", label: "30 days" }, { value: "60", label: "60 days" }, { value: "90", label: "90 days" }, { value: "180", label: "180 days" }, { value: "365", label: "1 year" }, { value: "month", label: "Month so far" }, { value: "year", label: "Year so far" }], value: "30" },
    { key: "show", label: "Compare by", kind: "choice", choices: [{ value: "dep", label: "Inches above or below" }, { value: "pct", label: "Percent of normal" }], value: "dep" },
    { key: "towns", label: "Towns in the panel", kind: "choice", choices: [{ value: "big", label: "Biggest" }, { value: "far", label: "Furthest from normal" }], value: "big" },
    ...LOOK,
  ],
  async gather(ask, progress) {
    const v = ask.values, span = SPAN[String(v.span)] ?? SPAN["30"], pct = v.show === "pct", what = "NOAA's rain analysis", service = `${OBS}rfc_qpe/MapServer`;
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 296), detail: ask.detail }, progress);
    progress("Reading the rain totals", 0.88);
    const edges = pct ? PCT : span.edges, colors = pct ? [...DEP, "#472b2c"] : DEP;
    const field = smoothField(await readClasses(stage, service, pct ? span.pct : span.dep, colors, ["#7d7d7d"], what), middles(edges));
    if (!field.v.some((x) => !Number.isNaN(x))) throw new Error("NOAA's rain analysis came back empty. Try again in a few minutes.");
    // Dry side and wet side on one ruler, -1 to 1, so the colors and heights match either way of comparing.
    const far = pct ? 300 : edges[1], dryEnd = pct ? 0 : -edges[1], lean = (x: number) => (pct ? (x >= 100 ? clamp((x - 100) / (far - 100)) : -clamp((100 - x) / 100)) : Math.min(1, Math.max(-1, x / far)));
    const dry = stepsOf("raindry", ask.colors).map((s) => s.color), wet = stepsOf("rainwet", ask.colors).map((s) => s.color), at = [0.07, 0.25, 0.5, 0.75, 1], wetTone = ramp(at, wet), dryTone = ramp(at, dry);
    const tone = (x: number) => { const k = lean(x), a = Math.abs(k); return [...(k < 0 ? dryTone : wetTone)(a), 0.2 + 0.62 * clamp(a / 0.16)]; };
    const hex = (x: number) => `#${tone(x).slice(0, 3).map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
    const painted = fieldFrame(field, tone, (x) => Math.abs(lean(x)) ** 0.9);

    progress("Reading exact totals for towns", 0.95);
    const spots = spacedTowns(stage, 14, 0.15, (a, b) => !Number.isNaN(fieldAt(field, a, b)));
    const read = (await Promise.all(spots.map(async (s) => { const [d, p] = await identify(service, [span.dep, span.pct], s.lon, s.lat, what).catch(() => [{ value: NaN }, { value: NaN }]); return { ...s, dep: d.value, pct: p.value }; }))).filter((s) => !Number.isNaN(s.dep) && !Number.isNaN(s.pct));
    const rows = (v.towns === "far" ? [...read].sort((a, b) => Math.abs(b.dep) - Math.abs(a.dep)) : read).slice(0, 5).sort((a, b) => b.dep - a.dep);
    const most = Math.max(1, ...rows.map((r) => Math.abs(r.dep))), under = Math.round(100 * shareWhere(stage, field, (x) => (pct ? x < 90 : x <= edges[7]))), over = Math.round(100 * shareWhere(stage, field, (x) => (pct ? x > 110 : x >= edges[6]))), drier = under >= over, name = areaName(stage);
    const scale = pct ? ["0%", "50%", "Normal", "200%", "300%+"] : [`${dryEnd}″`, `${dryEnd / 2}″`, "Normal", `+${far / 2}″`, `+${far}″`];
    return {
      title: "Rain vs. Normal",
      sub: `${pct ? "Percent of normal" : "How far ahead or behind"} for ${span.words}`,
      notes: [read.length < 3 ? "Few towns on this map have exact totals, so the panel is short." : "", stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: new DrapeScene({ ...onStage(stage, v), lift: heights(v.lift), frames: [painted], heightCols: field.cols, heightRows: field.rows, edges: [] }), top: 99, labels: 8,
        kick: "Rain and melted snow", source: "NOAA NWS River Forecast Centers",
        places: read.map((s, i): Place => ({ name: s.name, u: s.u, v: s.v, rank: 20 - i, value: pct ? `${Math.round(s.pct)}%` : signed(s.dep), color: vivid(hex(pct ? s.pct : s.dep), 0.55) })),
        panel(c, b, t) {
          const { g, u, font } = c, lead = vivid(drier ? dry[2] : wet[2], 0.55), split = b.x + 312 * u;
          frame(c, b.x, b.y, b.w, b.h, lead);
          g.save();
          halo(c, `${Math.round((drier ? under : over) * ease((t - 0.9) / 1.4))}%`, b.x + 26 * u, b.y + 112 * u, { font: `800 ${98 * u}px ${font.display}`, color: "#fff", glow: lead, align: "left" });
          g.textAlign = "left";
          g.textBaseline = "alphabetic";
          g.font = `500 ${20 * u}px ${font.body}`;
          g.fillStyle = TEXT;
          g.fillText(`of ${name} is`, b.x + 28 * u, b.y + 148 * u, 250 * u);
          g.font = `800 ${31 * u}px ${font.display}`;
          g.fillStyle = lead;
          g.fillText(drier ? "DRIER THAN NORMAL" : "WETTER THAN NORMAL", b.x + 28 * u, b.y + 182 * u, 252 * u);
          // Five towns on a balance: short to the left, ahead to the right.
          const x0 = split + 178 * u, x1 = b.x + b.w - 116 * u, mid = (x0 + x1) / 2, half = (x1 - x0) / 2 - 6 * u;
          g.strokeStyle = "rgba(255,255,255,0.35)";
          g.lineWidth = 1.5 * u;
          g.beginPath();
          g.moveTo(mid, b.y + 26 * u);
          g.lineTo(mid, b.y + 212 * u);
          g.stroke();
          rows.forEach((r, i) => {
            const y = b.y + (42 + i * 37) * u, k = ease((t - 1.1 - i * 0.13) / 0.9), len = half * (Math.abs(r.dep) / most) * k, col = hex(pct ? r.pct : r.dep), left = r.dep < 0;
            g.globalAlpha = ease((t - 0.9 - i * 0.13) / 0.5);
            g.textBaseline = "middle";
            g.textAlign = "left";
            g.font = `800 ${23 * u}px ${font.display}`;
            g.fillStyle = "#fff";
            g.fillText(r.name, split, y, 170 * u);
            const grad = g.createLinearGradient(mid, 0, left ? mid - len - 1 : mid + len + 1, 0);
            grad.addColorStop(0, alpha(vivid(col, 0.4), 0.35));
            grad.addColorStop(1, vivid(col, 0.4));
            g.fillStyle = grad;
            g.shadowColor = vivid(col, 0.5);
            g.shadowBlur = 12 * u;
            g.beginPath();
            g.roundRect(left ? mid - len : mid, y - 11 * u, Math.max(3 * u, len), 22 * u, left ? [11 * u, 0, 0, 11 * u] : [0, 11 * u, 11 * u, 0]);
            g.fill();
            g.shadowBlur = 0;
            g.textAlign = "right";
            g.font = `800 ${25 * u}px ${font.display}`;
            g.fillStyle = vivid(col, 0.62);
            g.fillText(pct ? `${Math.round(r.pct)}%` : signed(r.dep), b.x + b.w - 26 * u, y, 92 * u);
          });
          g.globalAlpha = 1;
          const y = b.y + b.h - 58 * u, w = b.w - 52 * u, x = b.x + 26 * u, bar = g.createLinearGradient(x, 0, x + w, 0);
          for (let i = 0; i <= 40; i++) { const k = (i / 40) * 2 - 1, col = k < 0 ? dryTone(-k) : wetTone(k), a = Math.abs(k) < 0.04 ? 0.35 : 1; bar.addColorStop(i / 40, `rgba(${col.map(Math.round).join(",")},${a})`); }
          g.fillStyle = bar;
          g.beginPath();
          g.roundRect(x, y, w, 15 * u, 7.5 * u);
          g.fill();
          g.textBaseline = "alphabetic";
          g.font = `700 ${15 * u}px ${font.mono}`;
          g.fillStyle = alpha(TEXT, 0.85);
          scale.forEach((s, i) => { g.textAlign = i === 0 ? "left" : i === 4 ? "right" : "center"; g.fillText(s, x + (w * i) / 4, y + 38 * u); });
          g.restore();
        },
      }),
    };
  },
};

const SOIL = ["#a60027", "#c94d3a", "#eb8d52", "#ffbc70", "#ffde96", "#ffffbf", "#dff0d1", "#bce0e0", "#91b4d9", "#606db5", "#323794"], SOIL_MID = [2, 10, 20, 30, 40, 50, 60, 70, 80, 90, 98];
const soilWord = (p: number) => (p < 25 ? "Very dry" : p < 40 ? "Dry" : p < 60 ? "Moist" : p < 80 ? "Wet" : "Soaked");

/** A cut through the ground: grass, soil and the water held in it. */
function core(c: Ctx, b: Box, t: number, i: number, o: { name: string; pct: number; color: string }) {
  const { g, u, font } = c, k = ease((t - 1 - i * 0.12) / 1.1), top = b.y + 20 * u, h = b.h - 72 * u, level = top + h - h * (o.pct / 100) * k;
  g.save();
  g.globalAlpha = ease((t - 0.8 - i * 0.12) / 0.5);
  g.beginPath();
  g.roundRect(b.x, top, b.w, h, 12 * u);
  g.save();
  g.clip();
  const dirt = g.createLinearGradient(0, top, 0, top + h);
  dirt.addColorStop(0, "#5a4028");
  dirt.addColorStop(0.25, "#46301e");
  dirt.addColorStop(1, "#241811");
  g.fillStyle = dirt;
  g.fillRect(b.x, top, b.w, h);
  // Grains of soil, the same every time.
  for (let n = 0; n < 46; n++) {
    const a = Math.sin((n + 1) * 12.9898 + i * 78.233) * 43758.5453, r = Math.sin((n + 7) * 39.346 + i * 11.135) * 24634.6345, fx = a - Math.floor(a), fy = r - Math.floor(r);
    g.fillStyle = n % 3 ? "rgba(0,0,0,0.26)" : "rgba(214,176,128,0.24)";
    g.beginPath();
    g.ellipse(b.x + fx * b.w, top + 14 * u + fy * (h - 14 * u), (1.6 + fx * 2.8) * u, (1.2 + fy * 1.8) * u, fx * 3, 0, Math.PI * 2);
    g.fill();
  }
  const water = g.createLinearGradient(0, level, 0, top + h);
  water.addColorStop(0, alpha(vivid(o.color, 0.5), 0.82));
  water.addColorStop(1, alpha(o.color, 0.55));
  g.fillStyle = water;
  g.shadowColor = vivid(o.color, 0.55);
  g.shadowBlur = 16 * u;
  g.beginPath();
  g.moveTo(b.x, top + h);
  for (let x = 0; x <= 12; x++) g.lineTo(b.x + (b.w * x) / 12, level + Math.sin(x * 0.9 + t * 1.6 + i) * 2.4 * u);
  g.lineTo(b.x + b.w, top + h);
  g.closePath();
  g.fill();
  g.restore();
  g.strokeStyle = alpha(vivid(o.color, 0.5), 0.8);
  g.lineWidth = 1.6 * u;
  g.stroke();
  // Grass, greener where there is water to drink.
  g.strokeStyle = o.pct < 30 ? "#b39a55" : o.pct < 45 ? "#8fa650" : "#58b85a";
  g.lineWidth = 2 * u;
  g.lineCap = "round";
  for (let n = 0; n < 15; n++) {
    const x = b.x + 8 * u + (n * (b.w - 16 * u)) / 14, tall = (8 + 5 * Math.sin(n * 2.4 + i)) * u;
    g.beginPath();
    g.moveTo(x, top + u);
    g.quadraticCurveTo(x, top - tall * 0.6, x + Math.sin(n * 1.7 + t * 0.9) * 4 * u, top - tall);
    g.stroke();
  }
  halo(c, `${Math.round(o.pct * k)}%`, b.x + b.w / 2, top + h / 2 + 15 * u, { font: `800 ${42 * u}px ${font.display}`, color: "#fff", width: 7 });
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.font = `800 ${21 * u}px ${font.display}`;
  g.fillStyle = "#fff";
  g.fillText(o.name, b.x + b.w / 2, top + h + 26 * u, b.w + 8 * u);
  g.font = `500 ${16 * u}px ${font.body}`;
  g.fillStyle = vivid(o.color, 0.6);
  g.fillText(soilWord(o.pct), b.x + b.w / 2, top + h + 47 * u);
  g.restore();
}

export const soil: Studio = {
  area: LOWER_48,
  seconds,
  options: [{ key: "towns", label: "Towns in the panel", kind: "choice", choices: [{ value: "big", label: "Biggest" }, { value: "wet", label: "Wettest ground" }, { value: "dry", label: "Driest ground" }], value: "big" }, ...LOOK],
  async gather(ask, progress) {
    const v = ask.values, what = "The National Water Model", service = `${OBS}NWM_Land_Analysis/MapServer`;
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 318), detail: ask.detail }, progress);
    progress("Reading the soil", 0.88);
    const field = smoothField(await readClasses(stage, service, 3, SOIL, [], what), SOIL_MID);
    if (!field.v.some((x) => !Number.isNaN(x))) throw new Error("The soil map came back empty. Try again in a few minutes.");
    const steps = stepsOf("soil", ask.colors), blend = ramp([10, 28, 45, 60, 75, 95], steps.map((s) => s.color)), hex = (x: number) => `#${blend(x).map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
    const painted = fieldFrame(field, (x) => [...blend(x), 0.74], (x) => clamp((x - 15) / 85));
    progress("Reading exact numbers for towns", 0.95);
    const spots = spacedTowns(stage, 14, 0.15, (a, b) => !Number.isNaN(fieldAt(field, a, b)));
    let stamp = "";
    const read = (await Promise.all(spots.map(async (s) => { const [d] = await identify(service, [3], s.lon, s.lat, what).catch(() => [{ value: NaN, name: "" }]); stamp ||= d.name; return { ...s, pct: d.value * 100 }; }))).filter((s) => !Number.isNaN(s.pct));
    const picked = (v.towns === "wet" ? [...read].sort((a, b) => b.pct - a.pct) : v.towns === "dry" ? [...read].sort((a, b) => a.pct - b.pct) : read).slice(0, 6);
    const m = /(\d{4})(\d\d)(\d\d)T(\d\d)/.exec(stamp), at = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4]) : 0, hours = at ? (Date.now() - at) / 3_600_000 : 0;
    const wet = Math.round(100 * shareWhere(stage, field, (x) => x >= 65)), dry = Math.round(100 * shareWhere(stage, field, (x) => x < 35)), name = areaName(stage);
    return {
      title: "How Wet Is the Ground?",
      sub: `Water in the top 16 inches of soil${at ? `, ${new Date(at).toLocaleString("en-US", { weekday: "long", hour: "numeric" })}` : ""}`,
      notes: [hours > 12 ? `This soil map is ${Math.round(hours)} hours old. Check before posting.` : "", stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: new DrapeScene({ ...onStage(stage, v), lift: heights(v.lift) * 0.6, frames: [painted], heightCols: field.cols, heightRows: field.rows, edges: [] }), top: 99, labels: 8,
        kick: "Soil moisture right now", source: "NOAA National Water Model",
        places: read.map((s, i): Place => ({ name: s.name, u: s.u, v: s.v, rank: 20 - i, value: `${Math.round(s.pct)}%`, color: vivid(hex(s.pct), 0.55) })),
        panel(c, b, t) {
          const { u } = c, lead = wet >= dry ? hex(80) : hex(20), n = Math.max(1, picked.length), gap = 16 * u, w = (b.w - 48 * u - gap * (n - 1)) / n;
          frame(c, b.x, b.y, b.w, b.h, vivid(lead, 0.5));
          heading(c, b, "Share of the soil's space holding water", wet >= dry ? `WET ACROSS ${wet}% OF ${name.toUpperCase()}` : `DRY ACROSS ${dry}% OF ${name.toUpperCase()}`);
          picked.forEach((p, i) => core(c, { x: b.x + 24 * u + i * (w + gap), y: b.y + 50 * u, w, h: b.h - 62 * u }, t, i, { name: p.name, pct: p.pct, color: hex(p.pct) }));
        },
      }),
    };
  },
};
