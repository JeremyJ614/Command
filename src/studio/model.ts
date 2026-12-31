/** Forecast fields from our own NOAA job (scripts/wind_grids.py), read hour by hour at any place: dew point and surface wind. */
import { getJson } from "./fetch";

const BASE = process.env.NEXT_PUBLIC_DATA_URL || "https://raw.githubusercontent.com/JeremyJ614/Command/data/wind";
type Meta = { model: string; run: string; bbox: [number, number, number, number]; cols: number; rows: number; dew?: boolean; frames: { f: number; valid: string; file: string }[] };
export type Hour = { ms: number; dew: Uint8ClampedArray; wind: Uint8ClampedArray | null };
export type Model = {
  name: string; run: Date; hours: Hour[];
  /** Dew point in °F, or null off the model's map. */
  dew(h: Hour, lon: number, lat: number): number;
  /** Wind toward east and north in m/s. */
  wind(h: Hour, lon: number, lat: number): [number, number];
};

/** Hours from now to `hours` ahead; the wind comes with every `windEvery`th hour only, since it changes slowly. */
export async function loadModel(which: "hrrr" | "gfs", hours: number, windEvery: number, tell: (p: number) => void): Promise<Model> {
  const m = await getJson<Meta>(`${BASE}/${which}/meta.json`, "The forecast data", 10), now = Date.now();
  if (!m.dew) throw new Error("The dew point forecast is still being built. Try again in a few hours.");
  const want = m.frames.filter((f) => { const t = Date.parse(f.valid); return t > now - 3.2 * 3_600_000 && t <= now + hours * 3_600_000; });
  if (want.length < 4) throw new Error("The forecast data is out of date. It rebuilds every six hours.");
  let done = 0;
  const pixels = async (file: string, channels: 1 | 4) => {
    const r = await fetch(`${BASE}/${which}/${file}?run=${encodeURIComponent(m.run)}`);
    if (!r.ok) throw new Error("Part of the forecast data didn't load. Try again.");
    const img = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }), g = new OffscreenCanvas(m.cols, m.rows).getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    img.close();
    const d = g.getImageData(0, 0, m.cols, m.rows).data;
    if (channels === 4) return d;
    const out = new Uint8ClampedArray(m.cols * m.rows);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
    return out;
  };
  const list = await Promise.all(want.map(async (f, i): Promise<Hour> => {
    const [dew, wind] = await Promise.all([pixels(`d${String(f.f).padStart(3, "0")}.png`, 1), i % windEvery === 0 || i === want.length - 1 ? pixels(f.file, 4) : null]);
    tell(++done / want.length);
    return { ms: Date.parse(f.valid), dew, wind };
  }));
  const [w, s, e, n] = m.bbox;
  const at = (a: Uint8ClampedArray, stride: number, off: number, lon: number, lat: number) => {
    const x = Math.min(m.cols - 1.001, Math.max(0, ((lon - w) / (e - w)) * (m.cols - 1))), y = Math.min(m.rows - 1.001, Math.max(0, ((n - lat) / (n - s)) * (m.rows - 1))), i = Math.floor(x), j = Math.floor(y), a0 = x - i, b0 = y - j, k = (j * m.cols + i) * stride + off, r = m.cols * stride;
    return (a[k] * (1 - a0) + a[k + stride] * a0) * (1 - b0) + (a[k + r] * (1 - a0) + a[k + r + stride] * a0) * b0;
  };
  return { name: m.model, run: new Date(m.run), hours: list, dew: (h, lon, lat) => at(h.dew, 1, 0, lon, lat) / 2 - 30, wind: (h, lon, lat) => (h.wind ? [(at(h.wind, 4, 1, lon, lat) - 128) / 2, (at(h.wind, 4, 2, lon, lat) - 128) / 2] : [0, 0]) };
}
