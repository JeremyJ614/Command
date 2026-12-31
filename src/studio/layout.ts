/** How the owner arranged a hub: sections, their order, and any new names. Kept on the phone. */
import { useMemo, useSyncExternalStore } from "react";
import { ITEMS, type HubId, type Item } from "@/lib/catalog";

export type Section = { name: string; ids: string[] };
export type Layout = { sections: Section[]; names: Record<string, string> };

const key = (hub: HubId) => `wx:layout:${hub}`;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

/** The saved arrangement, with anything newly built added to its home section. */
function merge(hub: HubId, raw: string | null): Layout {
  let saved: Partial<Layout> = {};
  try {
    saved = JSON.parse(raw ?? "{}");
  } catch {}
  const mine = ITEMS.filter((i) => i.hub === hub), known = new Set(mine.map((i) => i.id)), placed = new Set<string>();
  const sections = (saved.sections ?? []).map((s) => ({ name: s.name, ids: s.ids.filter((id) => known.has(id) && !placed.has(id) && (placed.add(id), true)) }));
  for (const item of mine) {
    if (placed.has(item.id)) continue;
    let home = sections.find((s) => s.name === item.section);
    if (!home) sections.push((home = { name: item.section, ids: [] }));
    home.ids.push(item.id);
  }
  return { sections, names: saved.names ?? {} };
}

export function useLayout(hub: HubId) {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(key(hub)), () => null);
  const layout = useMemo(() => merge(hub, raw), [hub, raw]);
  const save = (next: Layout) => {
    localStorage.setItem(key(hub), JSON.stringify(next));
    listeners.forEach((f) => f());
  };
  const reset = () => {
    localStorage.removeItem(key(hub));
    listeners.forEach((f) => f());
  };
  const items = new Map<string, Item>(ITEMS.map((i) => [i.id, i]));
  return { layout, items, save, reset };
}
