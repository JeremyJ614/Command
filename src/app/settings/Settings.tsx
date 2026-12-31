"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { locate } from "@/components/studio/AreaPicker";
import { StylePicker } from "@/components/studio/StylePicker";
import s from "@/components/studio/ui.module.css";
import { MAPBOX_MONTHLY_CAP, mapboxUsed } from "@/map/provider";
import { savePrefs, usePrefs } from "@/studio/store";
import { COLOR_SETS } from "@/studio/colors";

const never = () => () => {};

export function Settings() {
  const { style, spots, colors } = usePrefs();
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
        <p>Your places, map and colors.</p>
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
      <section className="glow" style={{ ["--g" as string]: "96, 214, 160" }}>
        <p className={s.label}>Map and data colors</p>
        <p className="hint" style={{ marginBottom: 12 }}>Tap a color to change it. Graphics, legends and background renders follow.</p>
        {COLOR_SETS.map((set) => (
          <details key={set.name} style={{ padding: "8px 0" }}>
            <summary style={{ cursor: "pointer", minHeight: 36 }}>{set.name}</summary>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10, paddingTop: 8 }}>
              {set.colors.map((x) => (
                <label key={x.key} style={{ display: "grid", gap: 4, justifyItems: "center", alignContent: "start", textAlign: "center", fontSize: 13 }}>
                  <input type="color" value={colors[x.key] ?? x.color} style={{ width: "100%", height: 46, padding: 0, border: 0, borderRadius: 12, background: "none" }} onChange={(e) => savePrefs({ colors: { ...colors, [x.key]: e.target.value } })} />
                  {x.label}
                </label>
              ))}
            </div>
            {set.colors.some((x) => colors[x.key]) && (
              <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => savePrefs({ colors: Object.fromEntries(Object.entries(colors).filter(([k]) => !set.colors.some((x) => x.key === k))) })}>Back to the original colors</button>
            )}
          </details>
        ))}
      </section>
      <section className="glow">
        <p className={s.label}>More</p>
        <div style={{ display: "grid", gap: 10 }}>
          <Link className="btn" href="/limits">Free-limit meter</Link>
          <Link className="btn" href="/big-screen">Big screen mode</Link>
          <a className="btn" href="/app/jays-wx.apk" download>Download the Android app (.apk)</a>
        </div>
      </section>
    </main>
  );
}
