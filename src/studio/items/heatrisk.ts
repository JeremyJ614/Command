/** The National Weather Service's HeatRisk scale: one day or the worst of the week, with a week for each town. */
import { TEXT, alpha, ease } from "../broadcast";
import { getJson } from "../fetch";
import { vivid } from "../maps/areas";
import { frame, heading } from "../maps/board";
import { onStage } from "../maps/build";
import { mapFilm, type Place } from "../maps/film";
import { stepsOf } from "../maps/palettes";
import { DrapeScene } from "../maps/scene";
import { fieldAt, fieldFrame, inArea, ramp, readValues, smoothField, spacedTowns, type Classes } from "../raster";
import { loadStage, mapLayout } from "../stage";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

const SERVICE = "https://mapservices.weather.noaa.gov/experimental/rest/services/NWS_HeatRisk/ImageServer", WHO = "The HeatRisk forecast", EARTH = 6378137;
type Rasters = { features: { attributes: { objectid: number; category: number; name: string; idp_validtime: number; idp_filedate: number } }[] };
type Samples = { samples?: { locationId: number; rasterId: number; value: string }[] };
const WORDS = ["Little to none", "Minor", "Moderate", "Major", "Extreme"], WHOM = ["Safe for nearly everyone", "Hard on people very sensitive to heat", "Hard on many without shade, water or cooling", "Dangerous for anyone without cooling and water", "Dangerous for everyone, day and night"];

export const heatRisk: Studio = {
  area: LOWER_48,
  seconds: { choices: [8, 12, 20], value: 12 },
  options: [
    { key: "day", label: "Day on the map", kind: "choice", choices: [{ value: "worst", label: "Worst of the 7 days" }, ...Array.from({ length: 7 }, (_, i) => ({ value: String(i + 1), label: i ? `Day ${i + 1}` : "Today" }))], value: "worst" },
    { key: "lift", label: "Color height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const v = ask.values, listing = getJson<Rasters>(`${SERVICE}/query?where=category%3D1&outFields=objectid,category,name,idp_validtime,idp_filedate&returnGeometry=false&f=json`, WHO, 20);
    listing.catch(() => {});
    const stage = await loadStage({ selection: ask.selection, style: ask.style, layout: mapLayout(ask.ratio, 330), detail: ask.detail }, progress);
    progress("Reading the heat forecast", 0.88);
    const days = (await listing).features.map((f) => f.attributes).filter((a) => /^HeatRisk_\d_/.test(a.name)).sort((a, b) => a.idp_validtime - b.idp_validtime).slice(0, 7);
    if (!days.length) throw new Error("The HeatRisk forecast is being replaced. Try again in a few minutes.");
    // Each day runs 12Z to 12Z, so its name comes from midday.
    const dayOf = (ms: number, long = false) => new Date(ms + 6 * 3_600_000).toLocaleDateString("en-US", { weekday: long ? "long" : "short" });
    const one = Math.min(days.length, Number(v.day) || 0), grids = await Promise.all((one ? [days[one - 1]] : days).map((d) => readValues(stage, SERVICE, d.objectid, 4, WHO)));
    const worst: Classes = { ...grids[0], cls: grids[0].cls.map((_, i) => Math.max(...grids.map((q) => q.cls[i]))) }, field = smoothField(worst, [0, 1, 2, 3, 4], 2, 2);
    if (!worst.cls.some((x) => x >= 0)) throw new Error("The HeatRisk forecast came back empty. Try again in a few minutes.");
    const steps = stepsOf("heatrisk", ask.colors), c5 = steps.map((s) => s.color), tone = ramp([0, 0.45, 0.55, 1.45, 1.55, 2.45, 2.55, 3.45, 3.55, 4], [c5[0], c5[0], c5[1], c5[1], c5[2], c5[2], c5[3], c5[3], c5[4], c5[4]]);
    const painted = fieldFrame(field, (x) => [...tone(x), x < 0.5 ? 0.3 : 0.76], (x) => 0.04 + x * 0.24);

    const spots = spacedTowns(stage, 14, 0.15, (a, b) => !Number.isNaN(fieldAt(field, a, b)));
    const points = spots.map((s) => [(s.lon * Math.PI * EARTH) / 180, EARTH * Math.log(Math.tan(Math.PI / 4 + (s.lat * Math.PI) / 360))].map(Math.round));
    const got = spots.length ? await getJson<Samples>(`${SERVICE}/getSamples?geometry=${encodeURIComponent(JSON.stringify({ points, spatialReference: { wkid: 3857 } }))}&geometryType=esriGeometryMultipoint&returnFirstValueOnly=false&sampleCount=${points.length}&outFields=name&f=json`, WHO, 20) : {};
    const towns = spots.map((s, i) => ({ ...s, week: days.map((d) => { const x = parseFloat(got.samples?.find((q) => q.locationId === i && q.rasterId === d.objectid)?.value ?? ""); return x >= 0 && x <= 4 ? x : -1; }) })).filter((s) => s.week.some((x) => x >= 0));
    const show = (w: number[]) => (one ? w[one - 1] : Math.max(...w)), rows = [...towns].sort((a, b) => show(b.week) - show(a.week) || b.week.reduce((n, x) => n + x, 0) - a.week.reduce((n, x) => n + x, 0)).slice(0, 5);
    let top = 0;
    worst.cls.forEach((l, i) => { if (l > top && inArea(stage, ((i % worst.cols) + 0.5) / worst.cols, (Math.floor(i / worst.cols) + 0.5) / worst.rows)) top = l; });
    const filed = days[0].idp_filedate;
    return {
      title: one === 1 ? "Today's Heat Risk" : one ? `${dayOf(days[one - 1].idp_validtime, true)}'s Heat Risk` : "Heat Risk This Week",
      sub: one ? "How dangerous the heat is, from little to extreme" : `The worst day at each place, ${dayOf(days[0].idp_validtime, true)} to ${dayOf(days[days.length - 1].idp_validtime, true)}`,
      notes: [Date.now() - filed > 36 * 3_600_000 ? "This HeatRisk forecast is over a day old. Check before posting." : "", top === 0 ? "There's little to no heat risk on this map, and the page says so." : "", stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film: (o) => mapFilm({
        ...o, stage, scene: new DrapeScene({ ...onStage(stage, v), lift: 0.24 * Number(v.lift ?? 1), frames: [painted], heightCols: field.cols, heightRows: field.rows, edges: [] }), top: 99, labels: 8,
        kick: "National Weather Service · HeatRisk", source: `NOAA NWS · Updated ${new Date(filed).toLocaleString("en-US", { weekday: "short", hour: "numeric" })}`,
        places: towns.filter((s) => show(s.week) >= 0).map((s, i): Place => ({ name: s.name, u: s.u, v: s.v, rank: 20 - i + show(s.week) * 2, color: vivid(c5[show(s.week)], 0.55) })),
        panel(c, b, t) {
          const { g, u, font } = c, pad = 24 * u, nameW = 196 * u, n = days.length, gap = 7 * u, w = (b.w - pad * 2 - nameW - gap * (n - 1)) / n, x0 = b.x + pad + nameW, y0 = b.y + 58 * u, h = 34 * u;
          frame(c, b.x, b.y, b.w, b.h, vivid(c5[top], 0.5));
          g.save();
          g.textBaseline = "alphabetic";
          g.textAlign = "left";
          heading(c, { ...b, w: nameW }, "The week");
          days.forEach((d, i) => {
            const on = one === i + 1, x = x0 + i * (w + gap);
            g.textAlign = "center";
            g.font = `800 ${21 * u}px ${font.display}`;
            g.fillStyle = on ? "#fff" : alpha(TEXT, 0.82);
            g.fillText((i ? dayOf(d.idp_validtime) : "Today").toUpperCase(), x + w / 2, b.y + 36 * u);
            if (on) { g.fillStyle = "#f5c86b"; g.fillRect(x + w / 2 - 18 * u, b.y + 43 * u, 36 * u, 3 * u); }
          });
          rows.forEach((r, j) => {
            const y = y0 + j * (h + 7 * u);
            g.globalAlpha = ease((t - 0.8 - j * 0.1) / 0.5);
            g.textAlign = "left";
            g.textBaseline = "middle";
            g.font = `800 ${24 * u}px ${font.display}`;
            g.fillStyle = "#fff";
            g.fillText(r.name, b.x + pad, y + h / 2, nameW - 12 * u);
            r.week.forEach((l, i) => {
              const k = ease((t - 1 - j * 0.08 - i * 0.07) / 0.6), x = x0 + i * (w + gap), col = l < 0 ? "#2a3350" : c5[l], dim = one && one !== i + 1 ? 0.55 : 1;
              g.globalAlpha = k * dim;
              const fill = g.createLinearGradient(0, y, 0, y + h);
              fill.addColorStop(0, vivid(col, 0.5));
              fill.addColorStop(1, alpha(col, 0.72));
              g.fillStyle = fill;
              g.shadowColor = vivid(col, 0.5);
              g.shadowBlur = l > 1 ? (6 + l * 4) * u : 0;
              g.beginPath();
              g.roundRect(x, y + ((1 - k) * h) / 2, w, h * k, 8 * u);
              g.fill();
              g.shadowBlur = 0;
              g.textAlign = "center";
              g.font = `800 ${20 * u}px ${font.display}`;
              g.fillStyle = l === 3 || l === 4 || l < 0 ? "#fff" : "#10131f";
              g.fillText(l < 0 ? "—" : WORDS[l] === "Little to none" ? "Little" : WORDS[l], x + w / 2, y + h / 2 + u, w - 8 * u);
            });
          });
          g.globalAlpha = ease((t - 2.2) / 0.6);
          g.textBaseline = "alphabetic";
          g.textAlign = "left";
          const y = b.y + b.h - 24 * u, tag = top ? `${WORDS[top]} is the highest here` : "Little to no heat risk";
          g.font = `800 ${23 * u}px ${font.display}`;
          g.fillStyle = vivid(c5[top], 0.55);
          g.fillText(tag.toUpperCase(), b.x + pad, y);
          const off = g.measureText(tag.toUpperCase()).width + 14 * u;
          g.font = `500 ${20 * u}px ${font.body}`;
          g.fillStyle = TEXT;
          g.fillText(WHOM[top], b.x + pad + off, y, b.w - pad * 2 - off);
          g.restore();
        },
      }),
    };
  },
};
