/** NOAA wind grids (built by .github/workflows/wind.yml), resampled onto the film's slab. */
import { latAt, lonAt, type Box } from "../geo";

const BASE = process.env.NEXT_PUBLIC_DATA_URL || "https://raw.githubusercontent.com/JeremyJ614/Command/data/wind";

export type Centre = [lon: number, lat: number, mb: number, kind: "L" | "H"];
type Meta = { model: string; run: string; bbox: [number, number, number, number]; cols: number; rows: number; frames: { valid: string; file: string; centres: Centre[] }[] };

export type Field = {
  model: string;
  run: Date;
  cols: number;
  rows: number;
  /** One grid per hour step: RGBA with gust (mph * 2), u and v (m/s * 2 + 128), coverage. */
  frames: Uint8Array<ArrayBuffer>[];
  peak: Uint8Array<ArrayBuffer>;
  times: number[];
  centres: Centre[][];
};

async function meta(model: "hrrr" | "gfs"): Promise<Meta> {
  const r = await fetch(`${BASE}/${model}/meta.json`, { cache: "no-cache" });
  if (!r.ok) throw new Error("The wind data isn't reachable right now. Try again in a few minutes.");
  return r.json();
}

/** A light blur, so a coarse model reads as smooth ground instead of blocks. */
function soften(a: Uint8Array, cols: number, rows: number, passes: number) {
  const b = new Uint8Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4;
        for (let c = 0; c < 3; c++) {
          const l = x ? a[i - 4 + c] : a[i + c], r = x < cols - 1 ? a[i + 4 + c] : a[i + c];
          const u = y ? a[i - cols * 4 + c] : a[i + c], d = y < rows - 1 ? a[i + cols * 4 + c] : a[i + c];
          b[i + c] = (a[i + c] * 4 + l + r + u + d + 4) >> 3;
        }
        b[i + 3] = a[i + 3];
      }
    }
    a.set(b);
  }
}

export async function loadField(box: Box, hours: number, cols: number, rows: number, progress: (p: number) => void): Promise<Field> {
  const west = lonAt(box.x0), east = lonAt(box.x1), north = latAt(box.y0), south = latAt(box.y1);
  let m = await meta(hours <= 48 ? "hrrr" : "gfs");
  // The fine model covers the lower 48; anywhere else uses the wide one.
  if (m.model === "HRRR" && (west < m.bbox[0] - 3 || east > m.bbox[2] + 3 || south < m.bbox[1] - 3 || north > m.bbox[3] + 3)) m = await meta("gfs");
  const now = Date.now(), folder = m.model.toLowerCase();
  const wanted = m.frames.filter((f) => {
    const t = Date.parse(f.valid);
    return t > now - 3_600_000 && t <= now + hours * 3_600_000;
  });
  if (wanted.length < 2) throw new Error("The wind data is out of date. It rebuilds every six hours.");

  const [w, s, e, n] = m.bbox;
  const xs = Float64Array.from({ length: cols }, (_, i) => ((lonAt(box.x0 + ((i + 0.5) / cols) * (box.x1 - box.x0)) - w) / (e - w)) * (m.cols - 1));
  const ys = Float64Array.from({ length: rows }, (_, j) => ((n - latAt(box.y0 + ((j + 0.5) / rows) * (box.y1 - box.y0))) / (n - s)) * (m.rows - 1));
  const blur = Math.max(1, Math.round((cols / Math.max(1, xs[cols - 1] - xs[0])) * 0.8));
  let done = 0;
  const frames = await Promise.all(wanted.map(async (f) => {
    const r = await fetch(`${BASE}/${folder}/${f.file}?run=${encodeURIComponent(m.run)}`);
    if (!r.ok) throw new Error("Part of the wind data didn't load. Try again.");
    const img = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const g = new OffscreenCanvas(m.cols, m.rows).getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    const src = g.getImageData(0, 0, m.cols, m.rows).data, out = new Uint8Array(cols * rows * 4);
    for (let j = 0; j < rows; j++) {
      const y = ys[j], y0 = Math.floor(y), fy = y - y0;
      for (let i = 0; i < cols; i++) {
        const x = xs[i], x0 = Math.floor(x), fx = x - x0, k = (j * cols + i) * 4;
        if (x < 0 || y < 0 || x0 >= m.cols - 1 || y0 >= m.rows - 1) {
          out[k + 1] = out[k + 2] = 128;
          continue;
        }
        const a = (y0 * m.cols + x0) * 4, b = a + m.cols * 4;
        for (let c = 0; c < 3; c++) out[k + c] = (src[a + c] * (1 - fx) + src[a + 4 + c] * fx) * (1 - fy) + (src[b + c] * (1 - fx) + src[b + 4 + c] * fx) * fy + 0.5;
        out[k + 3] = 255;
      }
    }
    for (let k = 0; k < out.length; k += 4) out[k] = Math.min(255, out[k] * 2); // half-mph steps
    soften(out, cols, rows, Math.min(8, blur));
    progress(++done / wanted.length);
    return out;
  }));

  const peak = frames[0].slice();
  for (const f of frames) for (let i = 0; i < peak.length; i += 4) if (f[i] > peak[i]) peak.set(f.subarray(i, i + 3), i);
  return { model: m.model, run: new Date(m.run), cols, rows, frames, peak, times: wanted.map((f) => Date.parse(f.valid)), centres: wanted.map((f) => f.centres) };
}

/** [gust mph, u m/s, v m/s] at a slab position (0..1), bilinear. */
export function sample(f: Field, grid: Uint8Array, u: number, v: number, out: [number, number, number]) {
  const x = Math.min(f.cols - 1.001, Math.max(0, u * f.cols - 0.5)), y = Math.min(f.rows - 1.001, Math.max(0, v * f.rows - 0.5));
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, a = (y0 * f.cols + x0) * 4, b = a + f.cols * 4;
  for (let c = 0; c < 3; c++) out[c] = (grid[a + c] * (1 - fx) + grid[a + 4 + c] * fx) * (1 - fy) + (grid[b + c] * (1 - fx) + grid[b + 4 + c] * fx) * fy;
  out[0] /= 2;
  out[1] = (out[1] - 128) / 2;
  out[2] = (out[2] - 128) / 2;
  return out;
}
