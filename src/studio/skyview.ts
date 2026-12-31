/** Weather satellite pictures laid on the 3D map: clouds cut out from the ground, white and raised, at any minute of the last weeks. */
import { fromBox, type Box } from "./geo";
import { RAD, pictureFrom, subsolar } from "./globe";
import type { Frame } from "./maps/scene";

const EARTH = 20037508.342789244;
export type Bird = "GOES-East" | "GOES-West";
/** One picture of the box, sharpest visible light by day (1 km). */
export async function visiblePicture(box: Box, depth: number, ms: number, bird: Bird, width = 1400) {
  const x = (v: number) => ((v * 2 - 1) * EARTH).toFixed(0), y = (v: number) => ((1 - v * 2) * EARTH).toFixed(0), at = new Date(Math.round(ms / 600_000) * 600_000).toISOString().slice(0, 19);
  const url = `https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:3857&STYLES=&FORMAT=image/jpeg&LAYERS=${bird}_ABI_Band2_Red_Visible_1km&BBOX=${x(box.x0)},${y(box.y1)},${x(box.x1)},${y(box.y0)}&WIDTH=${width}&HEIGHT=${Math.round(width * depth)}&TIME=${at}Z`;
  return (await pictureFrom(url, 25_000)) ?? pictureFrom(url, 25_000);
}

/** Holds pictures small and paints a moment only when the film reaches it, so a long loop fits in a phone's memory. */
export class CloudFrame implements Frame {
  readonly height: Uint8Array<ArrayBuffer>;
  constructor(private img: HTMLImageElement, private box: Box, private ms: number, private w: number, private h: number, cols: number, rows: number, private over?: (g: CanvasRenderingContext2D, w: number, h: number) => void, lift = 0.62) {
    const g = new OffscreenCanvas(cols, rows).getContext("2d", { willReadFrequently: true })!;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, cols, rows);
    const px = g.getImageData(0, 0, cols, rows).data, sun = sunlight(box, ms, cols, rows);
    this.height = Uint8Array.from({ length: cols * rows }, (_, i) => 255 * lift * body(px[i * 4], sun(i % cols, Math.floor(i / cols))));
  }
  get color() {
    const cv = document.createElement("canvas"), { w, h } = this, sun = sunlight(this.box, this.ms, w, h);
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(this.img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h), px = d.data;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const s = sun(x, y), a = cloud(px[i], s), b = body(px[i], s);
      px[i] = 118 + 137 * b; px[i + 1] = 148 + 107 * b; px[i + 2] = 204 + 51 * b;
      px[i + 3] = 255 * Math.min(0.97, a * 1.12);
    }
    g.putImageData(d, 0, 0);
    this.over?.(g, w, h);
    return cv;
  }
}
/** How high the sun stands at each spot (cosine from overhead): a low winter sun leaves the raw picture dark. */
function sunlight(box: Box, ms: number, w: number, h: number) {
  const [slon, slat] = subsolar(ms), sd = Math.sin(slat * RAD), cd = Math.cos(slat * RAD);
  const rows = Array.from({ length: h }, (_, y) => { const lat = fromBox(box, 0, (y + 0.5) / h)[1] * RAD; return [Math.sin(lat) * sd, Math.cos(lat) * cd]; }), cols = Float32Array.from({ length: w }, (_, x) => Math.cos((fromBox(box, (x + 0.5) / w, 0)[0] - slon) * RAD));
  return (x: number, y: number) => Math.max(0.07, rows[y][0] + rows[y][1] * cols[x]);
}
/** Thickness: brighter cloud is thicker and stands taller, without flattening off at the top. */
const body = (v: number, sun: number) => Math.min(1, Math.max(0, (v / 255 / Math.sqrt(sun) - 0.45) / 0.46)) ** 1.15;
/** How much of a visible pixel is cloud. The picture stores the square root of the light sent back; bare ground sends back under a fifth of its sunlight, cloud over half. */
const cloud = (v: number, sun: number) => { const t = Math.min(1, Math.max(0, (v / 255 / Math.sqrt(sun) - 0.45) / 0.36)); return t * t * (3 - 2 * t); };
