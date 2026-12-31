/** Gridded NOAA maps as real values: a class picture for the whole map, and exact numbers for single towns. */
import { getJson } from "./fetch";
import { toBox } from "./geo";
import type { Frame } from "./maps/scene";
import { REGIONS } from "./places";
import type { Stage } from "./stage";

const EARTH = 6378137 * Math.PI * 2;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** A picture of the stage's map from an ArcGIS service, pixel for pixel. */
async function picture(url: string, w: number, h: number, what: string) {
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (r.ok && r.headers.get("content-type")?.startsWith("image")) {
        const img = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }), g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0);
        img.close();
        return g.getImageData(0, 0, w, h).data;
      }
    } catch { /* tried again below */ }
    if (tries >= 2) throw new Error(`${what} isn't answering right now. Try again in a minute.`);
    await new Promise((ok) => setTimeout(ok, 800 * (tries + 1)));
  }
}
const frameOf = ({ box, depth }: Stage, w: number) => {
  const h = Math.round(w * depth), X = (x: number) => Math.round((x - 0.5) * EARTH), Y = (y: number) => Math.round((0.5 - y) * EARTH);
  return { h, query: `bbox=${X(box.x0)},${Y(box.y1)},${X(box.x1)},${Y(box.y0)}&bboxSR=3857&imageSR=3857&size=${w},${h}&f=image` };
};

export type Classes = { cols: number; rows: number; /** Index of each cell's class, -1 where the map is empty. */ cls: Int8Array };

/** A classified map layer, read back from its own legend colors. */
export async function readClasses(stage: Stage, service: string, layer: number, colors: string[], blank: string[], what: string, cols = 720): Promise<Classes> {
  const { h, query } = frameOf(stage, cols), px = await picture(`${service}/export?${query}&layers=show:${layer}&format=png32&transparent=true`, cols, h, what);
  const known = colors.map(rgb), none = blank.map(rgb), seen = new Map<number, number>(), cls = new Int8Array(cols * h).fill(-1);
  let drawn = 0, strange = 0;
  for (let i = 0; i < cls.length; i++) {
    if (px[i * 4 + 3] < 128) continue;
    const [r, g, b] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]], key = (r << 16) | (g << 8) | b;
    let at = seen.get(key);
    if (at === undefined) {
      const near = (c: number[]) => Math.max(Math.abs(c[0] - r), Math.abs(c[1] - g), Math.abs(c[2] - b)) < 7;
      at = none.some(near) ? -1 : known.findIndex(near);
      if (at < 0 && !none.some(near)) at = -2;
      seen.set(key, at);
    }
    drawn++;
    if (at === -2) strange++;
    else cls[i] = at;
  }
  // A changed legend must never pass as data.
  if (drawn > 500 && strange > drawn * 0.03) throw new Error(`${what} changed its colors, so this map can't be read safely until the app is updated.`);
  return { cols, rows: h, cls };
}

/** One moment of an ArcGIS image service whose pixels are the values themselves (0-250). */
export async function readValues(stage: Stage, service: string, raster: number, most: number, what: string, cols = 720): Promise<Classes> {
  const { h, query } = frameOf(stage, cols), rule = encodeURIComponent(JSON.stringify({ mosaicMethod: "esriMosaicLockRaster", lockRasterIds: [raster] }));
  const px = await picture(`${service}/exportImage?${query}&format=png8&pixelType=U8&interpolation=RSP_NearestNeighbor&renderingRule=${encodeURIComponent('{"rasterFunction":"None"}')}&mosaicRule=${rule}`, cols, h, what), cls = new Int8Array(cols * h).fill(-1);
  for (let i = 0; i < cls.length; i++) if (px[i * 4 + 3] > 127 && px[i * 4] <= most) cls[i] = px[i * 4];
  return { cols, rows: h, cls };
}

export type Field = { cols: number; rows: number; /** NaN off the data. */ v: Float32Array };
/** Classes to a smooth surface: each cell starts at its class's middle value, then neighbors blend. */
export function smoothField({ cols, rows, cls }: Classes, mid: number[], radius = 2, passes = 2): Field {
  let v = new Float32Array(cls.length), w = new Float32Array(cls.length);
  for (let i = 0; i < cls.length; i++) if (cls[i] >= 0) { v[i] = mid[cls[i]]; w[i] = 1; }
  const run = (a: Float32Array, across: boolean) => {
    const out = new Float32Array(a.length), n = across ? cols : rows, lines = across ? rows : cols, step = across ? 1 : cols, skip = across ? cols : 1;
    for (let l = 0; l < lines; l++) {
      let sum = 0;
      const at = (i: number) => a[l * skip + Math.min(n - 1, Math.max(0, i)) * step];
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < n; i++) { out[l * skip + i * step] = sum / (radius * 2 + 1); sum += at(i + radius + 1) - at(i - radius); }
    }
    return out;
  };
  for (let p = 0; p < passes; p++) { v = run(run(v, true), false); w = run(run(w, true), false); }
  for (let i = 0; i < v.length; i++) v[i] = cls[i] < 0 && w[i] < 0.55 ? NaN : w[i] > 0.02 ? v[i] / w[i] : NaN;
  return { cols, rows, v };
}

export const fieldAt = ({ cols, rows, v }: Field, x: number, y: number) => (x < 0 || y < 0 || x >= 1 || y >= 1 ? NaN : v[Math.floor(y * rows) * cols + Math.floor(x * cols)]);

/** The surface as a painted, raised layer. `tone` answers [r, g, b, opacity 0-1], `rise` 0-1. */
export function fieldFrame({ cols, rows, v }: Field, tone: (x: number) => number[], rise: (x: number) => number): Frame {
  const color = document.createElement("canvas");
  color.width = cols;
  color.height = rows;
  const g = color.getContext("2d")!, img = g.createImageData(cols, rows), height = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i++) {
    if (Number.isNaN(v[i])) continue;
    const c = tone(v[i]);
    for (let k = 0; k < 3; k++) img.data[i * 4 + k] = c[k];
    img.data[i * 4 + 3] = c[3] * 255;
    height[i] = 255 * Math.min(1, Math.max(0, rise(v[i])));
  }
  g.putImageData(img, 0, 0);
  return { color, height };
}

/** Colors blended between stops. */
export function ramp(stops: number[], colors: string[]) {
  const c = colors.map(rgb);
  return (x: number) => {
    const i = Math.min(stops.length - 2, Math.max(0, stops.findLastIndex((s) => x >= s))), k = Math.min(1, Math.max(0, (x - stops[i]) / (stops[i + 1] - stops[i])));
    return c[i].map((a, j) => a + (c[i + 1][j] - a) * k);
  };
}

type Found = { results?: { layerId: number; attributes: Record<string, string> }[] };
/** The exact number under one spot, for each layer asked. */
export async function identify(service: string, layers: number[], lon: number, lat: number, what: string) {
  const d = await getJson<Found>(`${service}/identify?geometry=${lon.toFixed(4)},${lat.toFixed(4)}&geometryType=esriGeometryPoint&sr=4326&layers=all:${layers.join(",")}&tolerance=1&mapExtent=${(lon - 2).toFixed(2)},${(lat - 2).toFixed(2)},${(lon + 2).toFixed(2)},${(lat + 2).toFixed(2)}&imageDisplay=400,400,96&returnGeometry=false&f=json`, what, 20);
  return layers.map((id) => {
    const a = d.results?.find((r) => r.layerId === id)?.attributes, n = parseFloat(a?.["Service Pixel Value"] ?? a?.["Classify.Pixel Value"] ?? "");
    return { value: Number.isFinite(n) && Math.abs(n) < 9000 ? n : NaN, name: a?.name ?? "" };
  });
}

export type Town = { name: string; lon: number; lat: number; u: number; v: number; pop: number };
/** The biggest towns of the chosen area, kept apart so their numbers fit on the map. */
export function spacedTowns(stage: Stage, most: number, gap = 0.13, ok: (u: number, v: number) => boolean = () => true): Town[] {
  const f = stage.focus, fw = f[2] - f[0], fh = f[3] - f[1], out: Town[] = [];
  for (const [name, , lon, lat, pop] of stage.cities) {
    if (out.length >= most) break;
    const [u, v] = toBox(stage.box, lon, lat);
    if (u < f[0] || u > f[2] || v < f[1] || v > f[3] || !inArea(stage, u, v) || !ok(u, v) || out.some((t) => t.name === name || (Math.abs(t.u - u) < fw * gap && Math.abs(t.v - v) < fh * gap * 0.8))) continue;
    out.push({ name, lon, lat, u, v, pop });
  }
  return out;
}
export const inArea = (stage: Stage, u: number, v: number) => stage.mask[Math.floor(v * stage.rows) * stage.cols + Math.floor(u * stage.cols)] > 127;

/** The share of the chosen area, 0-1, where the surface passes a test. */
export function shareWhere(stage: Stage, f: Field, test: (x: number) => boolean) {
  let all = 0, hit = 0;
  for (let j = 0; j < f.rows; j++) {
    const y = (j + 0.5) / f.rows, w = 1 / Math.cosh(Math.PI * (1 - 2 * (stage.box.y0 + y * (stage.box.y1 - stage.box.y0)))) ** 2;
    for (let i = 0; i < f.cols; i++) {
      const x = f.v[j * f.cols + i];
      if (Number.isNaN(x) || !inArea(stage, (i + 0.5) / f.cols, y)) continue;
      all += w;
      if (test(x)) hit += w;
    }
  }
  return all ? hit / all : 0;
}

/** What to call the chosen area in a sentence. */
export function areaName({ selection, states }: Stage) {
  if (selection.kind === "spot") return `the ${selection.spot.name.split(",")[0]} area`;
  const s = selection.states;
  if (s.length === 1) return states.find((x) => x.id === s[0])?.name ?? "this area";
  if (s.length > 45) return "the Lower 48";
  const r = REGIONS.find((x) => x.states.length === s.length && x.states.every((y) => s.includes(y)));
  return r ? `the ${r.name}` : "this area";
}
