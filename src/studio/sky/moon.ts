/** NASA's moon (LROC and LOLA, public domain) at its real phase and tilt, with craters that catch the light. */
import { moonView, paintMoon, slopes, type MoonTex } from "./moonShade";

let tex: MoonTex | null = null, loading: Promise<void> | undefined;
/** Must finish before a film draws, so no frame goes out without its moon. */
export const loadMoon = () => (loading ??= (async () => {
  const img = new Image();
  img.src = "/sky/moon-hd.webp";
  await img.decode();
  const c = document.createElement("canvas"), w = (c.width = img.naturalWidth), h = (c.height = img.naturalHeight), g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, w, h).data, data = Uint8ClampedArray.from({ length: w * h }, (_, i) => px[i * 4]), half = h / 2, span = 100;
  tex = { data: data.subarray(0, w * half), w, h: half, span, rise: slopes(data.subarray(w * half), w, half, span) };
})().catch((e) => { loading = undefined; throw e; }));

const kept = new Map<string, HTMLCanvasElement>();
export function paintedMoon(at: Date, px: number): HTMLCanvasElement | null {
  if (!tex) return null;
  const size = Math.max(32, Math.min(1080, Math.round(px / 16) * 16)), key = `${size}|${Math.floor(at.getTime() / 3_600_000)}`, had = kept.get(key);
  if (had) return had;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!, img = g.createImageData(size, size);
  paintMoon(tex, size, moonView(at), img.data);
  g.putImageData(img, 0, 0);
  if (kept.size > 6) kept.clear();
  kept.set(key, c);
  return c;
}
