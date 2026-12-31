/**
 * One radar's own scans, a quarter of a kilometer sharp and every two or three minutes, from the public
 * NEXRAD archive (Unidata, from 2020 on), turned into frames for the 3D map. Between two scans the storms
 * travel along their own motion, so rain slides instead of fading.
 */
import "bz2";
import type { Colors } from "@/lib/colors/pick";
import { fromBox, type Box } from "./geo";
import { paintEcho, type Echo } from "./radar";
import { RADARS } from "./radarsites";
import type { Frame } from "./maps/scene";

const BUCKET = "https://unidata-nexrad-level3.s3.amazonaws.com", RAD = Math.PI / 180, NONE = -6;
const PRODUCTS = { rain: ["N0B", "N0Q"], tops: ["EET"] } as const;
const SPACING: Record<number, number> = { 153: 250, 94: 1000, 135: 1000 };
export type Radar = (typeof RADARS)[number];
export const milesApart = (a: number, b: number, c: number, d: number) => { const h = Math.sin(((c - a) * RAD) / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin(((d - b) * RAD) / 2) ** 2; return 7917.5 * Math.asin(Math.sqrt(h)); };
export const nearRadars = (lat: number, lon: number) => RADARS.map((r) => ({ ...r, miles: milesApart(lat, lon, r.lat, r.lon) })).sort((a, b) => a.miles - b.miles);

/** One file from the bucket, asked for again when the connection drops. */
async function pull(path: string): Promise<Response | null> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${BUCKET}/${path}`, { signal: AbortSignal.timeout(25_000) });
      if (r.ok) return r;
      if (r.status < 500) return null;
    } catch {}
    await new Promise((ok) => setTimeout(ok, 400 * (i + 1)));
  }
  return null;
}

async function list(site: string, product: string, from: number, to: number) {
  const hours: string[] = [], two = (n: number) => String(n).padStart(2, "0");
  for (let h = Math.floor(from / 3_600_000); h <= Math.floor(to / 3_600_000); h++) { const d = new Date(h * 3_600_000); hours.push(`${site}_${product}_${d.getUTCFullYear()}_${two(d.getUTCMonth() + 1)}_${two(d.getUTCDate())}_${two(d.getUTCHours())}_`); }
  const pages = await Promise.all(hours.map((p) => pull(`?list-type=2&prefix=${p}`).then((r) => r?.text() ?? "").catch(() => "")));
  return pages.flatMap((x) => [...x.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => { const q = m[1].split("_").map(Number); return { key: m[1], ms: Date.UTC(q[2], q[3] - 1, q[4], q[5], q[6], q[7]) }; })).filter((s) => s.ms >= from && s.ms <= to).sort((a, b) => a.ms - b.ms);
}

/** The unzip library hangs itself on the window in a page. */
const decompress = (b: Uint8Array) => (globalThis as unknown as { bz2: { decompress(b: Uint8Array): Uint8Array } }).bz2.decompress(b);

type Sweep = { lat: number; lon: number; first: number; spacing: number; gates: number; rows: number; lo: number; step: number; data: Uint8Array };
/** NOAA's Level III radial layout: a message header, a description block, then one run of gates per half degree. */
function readSweep(f: Uint8Array): Sweep {
  let at = 0;
  while (at < 120 && !(SPACING[(f[at] << 8) | f[at + 1]] && f[at + 18] === 255 && f[at + 19] === 255)) at++;
  if (at === 120) throw new Error("Not a radar file");
  const v = new DataView(f.buffer, f.byteOffset + at, f.length - at), code = v.getInt16(0), tops = code === 135;
  let body = f.subarray(at + v.getUint32(108) * 2);
  if (body[0] === 0x42 && body[1] === 0x5a) body = decompress(body);
  const b = new DataView(body.buffer, body.byteOffset, body.length), bins = b.getUint16(20), radials = b.getUint16(28), rows = radials > 400 ? 720 : 360, data = new Uint8Array(bins * rows), full = new Uint8Array(rows);
  for (let r = 0, p = 30; r < radials; r++) {
    const n = b.getUint16(p), az = b.getInt16(p + 2) / 10 + b.getInt16(p + 4) / 20;
    p += 6;
    const row = Math.floor((((az % 360) + 360) % 360) / (360 / rows)) % rows;
    data.set(body.subarray(p, p + Math.min(n, bins)), row * bins);
    full[row] = 1;
    p += n;
  }
  // Rounding leaves a bearing empty here and there: its neighbor fills it.
  for (let r = 0; r < rows; r++) if (!full[r]) { const from = full[(r + 1) % rows] ? (r + 1) % rows : (r + rows - 1) % rows; data.copyWithin(r * bins, from * bins, (from + 1) * bins); }
  if (tops) for (let i = 0; i < data.length; i++) data[i] &= 127;
  return { lat: v.getInt32(20) / 1000, lon: v.getInt32(24) / 1000, first: SPACING[code] / 2, spacing: SPACING[code], gates: bins, rows, lo: tops ? 0 : v.getInt16(60) / 10, step: tops ? 1 : v.getInt16(62) / 10, data };
}

/** Lays sweeps from one radar onto the map's grid; the bearings are worked out once. */
function grid(box: Box, w: number, h: number) {
  let az: Float32Array | null = null, far: Float32Array | null = null, of = "";
  return (s: Sweep, none: number): Echo => {
    if (of !== `${s.lat},${s.lon}`) {
      of = `${s.lat},${s.lon}`;
      az = new Float32Array(w * h); far = new Float32Array(w * h);
      const p1 = s.lat * RAD, s1 = Math.sin(p1), c1 = Math.cos(p1), lons = Array.from({ length: w }, (_, x) => (fromBox(box, (x + 0.5) / w, 0)[0] - s.lon) * RAD);
      for (let y = 0; y < h; y++) {
        const p2 = fromBox(box, 0, (y + 0.5) / h)[1] * RAD, s2 = Math.sin(p2), c2 = Math.cos(p2), hv = Math.sin((p2 - p1) / 2) ** 2;
        for (let x = 0; x < w; x++) {
          const i = y * w + x, dl = lons[x];
          az[i] = ((Math.atan2(Math.sin(dl) * c2, c1 * s2 - s1 * c2 * Math.cos(dl)) / RAD + 360) % 360);
          far[i] = 12742017.6 * Math.asin(Math.min(1, Math.sqrt(hv + c1 * c2 * Math.sin(dl / 2) ** 2)));
        }
      }
    }
    const out = new Float32Array(w * h), { gates, rows, data } = s, val = (r: number, g: number) => { const c = data[((r + rows) % rows) * gates + g]; return c < 2 ? none : Math.max(none, s.lo + (c - 2) * s.step); };
    for (let i = 0; i < out.length; i++) {
      const g = (far![i] - s.first) / s.spacing, r = az![i] / (360 / rows) - 0.5;
      if (g < 0 || g >= gates - 1) { out[i] = none; continue; }
      const g0 = g | 0, r0 = Math.floor(r), a = g - g0, b = r - r0;
      out[i] = (val(r0, g0) * (1 - a) + val(r0, g0 + 1) * a) * (1 - b) + (val(r0 + 1, g0) * (1 - a) + val(r0 + 1, g0 + 1) * a) * b;
    }
    return { dbz: out, w, h };
  };
}

export type Scan = { ms: number; echo: Echo; /** Storm height in thousands of feet, when the radar measured it. */ tops: Echo | null };
/** Every scan of the box between two times, thinned to `most`, from the nearest radar that was working. */
export async function loadScans(box: Box, depth: number, lat: number, lon: number, from: number, to: number, most: number, o: { tops?: boolean; width?: number; tell?: (done: number, of: number) => void } = {}): Promise<{ radar: Radar; scans: Scan[] } | null> {
  const w = o.width ?? 720, h = Math.round(w * depth);
  for (const radar of nearRadars(lat, lon).slice(0, 3)) {
    if (radar.miles > 140) break;
    for (const product of PRODUCTS.rain) {
      const all = await list(radar.id, product, from, to);
      if (all.length < 4) continue;
      const some = all.length > most ? Array.from({ length: most }, (_, i) => all[Math.round((i * (all.length - 1)) / (most - 1))]) : all, highs = o.tops ? await list(radar.id, PRODUCTS.tops[0], from - 600_000, to) : [];
      const lay = grid(box, w, h), layTop = grid(box, Math.round(w / 2.4), Math.round(h / 2.4)), seen = new Map<string, Promise<Echo | null>>();
      const get = (key: string, g: typeof lay, none: number) => pull(key).then((r) => r?.arrayBuffer() ?? Promise.reject(new Error("missing"))).then((b) => g(readSweep(new Uint8Array(b)), none)).catch(() => null);
      let done = 0;
      const scans = await Promise.all(some.map(async (s): Promise<Scan | null> => {
        const high = highs.reduce<(typeof highs)[number] | null>((a, x) => (!a || Math.abs(x.ms - s.ms) < Math.abs(a.ms - s.ms) ? x : a), null);
        if (high && !seen.has(high.key)) seen.set(high.key, get(high.key, layTop, 0));
        const [echo, tops] = await Promise.all([get(s.key, lay, NONE), high ? seen.get(high.key)! : null]);
        o.tell?.(++done, some.length);
        return echo ? { ms: s.ms, echo, tops } : null;
      }));
      const good = scans.filter((s): s is Scan => !!s);
      if (good.length >= 4) return { radar, scans: good };
    }
  }
  return null;
}

/** How far the rain moved between two scans, as a share of the picture's width: the shift that fits best. */
function drift(a: Echo, b: Echo, reach: number): [number, number] {
  const n = 90, m = Math.round((n * a.h) / a.w), small = (e: Echo) => { const o = new Float32Array(n * m); for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) { let s = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) s += Math.max(0, e.dbz[Math.min(e.h - 1, Math.floor(((y + (j + 0.5) / 3) / m) * e.h)) * e.w + Math.floor(((x + (i + 0.5) / 3) / n) * e.w)] - 15); o[y * n + x] = s; } return o; };
  const A = small(a), B = small(b), R = Math.max(1, Math.ceil(reach * n)), score = (dx: number, dy: number) => { let s = 0, c = 0; for (let y = Math.max(0, -dy); y < Math.min(m, m - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(n, n - dx); x++) { s += Math.abs(A[y * n + x] - B[(y + dy) * n + x + dx]); c++; } return s / c + 0.02 * Math.hypot(dx, dy); };
  let best = [0, 0], low = Infinity;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const s = score(dx, dy); if (s < low) { low = s; best = [dx, dy]; } }
  const [x, y] = best, part = (l: number, c: number, r: number) => (l + r - 2 * c > 1e-6 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * (l + r - 2 * c)))) : 0);
  return [(x + part(score(x - 1, y), low, score(x + 1, y))) / n, (y + part(score(x, y - 1), low, score(x, y + 1))) / n];
}

const STEPS = 4;
/** Frames for the map (four between every two scans) and which frame shows at a moment. */
export function scanFrames(box: Box, scans: Scan[], cols: number, rows: number, colors: Colors | undefined, o: { tall?: boolean; floor?: number; width?: number; /** Scans too far apart to follow: fade instead of slide. */ still?: boolean } = {}) {
  // One steady motion for the storm: the middle value of every pair's own.
  const across = (box.x1 - box.x0) * 40075 * Math.cos(fromBox(box, 0.5, 0.5)[1] * RAD), rate = (o.still ? [] : scans.slice(1)).map((s, i) => { const sec = (s.ms - scans[i].ms) / 1000, d = drift(scans[i].echo, s.echo, Math.min(0.3, (0.038 * sec) / across + 0.012)); return [d[0] / sec, d[1] / sec]; });
  const mid = (k: number) => { const v = rate.map((r) => r[k]).sort((a, b) => a - b); return v[v.length >> 1] ?? 0; }, vx = o.still ? 0 : mid(0), vy = o.still ? 0 : mid(1), W = o.width ?? 1024;
  const at = (e: Echo, u: number, v: number, none: number) => { const x = u * e.w - 0.5, y = v * e.h - 0.5, i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= e.w - 1 || j >= e.h - 1) return none; const a = x - i, b = y - j, k = j * e.w + i; return (e.dbz[k] * (1 - a) + e.dbz[k + 1] * a) * (1 - b) + (e.dbz[k + e.w] * (1 - a) + e.dbz[k + e.w + 1] * a) * b; };
  class Moment implements Frame {
    private tall: Uint8Array<ArrayBuffer> | null = null;
    constructor(private a: Scan, private b: Scan, private f: number) {}
    private value(u: number, v: number, pick: (s: Scan) => Echo | null, none: number) {
      const sec = (this.b.ms - this.a.ms) / 1000, { f } = this, A = pick(this.a), B = pick(this.b) ?? A;
      if (!A || !B) return none;
      return f === 0 ? at(A, u, v, none) : at(A, u - vx * sec * f, v - vy * sec * f, none) * (1 - f) + at(B, u + vx * sec * (1 - f), v + vy * sec * (1 - f), none) * f;
    }
    get height() {
      return (this.tall ??= Uint8Array.from({ length: cols * rows }, (_, i) => {
        const u = ((i % cols) + 0.5) / cols, v = (Math.floor(i / cols) + 0.5) / rows, z = this.value(u, v, (s) => s.echo, NONE), wet = Math.min(1, Math.max(0, (z - 14) / 24)), k = wet * wet * (3 - 2 * wet);
        if (!k) return 0;
        // Storms stand as tall as the radar measured their tops; without that, by the strength of the rain.
        const top = this.a.tops ? this.value(u, v, (s) => s.tops, 0) / 60 : Math.max(0, z) / 75;
        return 255 * Math.min(1, k * (o.tall ? 0.3 * top + 0.7 * top * Math.min(1, Math.max(0.25, z / 58)) : 0.25 + (0.6 * z) / 70));
      }));
    }
    get color() {
      const e = this.a.echo, dbz = new Float32Array(e.w * e.h);
      if (this.f === 0) dbz.set(e.dbz);
      else for (let y = 0, i = 0; y < e.h; y++) for (let x = 0; x < e.w; x++, i++) dbz[i] = this.value((x + 0.5) / e.w, (y + 0.5) / e.h, (s) => s.echo, NONE);
      return paintEcho({ dbz, w: e.w, h: e.h }, W, Math.round((W * e.h) / e.w), colors, undefined, o.floor ?? 12);
    }
  }
  const frames: Frame[] = scans.slice(1).flatMap((s, i) => Array.from({ length: STEPS }, (_, k) => new Moment(scans[i], s, k / STEPS)));
  frames.push(new Moment(scans[scans.length - 1], scans[scans.length - 1], 0));
  const frameAt = (ms: number) => { let i = 0; while (i < scans.length - 2 && scans[i + 1].ms <= ms) i++; return Math.min(frames.length - 1.001, Math.max(0, (i + Math.min(1, Math.max(0, (ms - scans[i].ms) / (scans[i + 1].ms - scans[i].ms)))) * STEPS)); };
  return { frames, frameAt };
}
