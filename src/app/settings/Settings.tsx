"use client";

import { useState, useSyncExternalStore } from "react";
import { locate } from "@/components/studio/AreaPicker";
import { StylePicker } from "@/components/studio/StylePicker";
import s from "@/components/studio/ui.module.css";
import { MAPBOX_MONTHLY_CAP, mapboxUsed } from "@/map/provider";
import { savePrefs, usePrefs } from "@/studio/store";

const never = () => () => {};

export function Settings() {
  const { style, spots } = usePrefs();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const used = useSyncExternalStore(never, mapboxUsed, () => 0);

  const add = async () => {
    setBusy(true);
    setNote("");
    try {
      const at = await locate(), label = name.trim();
      savePrefs({ spots: [...spots.filter((x) => x.name !== label), { name: label, ...at }] });
      setName("");
    } catch (e) {
      setNote((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <main className="wrap">
      <header className="title">
        <h1>Settings</h1>
        <p>Your places and your map.</p>
      </header>
      <section className="glow">
        <div className={s.group}>
          <p className={s.label}>My places</p>
          {spots.map((x) => (
            <div key={x.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <span>{x.name} <small className="hint">{x.lat.toFixed(2)}, {x.lon.toFixed(2)}</small></span>
              <button type="button" className="btn" onClick={() => savePrefs({ spots: spots.filter((y) => y !== x) })}>Remove</button>
            </div>
          ))}
          <input className={s.text} value={name} maxLength={28} placeholder="Name where you are now" aria-label="Name for this place" onChange={(e) => setName(e.target.value)} />
          <button type="button" className="btn btn-gold" disabled={!name.trim() || busy} onClick={add}>{busy ? "Finding you…" : "Save current location"}</button>
          {note && <p className="hint" role="alert" style={{ color: "var(--bad)" }}>{note}</p>}
        </div>
      </section>
      <section className="glow" style={{ ["--g" as string]: "242, 199, 92" }}>
        <p className={s.label}>Default map</p>
        <StylePicker value={style} onChange={(v) => savePrefs({ style: v })} />
        <p className="hint" style={{ marginTop: 12 }}>Mapbox this month: {used.toLocaleString()} of {MAPBOX_MONTHLY_CAP.toLocaleString()} map loads. After that the app switches to MapLibre by itself.</p>
      </section>
    </main>
  );
}
