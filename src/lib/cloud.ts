/** What a background render needs to know, shared by the phone, the server and the render page. */
import type { Selection } from "@/studio/places";
import type { StyleId } from "@/map/styles/types";

export type CloudSpec = { selection: Selection; style: StyleId; hours: number; seconds: number; title: string; terrain: number; lift: number; width: number; colors?: Record<string, string> };
export type CloudSize = "feed" | "story";
export type Recipe = { id: string; name: string; spec: CloudSpec; sizes: CloudSize[]; morning: boolean };
export type Render = {
  id: string;
  name: string;
  size: CloudSize;
  status: "queued" | "running" | "uploading" | "done" | "failed" | "cancelled";
  bytes: number | null;
  note: string | null;
  created_at: string;
  video?: string;
  thumb?: string;
};
export type CloudState = { recipes: Recipe[]; renders: Render[]; pushKey: string | null };

/** Stays under the storage file limit whatever the length. */
export const CLOUD_BYTES = 45_000_000;

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function cleanSpec(raw: unknown): CloudSpec | null {
  const s = raw as Partial<CloudSpec> | null;
  const sel = s?.selection;
  if (!s || !sel || (sel.kind !== "states" && sel.kind !== "spot") || typeof s.style !== "string") return null;
  if (sel.kind === "states" && !(Array.isArray(sel.states) && sel.states.length && sel.states.length <= 60)) return null;
  if (sel.kind === "spot" && !(sel.spot && Number.isFinite(sel.spot.lat) && Number.isFinite(sel.spot.lon))) return null;
  return {
    selection: sel,
    style: s.style as StyleId,
    hours: num(s.hours, 12, 120, 48),
    seconds: num(s.seconds, 10, 30, 20),
    title: typeof s.title === "string" ? s.title.slice(0, 46) : "",
    terrain: num(s.terrain, 0, 2.5, 1),
    lift: num(s.lift, 0, 2.5, 1),
    width: s.width === 1440 ? 1440 : 1080,
    colors: Object.fromEntries(Object.entries(s.colors ?? {}).filter(([k, v]) => /^[a-z]+\.\d{1,2}$/.test(k) && typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)).slice(0, 40)),
  };
}
export const cleanSizes = (v: unknown): CloudSize[] => {
  const out = (Array.isArray(v) ? v : []).filter((x): x is CloudSize => x === "feed" || x === "story");
  return out.length ? [...new Set(out)] : ["feed"];
};
export const cleanName = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : "Wind gusts");
export const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);
