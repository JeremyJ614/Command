/** Every storm warning the National Weather Service issued in a stretch of days, with its own shape: the Iowa Environmental Mesonet's archive, read straight by the phone. */
import type { Line } from "./scene3d";

export type WarnKind = "TO" | "SV" | "FF";
export type Issued = { kind: WarnKind; at: number; ring: Line; lon: number; lat: number; /** 0 plain, 1 destructive or PDS, 2 emergency. */ tier: 0 | 1 | 2 };
const HOST = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?", DAY = 86_400_000;
export const FIRST_YEAR = 2008;

async function ask(q: Record<string, string>) {
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(HOST + new URLSearchParams(q), { signal: AbortSignal.timeout(60_000) });
      if (r.ok) return await r.arrayBuffer();
      if (r.status < 500 && r.status !== 429) throw new Error("refused");
    } catch { /* tried again below */ }
    if (tries === 2) throw new Error("The warning archive isn't answering right now. Try again in a minute.");
    await new Promise((ok) => setTimeout(ok, 1500 * (tries + 1)));
  }
}
/** The files inside a zip, unpacked by the browser itself. */
async function unzip(b: ArrayBuffer, want: RegExp) {
  const v = new DataView(b), out: Record<string, ArrayBuffer> = {};
  let end = b.byteLength - 22;
  while (end > 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  for (let i = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true); i > 0; i--) {
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(b, p + 46, n));
    if (want.test(name)) {
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.slice(from, from + size);
      out[name.slice(-3)] = how ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer() : raw;
    }
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
const when = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));
const iso = (ms: number) => `${new Date(ms).toISOString().slice(0, 16)}Z`;

type Row = Issued & { id: string };
async function chunk(from: number, to: number): Promise<Row[]> {
  const span = { sts: iso(from), ets: iso(to), limitps: "yes" };
  const [zip, loud] = await Promise.all([
    ask({ ...span, accept: "shapefile", phenomena: "TO,SV,FF", significance: "W,W,W", limit1: "yes" }),
    // Every update of the "particularly dangerous" ones, so a warning raised to an emergency later still counts as one.
    ask({ ...span, accept: "csv", phenomena: "TO,FF", significance: "W,W", limitpds: "yes" }).then((b) => new TextDecoder().decode(b)),
  ]);
  if (new Uint8Array(zip, 0, 2).join() !== "80,75") { if (/no results|no data/i.test(new TextDecoder().decode(zip.slice(0, 400)))) return []; throw new Error("The warning archive sent something unreadable. Try again in a minute."); }
  const tier = new Map<string, 1 | 2>(), [head, ...lines] = loud.trim().split(/\r?\n/), col = Object.fromEntries(head.split(",").map((k, i) => [k, i]));
  for (const l of lines) { const r = l.split(","), id = `${r[col.wfo]}${r[col.phenomena]}${+r[col.eventid]}${r[col.vtec_year]}`; if (r[col.is_emergency] === "True") tier.set(id, 2); else if (!tier.has(id)) tier.set(id, 1); }
  const { shp, dbf } = await unzip(zip, /\.(shp|dbf)$/);
  if (!shp || !dbf) throw new Error("The warning archive sent something unreadable. Try again in a minute.");
  const d = new DataView(dbf), rows = d.getUint32(4, true), first = d.getUint16(8, true), wide = d.getUint16(10, true), text = new TextDecoder("latin1"), bytes = new Uint8Array(dbf), field: Record<string, [number, number]> = {};
  for (let p = 32, at = 1; bytes[p] !== 13 && p < first; p += 32) { field[text.decode(bytes.subarray(p, p + 11)).replace(/\0.*$/, "")] = [at, bytes[p + 16]]; at += bytes[p + 16]; }
  const read = (i: number, k: string) => { const f = field[k]; return f ? text.decode(bytes.subarray(first + i * wide + f[0], first + i * wide + f[0] + f[1])).trim() : ""; };
  const s = new DataView(shp), out: Row[] = [];
  for (let p = 100, i = 0; p < shp.byteLength && i < rows; i++) {
    const size = s.getInt32(p + 4) * 2, b = p + 8;
    if (s.getInt32(b, true) === 5) {
      const parts = s.getInt32(b + 36, true), n = parts > 1 ? s.getInt32(b + 48, true) : s.getInt32(b + 40, true), at = b + 44 + parts * 4, ring: Line = [];
      for (let k = 0; k < n; k++) ring.push([s.getFloat64(at + k * 16, true), s.getFloat64(at + k * 16 + 8, true)]);
      const kind = read(i, "PHENOM") as WarnKind, id = `${read(i, "WFO")}${kind}${+read(i, "ETN")}${read(i, "VTEC_YR")}`, own = n - 1, tag = read(i, "DAMAGTAG"), t = when(read(i, "ISSUED"));
      // A warning belongs to the stretch it was issued in, so none is counted twice.
      if (n > 3 && t >= from && t < to) out.push({ id, kind, at: t, ring, lon: ring.slice(0, own).reduce((a, q) => a + q[0], 0) / own, lat: ring.slice(0, own).reduce((a, q) => a + q[1], 0) / own, tier: tier.get(id) ?? (tag === "DESTRUCTIVE" || tag === "CATASTROPHIC" ? 1 : 0) });
    }
    p += 8 + size;
  }
  return out;
}

const held = new Map<string, Promise<Row[]>>();
/** Oldest first. Long stretches come a month at a time, a few together. */
export async function loadIssued(from: number, to: number, tell: (done: number, of: number) => void): Promise<Issued[]> {
  const parts: [number, number][] = [];
  if (to - from <= 32 * DAY) parts.push([from, to]);
  else for (let d = new Date(from), a = from; a < to; ) { const b = Math.min(to, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); parts.push([a, b]); a = b; d = new Date(a); }
  const got: Row[][] = [];
  let done = 0, next = 0;
  await Promise.all(Array.from({ length: Math.min(4, parts.length) }, async () => {
    while (next < parts.length) {
      const i = next++, key = parts[i].join();
      let p = held.get(key);
      if (!p) { p = chunk(...parts[i]); held.set(key, p); p.catch(() => held.delete(key)); if (held.size > 40) held.delete(held.keys().next().value!); }
      got[i] = await p;
      tell(++done, parts.length);
    }
  }));
  const seen = new Set<string>();
  return got.flat().filter((r) => !seen.has(r.id) && !!seen.add(r.id)).sort((a, b) => a.at - b.at);
}
