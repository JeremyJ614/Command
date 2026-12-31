/**
 * Which map library draws a new basemap. Mapbox until this phone has used this app's 10,000
 * loads for the month, then MapLibre with free tiles. The Weather Center is not touched.
 */
export type MapProvider = "mapbox" | "maplibre";

export const MAPBOX_MONTHLY_CAP = 10_000;
const KEY = "wx:mapbox-loads";

export const mapboxToken = () => {
  const t = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  return t?.startsWith("pk.") ? t : null;
};

export function mapboxUsed(): number {
  try {
    const [month, n] = JSON.parse(localStorage.getItem(KEY) ?? "[]") as [string, number];
    return month === new Date().toISOString().slice(0, 7) ? n : 0;
  } catch {
    return 0;
  }
}

/** Counts one Mapbox load if the month's cap allows it. */
export function claimMapbox(): boolean {
  if (!mapboxToken()) return false;
  const used = mapboxUsed();
  if (used >= MAPBOX_MONTHLY_CAP) return false;
  localStorage.setItem(KEY, JSON.stringify([new Date().toISOString().slice(0, 7), used + 1]));
  return true;
}
