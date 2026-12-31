/** The latest national radar for a map box: NOAA's quality-controlled mosaic, read back to real echo strength, smoothed and painted in our own colors. */
import type { Colors } from "@/lib/colors/pick";
import type { Box } from "./geo";
import { stepsOf } from "./maps/palettes";
import { mix } from "./sky/kit";

const EARTH = 20037508.342789244;
/** NOAA's color for each whole dBZ from -6 up, sampled from its own legend. */
const LEGEND = [0xa8aeb5,0xa2a9b5,0x9da3b5,0x979eb5,0x8f98b4,0x8590b1,0x7c89af,0x7281ac,0x687aaa,0x6074a7,0x5a6fa6,0x536aa4,0x4d66a2,0x4660a0,0x4666a4,0x4b76ae,0x5186b7,0x5695c1,0x5ca5cb,0x5db1cb,0x5bbac2,0x58c2b9,0x56cab0,0x53d2a7,0x4cd694,0x3ed677,0x30d65b,0x22d63f,0x15d623,0x0ece14,0x0dbf13,0x0daf12,0x0ca011,0x0b9010,0x0b840f,0x0a7b0d,0x0a730c,0x0a6b0b,0x09620a,0x226b08,0x538607,0x84a005,0xb5bb03,0xe7d501,0xfdde05,0xf9d40e,0xf5cb17,0xf0c120,0xecb82a,0xecb329,0xf1b321,0xf5b217,0xf9b20e,0xfdb105,0xf60202,0xe30505,0xd10809,0xbe0b0c,0xac0f10,0xa40e0f,0xa70c0c,0xaa0809,0xad0505,0xb00202,0xfdf1ff,0xf7d5fe,0xf1bafe,0xeb9efd,0xe682fd,0xe674fc,0xec75fd,0xf175fe,0xf775fe,0xfc75ff,0xa400f8,0x9300ef,0x8300e7,0x7200df,0x6200d6];
const FIRST = -6;
/** Where each of our colors sits, in dBZ. */
export const RADAR_AT = [12, 22, 32, 40, 47, 54, 62];

const picture = (url: string) => new Promise<HTMLImageElement>((ok, no) => {
  const img = new Image(), late = setTimeout(() => no(new Error("late")), 15_000);
  img.crossOrigin = "anonymous";
  img.onload = () => { clearTimeout(late); ok(img); };
  img.onerror = () => { clearTimeout(late); no(new Error("no radar")); };
  img.src = url;
});
const wms = (box: Box, w: number, h: number, layer: string, extra: string) => {
  const x = (v: number) => ((v * 2 - 1) * EARTH).toFixed(1), y = (v: number) => ((1 - v * 2) * EARTH).toFixed(1);
  return `service=WMS&version=1.1.1&request=GetMap&layers=${layer}&styles=&srs=EPSG:3857&bbox=${x(box.x0)},${y(box.y1)},${x(box.x1)},${y(box.y0)}&width=${w}&height=${h}&format=image/png&transparent=true${extra}`;
};

/** Iowa State's archive mosaic, 256 exact colors: step n is -32 + n / 2 dBZ. */
const ARCHIVE = "AAAAhXGPhXKPhnONh3WLh3aLiHeJiXmHiXqHinuFi32Ei36EjH+CjYGAjYKAjoN+j4R8j4V8kId7kYh5kYl5kot3k411lpFTmJRXm5dbnZpgoJ1ko6BopaNtqKZxqql2rax6sK9+srKDt7iMuruQvb6Uv8GZwsSdxMeix8qmys2qzNCv0tS0z9K0ycy0xsm0w8e0wMS0vcG0ub60tru0s7m0sLa0rbO0qrC0pKu0oKi0naW0mqK0l6C0lJ20kZq0lJu1kJi0jJWziJKygIywfImveIaudIOscICrbH2qZ3mpY3aoX3OnW3CmV22kT2eiS2ShR2GgQ16fQVueQ2GiRWimSG+qSnauTX2yT4S2UYu7VpnDWZ/HW6bLXq3PYLTUYrvYZcLcZ8ngatDkb9boaNbXWdazUtaiS9aQQ9Z+PNZtNdZbEdUYEdEXEM0XEMgWEMQWD7wVD7cUDrMUDq8TDqsTDaYSDaISDZ4RDJkRDJUQDJEQC4gPC4QOCoAOCnwNCncNCXMMCW8MCWsLCGYLCGIKCV4JMnMIRn0IW4gHb5IHhJ0GmKgGrbIFwb0F1scE6tIE/+IA/9gA/9MA/84A/8kA/8QA/8AA/7sA/7YA/7EA/6wA/6cA/6IA/5kA/5QA/48A/4oA/4UA/4AA/wAA+AAA8QAA6gAA4wAA1QAAzQAAxgAAvwAAuAAAsQAAqgAAowAAmwAAlAAAjQAAfwAAeAAAcQAA//////X//+r//9///9T//8n//77//7P//53//5L//3X//Gv9+WD69lb380v08EDx7Tbv6ivs5yDp4QvjsgD/rAD8pAD3mwD0kwDviADqgwDoeQDicgDdaQDbBezwBevwBerwBd3gBdzgBdvgBc3QBczQBL3ABLzABLvABK6wBK2wBJ6gBJ2gBJygA46QA42QA4yQA36AA32AA29wA25wA21wAl9gAl5gAk9QAk5QAk1QAj9AAj5AAj1AATAwAS8wASAgAR8gAR4gOme1Oma1OmW1OmS1OmO1OmK1";
let past: Map<number, number> | null = null;
function archived(rgb: number) {
  if (!past) {
    const b = atob(ARCHIVE);
    past = new Map();
    for (let i = 1; i < 256; i++) past.set((b.charCodeAt(i * 3) << 16) | (b.charCodeAt(i * 3 + 1) << 8) | b.charCodeAt(i * 3 + 2), i / 2 - 32);
  }
  return past.get(rgb) ?? -30;
}

export type Echo = { dbz: Float32Array; w: number; h: number };
const seen = new Map<number, number>();
/** Echo strength of one legend color; no echo is -30. */
function strength(rgb: number) {
  let v = seen.get(rgb);
  if (v === undefined) {
    let best = Infinity, at = 0;
    LEGEND.forEach((c, i) => {
      const d = ((c >> 16) - (rgb >> 16)) ** 2 + (((c >> 8) & 255) - ((rgb >> 8) & 255)) ** 2 + ((c & 255) - (rgb & 255)) ** 2;
      if (d < best) { best = d; at = i; }
    });
    // Colors below the table are the faint browns under 0 dBZ.
    v = best > 2600 ? -30 : at + FIRST;
    seen.set(rgb, v);
  }
  return v;
}
const sizeOf = (box: Box, depth: number, most: number) => { const w = Math.round(Math.min(most, Math.max(160, (box.x1 - box.x0) * 36000))); return [w, Math.round(w * depth)]; };
/** Real dBZ over the box at the mosaic's own detail (about 1 km), or null when NOAA doesn't answer. */
export const radarEcho = (box: Box, depth: number) => {
  const [w, h] = sizeOf(box, depth, 2048);
  return read(`https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?${wms(box, w, h, "conus_bref_qcd", `&t=${Math.floor(Date.now() / 120_000)}`)}`, w, h, strength);
};
/** The same for any five minutes since 2011, from Iowa State's archive; null when that picture is missing. */
export const radarPast = (box: Box, depth: number, ms: number, most = 1536) => {
  const [w, h] = sizeOf(box, depth, most);
  return read(`https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q-t.cgi?${wms(box, w, h, "nexrad-n0q-wmst", `&time=${new Date(Math.round(ms / 300_000) * 300_000).toISOString().slice(0, 19)}Z`)}`, w, h, archived, true);
};
async function read(url: string, w: number, h: number, value: (rgb: number) => number, specks = false): Promise<Echo | null> {
  try {
    const img = await picture(url);
    const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, w, h).data, raw = Float32Array.from({ length: w * h }, (_, i) => (px[i * 4 + 3] < 128 ? -30 : strength((px[i * 4] << 16) | (px[i * 4 + 1] << 8) | px[i * 4 + 2])));
    // The archive keeps ground clutter: an echo with hardly any neighbors isn't weather.
    if (specks) {
      const was = raw.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (was[i] < 0) continue;
        let n = 0;
        for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) for (let k = Math.max(0, x - 2); k <= Math.min(w - 1, x + 2); k++) if (was[j * w + k] >= 0) n++;
        if (n < 14) raw[i] = -30;
      }
    }
    // One soft pass, so square pixels turn into cloud-like edges without losing the cores.
    const dbz = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const k = (i ? 1 : 2) * (j ? 1 : 2), yy = Math.min(h - 1, Math.max(0, y + j)), xx = Math.min(w - 1, Math.max(0, x + i));
        s += Math.max(-10, raw[yy * w + xx]) * k;
        n += k;
      }
      dbz[y * w + x] = Math.max(s / n, raw[y * w + x] - 4);
    }
    return { dbz, w, h };
  } catch {
    return null;
  }
}

/** Colors and see-through for every tenth of a dBZ. */
function ramp(colors?: Colors, floor = 9) {
  const steps = stepsOf("radar", colors).map((s) => s.color), out = new Uint8ClampedArray(800 * 4);
  for (let i = 0; i < 800; i++) {
    const v = i / 10, k = RADAR_AT.findIndex((x) => x > v), c = k === 0 ? steps[0] : k < 0 ? steps[steps.length - 1] : mix(steps[k - 1], steps[k], (v - RADAR_AT[k - 1]) / (RADAR_AT[k] - RADAR_AT[k - 1])), n = parseInt(c.slice(1), 16);
    out.set([n >> 16, (n >> 8) & 255, n & 255, 255 * Math.min(1, Math.max(0, (v - floor) / (floor < 5 ? 9 : 16))) * 0.94], i * 4);
  }
  return out;
}
/** Paints the echoes at any size, in-between values worked out smoothly; `keep` fades parts of the map (0..1). */
export function paintEcho(e: Echo, width: number, height: number, colors?: Colors, keep?: (u: number, v: number) => number, floor = 9): HTMLCanvasElement {
  const cv = document.createElement("canvas"), look = ramp(colors, floor);
  cv.width = width;
  cv.height = height;
  const g = cv.getContext("2d")!, img = g.createImageData(width, height), out = img.data;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(e.h - 1.001, Math.max(0, ((y + 0.5) / height) * e.h - 0.5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(e.w - 1.001, Math.max(0, ((x + 0.5) / width) * e.w - 0.5)), x0 = fx | 0, tx = fx - x0, i = y0 * e.w + x0;
      const v = (e.dbz[i] * (1 - tx) + e.dbz[i + 1] * tx) * (1 - ty) + (e.dbz[i + e.w] * (1 - tx) + e.dbz[i + e.w + 1] * tx) * ty;
      if (v <= floor) continue;
      const k = Math.min(799, (v * 10) | 0) * 4, o = (y * width + x) * 4;
      out[o] = look[k]; out[o + 1] = look[k + 1]; out[o + 2] = look[k + 2];
      out[o + 3] = look[k + 3] * (keep ? keep(x / width, y / height) : 1);
    }
  }
  g.putImageData(img, 0, 0);
  return cv;
}
