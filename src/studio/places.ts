/** The places a film can cover: states, ready-made regions and the owner's saved spots. */
import type { Bounds } from "./geo";

export type State = { id: string; name: string; rings: [number, number][][] };
export type City = [name: string, state: string, lon: number, lat: number, pop: number];
export type Spot = { name: string; lat: number; lon: number };
export type Selection = { kind: "states"; states: string[] } | { kind: "spot"; spot: Spot; miles: number };

export const REGIONS: { name: string; states: string[] }[] = [
  { name: "Ohio Valley", states: ["OH", "IN", "KY", "WV", "IL"] },
  { name: "Great Lakes", states: ["MI", "OH", "IN", "IL", "WI", "MN", "PA", "NY"] },
  { name: "Midwest", states: ["OH", "IN", "IL", "MI", "WI", "MN", "IA", "MO", "ND", "SD", "NE", "KS"] },
  { name: "Northeast", states: ["ME", "NH", "VT", "MA", "RI", "CT", "NY", "NJ", "PA"] },
  { name: "Mid-Atlantic", states: ["NY", "NJ", "PA", "DE", "MD", "DC", "VA", "WV"] },
  { name: "Southeast", states: ["VA", "NC", "SC", "GA", "FL", "AL", "MS", "TN", "KY"] },
  { name: "Gulf Coast", states: ["TX", "LA", "MS", "AL", "FL"] },
  { name: "Dixie Alley", states: ["AR", "LA", "MS", "AL", "TN", "GA"] },
  { name: "Tornado Alley", states: ["TX", "OK", "KS", "NE", "SD", "IA"] },
  { name: "Southern Plains", states: ["TX", "OK", "KS"] },
  { name: "Northern Plains", states: ["ND", "SD", "NE", "MT", "WY"] },
  { name: "Southwest", states: ["AZ", "NM", "NV", "UT", "CO"] },
  { name: "West Coast", states: ["CA", "OR", "WA"] },
  { name: "Northwest", states: ["WA", "OR", "ID", "MT", "WY"] },
  { name: "Lower 48", states: "AL AZ AR CA CO CT DE FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" ") },
];

let states: Promise<State[]> | undefined, cities: Promise<City[]> | undefined, outlines: Promise<[number, number][][]> | undefined;
let towns: Promise<City[]> | undefined;
const json = <T>(url: string) => fetch(url).then((r) => {
  if (!r.ok) throw new Error("Map data didn't load");
  return r.json() as Promise<T>;
});
export const loadStates = () => (states ??= json<State[]>("/geo/states.json"));
export const loadCities = () => (cities ??= json<City[]>("/geo/cities.json"));
/** Every incorporated town in the country, for close maps; bigger unincorporated places come from the short list. */
export const loadTowns = () => (towns ??= Promise.all([json<City[]>("/geo/towns.json"), loadCities()]).then(([all, big]) => {
  const near = new Set(all.flatMap(([, , x, y]) => [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => `${Math.round(x * 12) + a},${Math.round(y * 12) + b}`))));
  return [...all, ...big.filter((c) => c[1].length === 2 && c[1] !== "MX" && !near.has(`${Math.round(c[2] * 12)},${Math.round(c[3] * 12)}`))].sort((a, b) => b[4] - a[4]);
}));
export const loadOutlines = () => (outlines ??= json<[number, number][][]>("/geo/outlines.json"));

export function boundsOf(sel: Selection, all: State[]): Bounds {
  if (sel.kind === "spot") {
    const dLat = sel.miles / 69, dLon = dLat / Math.cos((sel.spot.lat * Math.PI) / 180);
    return [sel.spot.lon - dLon, sel.spot.lat - dLat, sel.spot.lon + dLon, sel.spot.lat + dLat];
  }
  let w = 180, s = 90, e = -180, n = -90;
  for (const st of all) {
    if (!sel.states.includes(st.id)) continue;
    for (const ring of st.rings) {
      for (const [x, y] of ring) {
        if (x > 0) continue; // Alaska's far islands cross the date line
        w = Math.min(w, x);
        e = Math.max(e, x);
        s = Math.min(s, y);
        n = Math.max(n, y);
      }
    }
  }
  return w < e ? [w, s, e, n] : [-125, 24, -66, 50];
}

/** "Ohio Valley", "Ohio", "Ohio and Indiana", "Lakeview area" … */
export function nameOf(sel: Selection, all: State[]): string {
  if (sel.kind === "spot") return `${sel.spot.name} area`;
  const same = REGIONS.find((r) => r.states.length === sel.states.length && r.states.every((x) => sel.states.includes(x)));
  if (same) return same.name === "Lower 48" ? "United States" : same.name;
  const names = all.filter((s) => sel.states.includes(s.id)).map((s) => s.name);
  if (names.length === 1) return names[0];
  if (names.length === 2) return names.join(" and ");
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return "Your region";
}
