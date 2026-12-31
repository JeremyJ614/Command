/** The data stamp: when, where (nearest town) and what the nearest weather station reads. */
import { loadCities } from "@/studio/places";

export async function weatherStamp() {
  const now = new Date();
  const when = now.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).toUpperCase();
  const at = await new Promise<GeolocationCoordinates | null>((ok) => navigator.geolocation?.getCurrentPosition((p) => ok(p.coords), () => ok(null), { timeout: 8000 }) ?? ok(null));
  if (!at) return when;
  const cities = await loadCities();
  const d = (c: (typeof cities)[number]) => (c[3] - at.latitude) ** 2 + ((c[2] - at.longitude) * Math.cos((at.latitude * Math.PI) / 180)) ** 2;
  const town = cities.reduce((a, b) => (d(b) < d(a) ? b : a));
  let reading = "";
  try {
    const get = async (url: string) => (await fetch(url, { signal: AbortSignal.timeout(8000) })).json();
    const point = await get(`https://api.weather.gov/points/${at.latitude.toFixed(4)},${at.longitude.toFixed(4)}`);
    const stations = await get(point.properties.observationStations);
    const obs = (await get(`${stations.features[0].id}/observations/latest`)).properties;
    const f = obs.temperature.value === null ? null : Math.round(obs.temperature.value * 1.8 + 32);
    const wind = obs.windSpeed.value === null ? null : Math.round(obs.windSpeed.value * 0.621371);
    reading = [f === null ? "" : `${f}°F`, obs.textDescription, wind ? `WIND ${wind} MPH` : ""].filter(Boolean).join(" · ").toUpperCase();
  } catch {}
  return [`${town[0]}, ${town[1]}`.toUpperCase(), reading, when].filter(Boolean).join("\n");
}
