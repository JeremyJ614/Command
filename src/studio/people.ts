/** Where every American lives (2020 Census, the center of all 238,437 block groups), and how many are inside a shape. */
import type { Line } from "./scene3d";

export type People = { n: number; lat: Float32Array; lon: Float32Array; count: Uint16Array };
let held: Promise<People> | undefined;
export const loadPeople = () => (held ??= (async () => {
  const r = await fetch("/geo/people.bin");
  if (!r.ok) throw new Error("The Census population file didn't load. Try again.");
  const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true), step = new Uint16Array(b, 4, n), east = new Uint16Array(b, 4 + n * 2, n), lat = new Float32Array(n), lon = new Float32Array(n);
  for (let i = 0, y = 0; i < n; i++) { y += step[i]; lat[i] = 17 + y / 1000; lon[i] = east[i] / 500 - 180; }
  return { n, lat, lon, count: new Uint16Array(b, 4 + n * 4, n) };
})().catch((e) => { held = undefined; throw e; }));

/** Inside the outer ring and outside its holes. */
export function within(polygon: Line[], x: number, y: number) {
  let hit = false;
  for (const ring of polygon) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; }
  return hit;
}
/** Calls `each` with every block group inside the polygon. */
export function insidePeople(p: People, polygon: Line[], each: (i: number) => void) {
  let w = 999, e = -999, s = 999, n = -999;
  for (const [x, y] of polygon[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  let a = 0, b = p.n;
  while (a < b) { const m = (a + b) >> 1; if (p.lat[m] < s) a = m + 1; else b = m; }
  for (let i = a; i < p.n && p.lat[i] <= n; i++) if (p.lon[i] >= w && p.lon[i] <= e && within(polygon, p.lon[i], p.lat[i])) each(i);
}
