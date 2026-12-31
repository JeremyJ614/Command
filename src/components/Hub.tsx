"use client";

/** A hub of videos or pages, arranged the way the owner wants: sections, order and names. */
import Link from "next/link";
import { useState } from "react";
import type { HubId } from "@/lib/catalog";
import { useLayout, type Layout } from "@/studio/layout";
import s from "./Hub.module.css";

const swap = <T,>(list: T[], a: number, b: number) => {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
};

export function Hub({ hub, title, intro, soon }: { hub: HubId; title: string; intro: string; soon: string }) {
  const { layout, items, save, reset } = useLayout(hub);
  const [arranging, setArranging] = useState(false);
  const [added, setAdded] = useState("");
  const name = (id: string) => layout.names[id] || items.get(id)!.title;
  const put = (patch: Partial<Layout>) => save({ ...layout, ...patch });
  const section = (i: number, patch: Partial<Layout["sections"][number]>) => put({ sections: layout.sections.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const move = (id: string, to: number) => put({ sections: layout.sections.map((x, j) => ({ ...x, ids: j === to ? [...x.ids.filter((y) => y !== id), id] : x.ids.filter((y) => y !== id) })) });
  const any = layout.sections.some((x) => x.ids.length);

  return (
    <main className="wrap">
      <header className="title">
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
      {any && (
        <button type="button" className={arranging ? "btn btn-gold" : "btn"} onClick={() => setArranging(!arranging)}>
          {arranging ? "Done arranging" : "Arrange"}
        </button>
      )}

      {layout.sections.map((sec, i) =>
        arranging ? (
          <section key={i} className={s.block}>
            <div className={s.line} style={{ marginBottom: 10 }}>
              <input value={sec.name} maxLength={32} aria-label="Section name" onChange={(e) => section(i, { name: e.target.value })} />
              <button type="button" aria-label="Move section up" disabled={i === 0} onClick={() => put({ sections: swap(layout.sections, i, i - 1) })}>↑</button>
              <button type="button" aria-label="Move section down" disabled={i === layout.sections.length - 1} onClick={() => put({ sections: swap(layout.sections, i, i + 1) })}>↓</button>
              <button type="button" aria-label="Remove empty section" disabled={sec.ids.length > 0} onClick={() => put({ sections: layout.sections.filter((_, j) => j !== i) })}>✕</button>
            </div>
            {sec.ids.map((id, n) => (
              <div key={id} className={s.edit}>
                <div className={s.line}>
                  <input value={layout.names[id] ?? items.get(id)!.title} maxLength={40} aria-label="Name" onChange={(e) => put({ names: { ...layout.names, [id]: e.target.value } })} />
                  <button type="button" aria-label="Move up" disabled={n === 0} onClick={() => section(i, { ids: swap(sec.ids, n, n - 1) })}>↑</button>
                  <button type="button" aria-label="Move down" disabled={n === sec.ids.length - 1} onClick={() => section(i, { ids: swap(sec.ids, n, n + 1) })}>↓</button>
                </div>
                <div className={s.line}>
                  <select value={i} aria-label={`Section for ${name(id)}`} onChange={(e) => move(id, Number(e.target.value))}>
                    {layout.sections.map((x, j) => <option key={j} value={j}>In {x.name}</option>)}
                  </select>
                </div>
              </div>
            ))}
          </section>
        ) : sec.ids.length ? (
          <section key={i}>
            <div className={s.head}><h2>{sec.name}</h2></div>
            <div className={s.list}>
              {sec.ids.map((id) => {
                const it = items.get(id)!;
                return (
                  <Link key={id} href={it.href} className={`glow ${s.card}`} style={{ ["--g" as string]: it.tint }}>
                    <b>{name(id)}</b>
                    <span className="hint">{it.blurb}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null,
      )}

      {arranging && (
        <section className={s.block}>
          <div className={s.line}>
            <input value={added} maxLength={32} placeholder="New section name" aria-label="New section name" onChange={(e) => setAdded(e.target.value)} />
            <button type="button" disabled={!added.trim()} onClick={() => { put({ sections: [...layout.sections, { name: added.trim(), ids: [] }] }); setAdded(""); }}>Add</button>
          </div>
          <button type="button" className="btn" style={{ marginTop: 10 }} onClick={reset}>Back to the original layout</button>
        </section>
      )}

      <p className="hint">{soon}</p>
    </main>
  );
}
