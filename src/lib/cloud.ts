/** What a background render needs to know, shared by the phone, the server and the render page. */
import type { Selection } from "@/studio/places";
import type { StyleId } from "@/map/styles/types";
import type { Values } from "@/studio/items/types";

export type CloudSpec = { item: string; selection: Selection; style: StyleId; seconds: number; title: string; sub: string; width: number; colors?: Record<string, string>; values: Values };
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

/** An item's own choices, bounded. The item checks them against its options when it renders. */
function cleanValues(raw: unknown): Values {
  const ok = (v: unknown) => typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 400) || (Array.isArray(v) && v.length <= 80 && v.every((x) => typeof x === "string" && x.length <= 80));
  return Object.fromEntries(Object.entries((raw ?? {}) as Values).filter(([k, v]) => /^[a-zA-Z]{1,24}$/.test(k) && ok(v)).slice(0, 40));
}

/** Templates saved before the shared studio were all the wind video. */
type Old = { hours?: number; terrain?: number; lift?: number };
export function cleanSpec(raw: unknown): CloudSpec | null {
  const s = raw as (Partial<CloudSpec> & Old) | null;
  const sel = s?.selection;
  if (!s || !sel || (sel.kind !== "states" && sel.kind !== "spot") || typeof s.style !== "string") return null;
  if (sel.kind === "states" && !(Array.isArray(sel.states) && sel.states.length && sel.states.length <= 60)) return null;
  if (sel.kind === "spot" && !(sel.spot && Number.isFinite(sel.spot.lat) && Number.isFinite(sel.spot.lon))) return null;
  const item = s.item ?? "wind-3d";
  if (typeof item !== "string" || !/^[a-z0-9-]{2,40}$/.test(item)) return null;
  return {
    item,
    selection: sel,
    style: s.style as StyleId,
    seconds: num(s.seconds, 5, 60, 20),
    title: typeof s.title === "string" ? s.title.slice(0, 46) : "",
    sub: typeof s.sub === "string" ? s.sub.slice(0, 80) : "",
    values: s.item ? cleanValues(s.values) : { hours: String(s.hours ?? 48), terrain: num(s.terrain, 0, 2.5, 1), lift: num(s.lift, 0, 2.5, 1) },
    width: s.width === 1440 ? 1440 : 1080,
    colors: Object.fromEntries(Object.entries(s.colors ?? {}).filter(([k, v]) => /^[a-z]+\.\d{1,2}$/.test(k) && typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)).slice(0, 90)),
  };
}
export const cleanSizes = (v: unknown): CloudSize[] => {
  const out = (Array.isArray(v) ? v : []).filter((x): x is CloudSize => x === "feed" || x === "story");
  return out.length ? [...new Set(out)] : ["feed"];
};
export const cleanName = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : "Untitled");
export const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);
