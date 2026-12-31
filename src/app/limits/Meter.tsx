"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { MODAL_CREDIT, MODAL_PER_SECOND, MODAL_STOP, SUPABASE_DB, SUPABASE_FILES, type Usage } from "@/lib/limits";
import { MAPBOX_MONTHLY_CAP, mapboxUsed } from "@/map/provider";
import { cloud } from "@/studio/cloud";

const never = () => () => {};
const mb = (n: number) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;

function Bar({ name, used, max, text, note }: { name: string; used: number; max: number; text: string; note: string }) {
  const part = Math.min(1, used / max);
  const color = part > 0.85 ? "var(--bad)" : part > 0.6 ? "var(--accent)" : "var(--good)";
  return (
    <section className="glow">
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h2 style={{ fontSize: 19 }}>{name}</h2>
        <b style={{ color }}>{text}</b>
      </div>
      <div style={{ height: 9, borderRadius: 9, background: "#0b0d24", overflow: "hidden", margin: "10px 0" }} role="meter" aria-label={name} aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ height: "100%", background: color, transform: `scaleX(${Math.max(0.01, part)})`, transformOrigin: "left" }} />
      </div>
      <p className="hint">{note}</p>
    </section>
  );
}

export function Meter() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState("");
  const maps = useSyncExternalStore(never, mapboxUsed, () => 0);
  useEffect(() => {
    cloud<Usage>(undefined, "?usage=1").then(setUsage).catch((e: Error) => setError(e.message));
  }, []);
  const cost = (usage?.seconds ?? 0) * MODAL_PER_SECOND;
  return (
    <main className="wrap">
      <header className="title">
        <h1>Free limits</h1>
        <p>What this app has used. Green is safe.</p>
      </header>
      {error && <p className="hint" role="alert" style={{ color: "var(--bad)" }}>{error}</p>}
      <Bar name="Mapbox maps" used={maps} max={MAPBOX_MONTHLY_CAP} text={`${maps.toLocaleString()} of ${MAPBOX_MONTHLY_CAP.toLocaleString()}`} note="This phone, this month. At the cap the app switches to MapLibre by itself." />
      {usage && (
        <>
          <Bar name="Render credit" used={cost} max={MODAL_CREDIT} text={`about $${cost.toFixed(2)} of $${MODAL_CREDIT}`} note={`${usage.renders} cloud render${usage.renders === 1 ? "" : "s"} this month. Cloud renders stop at $${MODAL_STOP}; videos made on the phone are always free.`} />
          <Bar name="Video storage" used={usage.storage} max={SUPABASE_FILES} text={`${mb(usage.storage)} of 1,000 MB`} note="Videos are cleared after 14 days or at 700 MB." />
          <Bar name="Database" used={usage.db} max={SUPABASE_DB} text={`${mb(usage.db)} of 500 MB`} note="Templates, gallery entries and alerts." />
        </>
      )}
      <section className="glow">
        <h2 style={{ fontSize: 19 }}>Vercel</h2>
        <p className="hint" style={{ marginBottom: 12 }}>Pages are static, data loads straight to your phone and videos render elsewhere, so this app uses very little. Vercel only shows the exact numbers on its own site.</p>
        <div style={{ display: "grid", gap: 10 }}>
          <a className="btn" href="https://vercel.com/jays20/~/usage" target="_blank" rel="noreferrer">Vercel usage</a>
          <a className="btn" href="https://modal.com/settings/usage" target="_blank" rel="noreferrer">Modal usage</a>
        </div>
      </section>
    </main>
  );
}
