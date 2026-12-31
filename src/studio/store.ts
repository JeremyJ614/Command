"use client";

/** The owner's choices, kept on the phone. */
import { useSyncExternalStore } from "react";
import { DEFAULT_STYLE, type StyleId } from "@/map/styles/types";
import type { Selection, Spot } from "./places";
import type { Colors } from "@/lib/colors/pick";

export type Prefs = { selection: Selection; style: StyleId; spots: Spot[]; colors: Colors };
const DEFAULTS: Prefs = { selection: { kind: "states", states: ["OH", "IN", "KY", "WV", "IL"] }, style: DEFAULT_STYLE, spots: [], colors: {} };
const KEY = "wx:prefs";
const listeners = new Set<() => void>();
let memo: { raw: string | null; value: Prefs } = { raw: null, value: DEFAULTS };

function read(): Prefs {
  const raw = localStorage.getItem(KEY);
  if (raw !== memo.raw) {
    try {
      memo = { raw, value: { ...DEFAULTS, ...JSON.parse(raw ?? "{}") } };
    } catch {
      memo = { raw, value: DEFAULTS };
    }
  }
  return memo.value;
}

export function savePrefs(patch: Partial<Prefs>) {
  localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch }));
  listeners.forEach((f) => f());
}

export function usePrefs() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    read,
    () => DEFAULTS,
  );
}
