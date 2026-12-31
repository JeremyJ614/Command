"use client";

import { STYLE_LABEL, type StyleId } from "@/map/styles/types";
import s from "./ui.module.css";

/** The nine Weather Center maps the owner asked for. */
export const MAPS: StyleId[] = ["vip-gold", "golden-slate", "data-glass", "satellite-night", "night-lights", "goes", "storm-gray", "titanium", "golden-hour"];

export function StylePicker({ value, onChange }: { value: StyleId; onChange: (v: StyleId) => void }) {
  return (
    <div className={s.chips}>
      {MAPS.map((m) => <button key={m} type="button" className={s.chip} aria-pressed={value === m} onClick={() => onChange(m)}>{STYLE_LABEL[m]}</button>)}
    </div>
  );
}
