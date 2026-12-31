/** Lake Effect from Space (video): cloud streets rising off the Great Lakes, the radar of the very same minutes, then the snow they left, in 3D. */
import { GOLD, TEXT, ease, panel as glass, pulse, smooth, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { toBox, fromBox } from "../geo";
import { stepsOf } from "../maps/palettes";
import { heading, ranks } from "../maps/board";
import { onStage } from "../maps/build";
import { mapFilm, townsOver } from "../maps/film";
import { DrapeScene, type Frame } from "../maps/scene";
import { tile } from "../painted";
import { paintEcho, radarPast } from "../radar";
import { sharedJson, sharedUrl } from "../shared";
import { pictureFrom } from "../globe";
import { alpha, mix } from "../sky/kit";
import { CloudFrame, visiblePicture } from "../skyview";
import { loadStage, mapLayout } from "../stage";
import type { Studio } from "./types";

type Lake = { id: string; name: string; station: string; at: [number, number]; view: [lat: number, lon: number, miles: number] };
const LAKES: Lake[] = [
  { id: "superior", name: "Superior", station: "9099064", at: [47.6, -87.5], view: [47.3, -88, 165] },
  { id: "michigan", name: "Michigan", station: "9087031", at: [43.8, -87], view: [43.9, -86.5, 165] },
  { id: "huron", name: "Huron", station: "9075014", at: [44.8, -82.4], view: [44.7, -82.2, 140] },
  { id: "erie", name: "Erie", station: "9063020", at: [42.2, -81.2], view: [42.2, -80.4, 125] },
  { id: "ontario", name: "Ontario", station: "9052000", at: [43.6, -77.8], view: [43.6, -77.2, 100] },
];
type Snow = { valid: string; hours: number; box: [number, number, number, number]; nx: number; ny: number; scale: number; max: { inch: number }; towns: { name: string; st: string; lat: number; lon: number; inch: number }[] };
/** Inches where each snow color begins. */
const INCH = [0.1, 1, 3, 6, 12, 24];
const HOUR = 3_600_000;

export const lakeEffect: Studio = {
  area: "none",
  seconds: { choices: [18, 24, 32], value: 24 },
  options: [
    { key: "lake", label: "Lakes", kind: "choice", choices: [{ value: "all", label: "All the Great Lakes" }, ...LAKES.map((l) => ({ value: l.id, label: `Lake ${l.name}` }))], value: "all" },
    { key: "day", label: "Day", kind: "choice", choices: [{ value: "0", label: "Latest daylight" }, { value: "1", label: "A day earlier" }, { value: "2", label: "Two days earlier" }], value: "0" },
    { key: "lift", label: "Cloud and snow height", kind: "range", min: 0.2, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const lake = LAKES.find((l) => l.id === ask.values.lake), [lat, lon, miles] = lake?.view ?? [45, -83.9, 335], d = new Date(), layout = mapLayout(ask.ratio, 230);
    // Good daylight over the lakes: 16:50 to 20:30 UTC, today's once most of it is in.
    let end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 20, 30);
    if (Date.now() < end - 1.6 * HOUR) end -= 24 * HOUR;
    end = Math.min(end - Number(ask.values.day) * 24 * HOUR, Math.floor((Date.now() - 0.7 * HOUR) / 600_000) * 600_000);
    const times = Array.from({ length: 12 }, (_, i) => end - (11 - i) * 20 * 60_000);
    const [stage, snow, water, air] = await Promise.all([
      loadStage({ selection: { kind: "spot", spot: { name: "The lakes", lat, lon }, miles }, style: ask.style, layout, detail: ask.detail }, progress),
      sharedJson<Snow>("lakefx/snow.json", "The snowfall analysis").then(async (m) => ({ m, img: await pictureFrom(await sharedUrl("lakefx/snow.png")) })).catch(() => null),
      Promise.all(LAKES.map((l) => getJson<{ data?: { v: string }[] }>(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=water_temperature&station=${l.station}&date=latest&units=english&format=json&time_zone=gmt`, "The lake sensors", 60).then((r) => (r.data?.[0] ? Number(r.data[0].v) : null)).catch(() => null))),
      getJson<{ current?: { temperature_850hPa?: number } }[]>(`https://api.open-meteo.com/v1/forecast?latitude=${LAKES.map((l) => l.at[0]).join(",")}&longitude=${LAKES.map((l) => l.at[1]).join(",")}&current=temperature_850hPa&temperature_unit=fahrenheit&models=gfs_seamless`, "The model", 60).then((r) => r.map((x) => x.current?.temperature_850hPa ?? null)).catch(() => LAKES.map(() => null)),
    ]);
    let done = 0;
    const moments = (await Promise.all(times.map(async (ms) => {
      const [sky, echo] = await Promise.all([visiblePicture(stage.box, stage.depth, ms, "GOES-East", ask.detail ? 1800 : 1280), radarPast(stage.box, stage.depth, ms)]);
      progress(`Satellite and radar, ${++done} of ${times.length}`, 0.6 + 0.35 * (done / times.length));
      return { ms, sky, echo };
    }))).filter((m) => m.sky);
    if (moments.length < 4) throw new Error("The satellite pictures for that day aren't answering. Try again in a few minutes, or pick another day.");
    const n = moments.length, W = ask.detail ? 1800 : 1280, H = Math.round(W * stage.depth), cols = stage.cols, rows = stage.rows;
    const sky: Frame[] = moments.map((m) => new CloudFrame(m.sky!, stage.box, m.ms, W, H, cols, rows)), both: Frame[] = moments.map((m) => new CloudFrame(m.sky!, stage.box, m.ms, W, H, cols, rows, (g, w, h) => {
      if (!m.echo) return;
      // The clouds dim a little under the radar so the bands stand out.
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = "rgba(14,24,56,0.5)";
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "source-over";
      g.drawImage(paintEcho(m.echo, w, h, ask.colors, undefined, 2), 0, 0);
    }));
    const steps = stepsOf("lakesnow", ask.colors), full = snow?.img ? snowField(snow.m, snow.img) : null, f = stage.focus;
    // The deepest snow inside the picture, not somewhere off it; a bare map says nothing, so the chapter goes when hardly any fell.
    let deep = 0;
    if (full) for (let j = 0; j < 160; j++) for (let i = 0; i < 160; i++) deep = Math.max(deep, full(...fromBox(stage.box, f[0] + ((f[2] - f[0]) * i) / 159, f[1] + ((f[3] - f[1]) * j) / 159)));
    const field = deep >= 1 ? full : null, most = Math.max(6, deep);
    const inchAt = (u: number, v: number) => { if (!field) return 0; const [x, y] = fromBox(stage.box, u, v); return field(x, y); };
    const last: Frame[] = field ? [snowFrame(Math.min(W, 1024), stage.depth, cols, rows, inchAt, most, steps.map((s) => s.color))] : [];
    const towns = (snow?.m.towns ?? []).filter((t) => { const [u, v] = toBox(stage.box, t.lon, t.lat); return u > stage.focus[0] && u < f[2] && v > f[1] && v < f[3]; }).slice(0, 5), top = Math.max(0, ...towns.map((t) => t.inch));
    const rowsOf = LAKES.map((l, i) => ({ ...l, water: water[i], air: air[i] })).filter((l) => l.water !== null);
    const day = new Date(moments[0].ms).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }), valid = snow ? new Date(Date.parse(snow.m.valid.replace("Z", ":00Z"))).toLocaleString("en-US", { weekday: "short", hour: "numeric" }) : "";
    return {
      title: lake ? `Lake ${lake.name} from Space` : "Lake Effect from Space",
      sub: `${day}${field ? ", from cloud streets to the snow on the ground" : ", cloud streets rolling off the lakes"}`,
      notes: [full ? (field ? "" : "Less than an inch of snow fell here in the last two days, so the video stays with the clouds and radar.") : "The snowfall analysis didn't answer, so the snow chapter is left out.", moments.some((m) => !m.echo) ? "Some radar pictures were missing for that day." : "", air.every((a) => a === null) ? "The air temperature over the lakes didn't answer, so only the water shows." : ""].filter(Boolean),
      film(o) {
        const a1 = 1.2, a2 = a1 + (o.seconds - a1) * (field ? 0.34 : 0.48), a3 = field ? a2 + (o.seconds - a1) * 0.34 : o.seconds + 9;
        const scene = new DrapeScene({ ...onStage(stage, ask.values), mask: new Uint8Array(cols * rows).fill(255), solid: 1, lift: 0.3 * Number(ask.values.lift), frames: [...sky, ...both, ...last], heightCols: cols, heightRows: rows, edges: [] });
        // Satellite loop, a cut to the same loop with radar, then a slow melt into the snow.
        const frame = (t: number) => (t < a2 ? Math.min(n - 1.001, ((t - a1) / (a2 - a1 - 0.3)) * (n - 1)) : t < a3 ? n + Math.min(n - 1.001, Math.max(0, ((t - a2) / (a3 - a2 - 0.3)) * (n - 1))) : 2 * n - 1 + smooth((t - a3) / 1.6));
        return mapFilm({
          ...o, stage, scene, top: 99, pitch: 0.74, labels: 0, frame: (t) => Math.max(0, frame(t)),
          kick: "Great Lakes snow machine", source: `GOES East visible, NEXRAD radar${field ? ", NOAA snowfall analysis" : ""} · ${day}`,
          places: townsOver(stage, () => -1, () => "#fff"),
          over(c, t, at) {
            const { g, u, font } = c;
            towns.forEach((x, i) => {
              const k = ease((t - a3 - 1.2 - i * 0.3) / 0.6);
              if (k <= 0) return;
              const [px, py] = at(...toBox(stage.box, x.lon, x.lat)), col = colorOf(x.inch, steps.map((s) => s.color));
              if (i === 0) pulse(c, px, py, t, 0, k);
              g.save();
              g.globalAlpha = k;
              g.textAlign = "center";
              g.lineJoin = "round";
              for (const [text, y, f, w, fill] of [[`${(x.inch * smooth((t - a3 - 1) / 1.6)).toFixed(1)}"`, 40, `800 ${(i ? 38 : 52) * u}px ${font.display}`, 9, "#fff"], [x.name.toUpperCase(), 16, `700 ${18 * u}px ${font.mono}`, 6, mix(col, "#ffffff", 0.55)]] as const) {
                g.font = f; g.lineWidth = w * u; g.strokeStyle = "rgba(4,8,18,0.92)"; g.strokeText(text, px, py - y * u); g.fillStyle = fill; g.fillText(text, px, py - y * u);
              }
              g.restore();
            });
          },
          panel(c, b, t) {
            const { u } = c, tw = 300 * u, gap = 14 * u, act = t < a2 ? 0 : t < a3 ? 1 : 2, i = frame(Math.max(a1, t)) - (act === 1 ? n : 0), k = Math.min(n - 1, Math.max(0, i)), ms = moments[Math.floor(k)].ms + (k % 1) * 20 * 60_000, clock = new Date(Math.round(ms / 300_000) * 300_000);
            tile(c, b.x, b.y, tw, b.h, t - 0.6, act === 2 ? { k: "What fell", v: `${deep.toFixed(1)}"`, sub: `Most in ${snow!.m.hours} hours to ${valid}`, color: steps[3].color } : { k: act ? "Satellite and radar" : "Satellite", v: clock.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }), sub: act ? "The bands come ashore" : "Cloud streets off the lakes", color: act ? "#27d04b" : "#9fc6ff" }, 68);
            c.g.fillStyle = alpha(GOLD, 0.25);
            const px = b.x + 20 * u, pw = tw - 40 * u;
            c.g.fillRect(px, b.y + b.h - 10 * u, pw, 4 * u);
            c.g.fillStyle = GOLD;
            c.g.fillRect(px, b.y + b.h - 10 * u, pw * (act === 2 ? 1 : k / (n - 1)), 4 * u);
            const x = b.x + tw + gap, w = b.w - tw - gap, fade = act === 2 ? ease((t - a3 - 0.3) / 0.7) : 1;
            glass(c, x, b.y, w, b.h, act === 2 ? steps[3].color : GOLD);
            c.g.save();
            c.g.globalAlpha *= fade;
            if (act === 2) {
              heading(c, { x, y: b.y, w, h: b.h }, "Snowiest snowbelt towns", "NOAA ANALYSIS");
              if (top >= 0.1) ranks(c, { x: x + 24 * u, y: b.y + 54 * u, w: w - 48 * u, h: b.h - 68 * u }, t - a3 - 0.6, towns.map((p) => ({ label: `${p.name}, ${p.st}`, value: p.inch, text: `${p.inch.toFixed(1)}"`, color: colorOf(p.inch, steps.map((s) => s.color)) })));
              else line(c, "No measurable snow in the towns downwind.", x + 24 * u, b.y + 110 * u);
            } else engine(c, { x, y: b.y, w, h: b.h }, t, rowsOf);
            c.g.restore();
          },
        });
      },
    };
  },
};

function line(c: Ctx, s: string, x: number, y: number, a = 0.85) {
  c.g.font = `500 ${21 * c.u}px ${c.font.body}`;
  c.g.fillStyle = alpha(TEXT, a);
  c.g.textAlign = "left";
  c.g.fillText(s, x, y);
}

/** Why the lakes make snow: warm water under cold air. About 23 degrees apart is enough. */
function engine(c: Ctx, b: { x: number; y: number; w: number; h: number }, t: number, lakes: { name: string; water: number | null; air: number | null }[]) {
  const { g, u, font } = c, ready = lakes.filter((l) => l.air !== null).length > 0;
  heading(c, b, "The snow machine", ready ? "WATER TO AIR A MILE UP" : "WATER TEMPERATURE");
  if (!lakes.length) return line(c, "The lake sensors aren't reporting right now.", b.x + 24 * u, b.y + 110 * u);
  const cw = (b.w - 40 * u) / lakes.length;
  lakes.forEach((l, i) => {
    const cx = b.x + 20 * u + cw * (i + 0.5), k = ease((t - 1.1 - i * 0.12) / 0.7), gap = l.air === null ? null : l.water! - l.air, on = gap !== null && gap >= 23, col = on ? "#7ce0ff" : "#ffb03b";
    g.save();
    g.globalAlpha *= k;
    g.textAlign = "center";
    g.font = `800 ${24 * u}px ${font.display}`;
    g.fillStyle = "#fff";
    g.fillText(l.name.toUpperCase(), cx, b.y + 78 * u, cw - 8 * u);
    g.font = `800 ${58 * u}px ${font.display}`;
    if (on) { g.shadowColor = col; g.shadowBlur = (12 + 6 * Math.sin(t * 2.6 + i)) * u; }
    g.fillStyle = gap === null ? "#7cc4ff" : col;
    g.fillText(`${Math.round((gap ?? l.water!) * k)}°`, cx, b.y + 136 * u);
    g.shadowBlur = 0;
    g.font = `500 ${16 * u}px ${font.body}`;
    g.fillStyle = alpha(TEXT, 0.8);
    if (gap === null) g.fillText("water", cx, b.y + 164 * u);
    else { g.fillText(`${Math.round(l.water!)}° over ${Math.round(l.air!)}°`, cx, b.y + 164 * u); g.fillStyle = col; g.font = `700 ${15 * u}px ${font.mono}`; g.fillText(on ? "SNOW READY" : "TOO MILD", cx, b.y + 190 * u, cw - 6 * u); }
    g.restore();
  });
  line(c, ready ? "23° or more between water and air builds snow bands." : "Warm lakes feed the clouds whenever cold air crosses them.", b.x + 24 * u, b.y + b.h - 14 * u, 0.7);
}

const colorOf = (inch: number, colors: string[]) => colors[Math.max(0, INCH.reduce((k, v, i) => (inch >= v ? i : k), 0))];
function snowField(m: Snow, img: HTMLImageElement) {
  const g = new OffscreenCanvas(m.nx, m.ny).getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, m.nx, m.ny).data, [w, s, e, n] = m.box, at = (i: number, j: number) => px[(Math.min(m.ny - 1, Math.max(0, j)) * m.nx + Math.min(m.nx - 1, Math.max(0, i))) * 4] / m.scale;
  return (lon: number, lat: number) => {
    if (lon < w || lon > e || lat < s || lat > n) return 0;
    const x = ((lon - w) / (e - w)) * m.nx - 0.5, y = ((n - lat) / (n - s)) * m.ny - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
/** The snow as a raised, colored blanket. */
function snowFrame(w: number, depth: number, cols: number, rows: number, inch: (u: number, v: number) => number, most: number, colors: string[]): Frame {
  const h = Math.round(w * depth), cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!, img = g.createImageData(w, h), rgb = colors.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = inch((x + 0.5) / w, (y + 0.5) / h);
    if (v < 0.05) continue;
    let k = 0;
    while (k + 1 < INCH.length && v >= INCH[k + 1]) k++;
    const f = k + 1 < INCH.length ? Math.max(0, (v - INCH[k]) / (INCH[k + 1] - INCH[k])) : 0, i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) img.data[i + c] = rgb[k][c] + ((rgb[k + 1] ?? rgb[k])[c] - rgb[k][c]) * f;
    img.data[i + 3] = 235 * Math.min(1, v / 0.6);
  }
  g.putImageData(img, 0, 0);
  return { color: cv, height: Uint8Array.from({ length: cols * rows }, (_, i) => 255 * Math.min(1, (inch(((i % cols) + 0.5) / cols, (Math.floor(i / cols) + 0.5) / rows) / most) ** 0.75)) };
}
