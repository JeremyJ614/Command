/** First-color reports from the USA National Phenology Network, gathered twice a day by the Weather Center. */
import { getJson } from "./fetch";

export const DAY = 86_400_000;
export type Site = [lon: number, lat: number, first: number, species: number, needles: 0 | 1, state?: number, last?: number, elev?: number];
export type Report = { built?: string; season: string; current: boolean; start: string; end: string; species: string[]; states?: string[]; sites: Site[] };
export const loadFall = () => getJson<Report>("https://raw.githubusercontent.com/JeremyJ614/Weather/data/fall/report.json", "The fall color reports", 60);

export const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const a = [...xs].sort((p, q) => p - q), m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
export const date = (t: number, long = false) => new Date(t).toLocaleDateString("en-US", { month: long ? "long" : "short", day: "numeric", timeZone: "UTC" });

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Yellow-green when it turns, amber in a few weeks, deep red after six. */
export function leaf(colors: string[], days: number) {
  const k = Math.max(0, Math.min(1, days / 42)) * 2, a = rgb(colors[k < 1 ? 0 : 1]), b = rgb(colors[k < 1 ? 1 : 2]), f = k < 1 ? k : k - 1;
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * f).toString(16).padStart(2, "0")).join("")}`;
}
export function weeksOf(sites: Site[], start: number, end: number) {
  const out = new Array<number>(Math.max(1, Math.ceil((end - start) / (7 * DAY)))).fill(0);
  for (const s of sites) out[Math.min(out.length - 1, Math.max(0, Math.floor((s[2] - start) / (7 * DAY))))]++;
  return out;
}

/** Leaves drifting down past the camera: seeded, so every piece of a render draws the same ones. */
export function drift(g: CanvasRenderingContext2D, W: number, H: number, t: number, colors: string[], count = 16) {
  const u = W / 1080;
  g.save();
  for (let i = 0; i < count; i++) {
    const r = (n: number) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
    const near = 0.4 + r(1) * 0.9, y = ((r(2) + t * (0.035 + 0.05 * near)) % 1.15) * H - H * 0.07, x = r(3) * W + Math.sin(t * (0.5 + r(4)) + r(5) * 6) * 60 * u * near;
    g.save();
    g.translate(x, y);
    g.rotate(Math.sin(t * (0.7 + r(6)) + r(7) * 6) * 1.2 + r(8) * 6);
    g.scale(Math.cos(t * (1 + r(9)) + r(10) * 6) * 0.75 + 0.25, 1);
    g.globalAlpha = 0.24 + 0.3 * r(11);
    const s = 17 * u * near;
    g.fillStyle = leaf(colors, r(12) * 42);
    g.beginPath();
    g.moveTo(0, -s);
    g.bezierCurveTo(s * 0.95, -s * 0.45, s * 0.6, s * 0.55, 0, s);
    g.bezierCurveTo(-s * 0.6, s * 0.55, -s * 0.95, -s * 0.45, 0, -s);
    g.fill();
    g.strokeStyle = "rgba(40,14,4,0.55)";
    g.lineWidth = 1.2 * u;
    g.beginPath();
    g.moveTo(0, -s * 0.8);
    g.lineTo(0, s * 1.35);
    g.stroke();
    g.restore();
  }
  g.restore();
}
