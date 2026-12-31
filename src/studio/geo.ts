/** Web Mercator in world units 0..1 (x east, y south), the same square the map tiles use. */
export type Bounds = [west: number, south: number, east: number, north: number];
export type Box = { x0: number; y0: number; x1: number; y1: number };

export const mx = (lon: number) => (lon + 180) / 360;
export const my = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
export const lonAt = (x: number) => x * 360 - 180;
export const latAt = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** The Mercator box around the bounds, padded, then widened or heightened to `aspect` (w/h, 0 leaves it). */
export function boxFor([w, s, e, n]: Bounds, aspect: number, pad = 0.08): Box {
  let width = mx(e) - mx(w), height = my(s) - my(n);
  const cx = mx(w) + width / 2, cy = my(n) + height / 2;
  width *= 1 + pad * 2;
  height *= 1 + pad * 2;
  if (!aspect) return { x0: cx - width / 2, y0: cy - height / 2, x1: cx + width / 2, y1: cy + height / 2 };
  if (width / height < aspect) width = height * aspect;
  else height = width / aspect;
  return { x0: cx - width / 2, y0: cy - height / 2, x1: cx + width / 2, y1: cy + height / 2 };
}

export const boundsOfBox = (b: Box): Bounds => [lonAt(b.x0), latAt(b.y1), lonAt(b.x1), latAt(b.y0)];
/** Where a place falls inside the box, 0..1 from its top-left. */
export const toBox = (b: Box, lon: number, lat: number): [number, number] => [(mx(lon) - b.x0) / (b.x1 - b.x0), (my(lat) - b.y0) / (b.y1 - b.y0)];
export const fromBox = (b: Box, u: number, v: number): [lon: number, lat: number] => [lonAt(b.x0 + u * (b.x1 - b.x0)), latAt(b.y0 + v * (b.y1 - b.y0))];
