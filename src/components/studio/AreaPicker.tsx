"use client";

import { useEffect, useState } from "react";
import { REGIONS, loadCities, loadStates, type City, type Selection, type Spot, type State } from "@/studio/places";
import { savePrefs, usePrefs } from "@/studio/store";
import s from "./ui.module.css";

export function locate() {
  return new Promise<{ lat: number; lon: number }>((ok, no) => {
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => no(new Error("Location is off for this app. Allow it in your phone's settings.")),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    );
  });
}

const MILES = [60, 120, 250];

export function AreaPicker({ value, onChange, placeOnly }: { value: Selection; onChange: (v: Selection) => void; /** One single place, never a region. */ placeOnly?: boolean }) {
  const [tab, setTab] = useState<"regions" | "states" | "places">(placeOnly || value.kind === "spot" ? "places" : "regions");
  const [states, setStates] = useState<State[]>([]);
  const [error, setError] = useState("");
  const [cities, setCities] = useState<City[]>([]), [find, setFind] = useState("");
  const found = find.trim().length > 1 ? cities.filter((c) => c[0].toLowerCase().startsWith(find.trim().toLowerCase())).slice(0, 6) : [];
  const { spots } = usePrefs();
  useEffect(() => { loadStates().then(setStates).catch((e: Error) => setError(e.message)); }, []);
  const chosen = value.kind === "states" ? value.states : [];
  const miles = value.kind === "spot" ? value.miles : 120;
  const spot = (x: Spot) => onChange({ kind: "spot", spot: x, miles });
  const isSpot = (x: Spot) => value.kind === "spot" && value.spot.name === x.name && value.spot.lat === x.lat;

  const here = () => {
    setError("");
    locate().then((p) => spot({ name: "My location", ...p })).catch((e: Error) => setError(e.message));
  };

  return (
    <div className={s.group}>
      {!placeOnly && <div className={s.seg}>
        {(["regions", "states", "places"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{t === "regions" ? "Regions" : t === "states" ? "States" : "My places"}</button>
        ))}
      </div>}
      {tab === "regions" && (
        <div className={s.chips}>
          {REGIONS.map((r) => (
            <button key={r.name} type="button" className={s.chip} aria-pressed={value.kind === "states" && r.states.length === chosen.length && r.states.every((x) => chosen.includes(x))} onClick={() => onChange({ kind: "states", states: r.states })}>{r.name}</button>
          ))}
        </div>
      )}
      {tab === "states" && (
        <div className={s.checks}>
          {states.map((st) => (
            <label key={st.id} className={s.check}>
              <input type="checkbox" checked={chosen.includes(st.id)} onChange={(e) => {
                const next = e.target.checked ? [...chosen, st.id] : chosen.filter((x) => x !== st.id);
                if (next.length) onChange({ kind: "states", states: next });
              }} />
              {st.name}
            </label>
          ))}
        </div>
      )}
      {tab === "places" && (
        <>
          <div className={s.chips}>
            <button type="button" className={s.chip} aria-pressed={value.kind === "spot" && value.spot.name === "My location"} onClick={here}>Use my location</button>
            {spots.map((x) => <button key={x.name} type="button" className={s.chip} aria-pressed={isSpot(x)} onClick={() => spot(x)}>{x.name}</button>)}
          </div>
          <input type="search" value={find} placeholder="Find a city" aria-label="Find a city" onFocus={() => { loadCities().then(setCities).catch((e: Error) => setError(e.message)); }} onChange={(e) => setFind(e.target.value)} />
          {found.length > 0 && <div className={s.chips}>{found.map((c) => <button key={`${c[0]}${c[1]}${c[2]}`} type="button" className={s.chip} aria-pressed={isSpot({ name: c[0], lat: c[3], lon: c[2] })} onClick={() => { spot({ name: c[0], lat: c[3], lon: c[2] }); setFind(""); }}>{c[0]}, {c[1]}</button>)}</div>}
          {placeOnly && <p className="hint">{value.kind === "spot" ? `Showing ${value.spot.name}.` : "Showing the biggest city in your chosen states until you pick a place."}</p>}
          {!placeOnly && value.kind === "spot" && (
            <div className={s.seg}>
              {MILES.map((m) => <button key={m} type="button" aria-pressed={miles === m} onClick={() => onChange({ ...value, miles: m })}>{m} miles</button>)}
            </div>
          )}
          {!spots.length && <p className="hint">Save places in Settings and they show up here.</p>}
        </>
      )}
      {error && <p className="hint" role="alert" style={{ color: "var(--bad)" }}>{error}</p>}
    </div>
  );
}

export const setArea = (selection: Selection) => savePrefs({ selection });
