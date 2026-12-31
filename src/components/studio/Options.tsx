"use client";

/** An item's own choices, drawn from its option list. Nothing here needs typing except real text. */
import type { Option, Value, Values } from "@/studio/items/types";
import s from "./ui.module.css";

export function Options({ options, values, onChange }: { options: Option[]; values: Values; onChange: (v: Values) => void }) {
  const set = (key: string, v: Value) => onChange({ ...values, [key]: v });
  return (
    <div className={s.group}>
      {options.filter((o) => !o.when || o.when(values)).map((o) => {
        const v = values[o.key], id = `opt-${o.key}`;
        return (
          <div key={o.key} role="group" aria-labelledby={`${id}-label`}>
            {o.kind !== "toggle" && <p id={`${id}-label`} className={s.label}>{o.label}{o.kind === "range" && <small className="hint"> {String(v)}</small>}</p>}
            {o.kind === "choice" && (o.choices.length <= 4
              ? <div className={s.seg}>{o.choices.map((c) => <button key={c.value} type="button" aria-pressed={v === c.value} onClick={() => set(o.key, c.value)}>{c.label}</button>)}</div>
              : <div className={s.chips}>{o.choices.map((c) => <button key={c.value} type="button" className={s.chip} aria-pressed={v === c.value} onClick={() => set(o.key, c.value)}>{c.label}</button>)}</div>)}
            {o.kind === "many" && (
              <div className={s.checks}>
                {o.choices.map((c) => {
                  const on = (v as string[]).includes(c.value);
                  return <label key={c.value} className={s.check}><input type="checkbox" checked={on} onChange={() => set(o.key, on ? (v as string[]).filter((x) => x !== c.value) : [...(v as string[]), c.value])} />{c.label}</label>;
                })}
              </div>
            )}
            {o.kind === "toggle" && <label id={`${id}-label`} className={s.check}><input type="checkbox" checked={v === true} onChange={(e) => set(o.key, e.target.checked)} />{o.label}</label>}
            {o.kind === "range" && <input type="range" className={s.range} aria-labelledby={`${id}-label`} min={o.min} max={o.max} step={o.step} value={Number(v)} onChange={(e) => set(o.key, Number(e.target.value))} />}
            {o.kind === "text" && <input className={s.text} aria-labelledby={`${id}-label`} maxLength={o.max} value={String(v)} onChange={(e) => set(o.key, e.target.value)} />}
            {o.hint && <p className="hint" style={{ marginTop: 6 }}>{o.hint}</p>}
          </div>
        );
      })}
    </div>
  );
}
