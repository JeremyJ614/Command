"use client";

import { useRef } from "react";
import { toneTable } from "@/editor/curves";
import { DEFAULT_TONE, type Tone } from "@/editor/types";
import s from "./editor.module.css";

/** Drag the five points to bend the curve; the three sliders are the levels handles. */
export function ToneControls({ tone, set }: { tone: Tone; set: (t: Tone) => void }) {
  const box = useRef<SVGSVGElement>(null), point = useRef(-1);
  const table = toneTable(tone);
  const path = Array.from({ length: 64 }, (_, i) => `${i ? "L" : "M"}${(i / 63) * 100},${100 - (table[Math.round((i / 63) * 255) * 4] / 255) * 100}`).join("");
  const move = (e: React.PointerEvent) => {
    if (point.current < 0 || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const curve = [...tone.curve] as Tone["curve"];
    curve[point.current] = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height));
    set({ ...tone, curve });
  };
  return (
    <div className={s.stack}>
      <svg ref={box} className={s.curve} viewBox="-4 -4 108 108" aria-label="Tone curve" onPointerMove={move} onPointerUp={() => (point.current = -1)} onPointerCancel={() => (point.current = -1)}>
        <path d="M25,0V100M50,0V100M75,0V100M0,25H100M0,50H100M0,75H100M0,0H100V100H0Z" className={s.grid} />
        <path d={path} className={s.line} />
        {tone.curve.map((y, i) => (
          <circle
            key={i}
            cx={i * 25}
            cy={100 - y * 100}
            r={4.5}
            onPointerDown={(e) => {
              point.current = i;
              box.current!.setPointerCapture(e.pointerId);
            }}
          />
        ))}
      </svg>
      {(
        [
          ["black", "Black point", 0, 0.6],
          ["gamma", "Midtones", 0.3, 2.5],
          ["white", "White point", 0.4, 1],
        ] as const
      ).map(([k, label, min, max]) => (
        <label key={k} className={s.slider}>
          <span>{label}</span>
          <b>{tone[k].toFixed(2)}</b>
          <input type="range" min={min} max={max} step={0.01} value={tone[k]} onChange={(e) => set({ ...tone, [k]: Number(e.target.value) })} />
        </label>
      ))}
      <button className="btn" onClick={() => set({ ...DEFAULT_TONE })}>
        Reset curve and levels
      </button>
    </div>
  );
}
