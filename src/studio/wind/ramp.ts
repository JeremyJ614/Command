/** Wind colors, set at gust strengths (mph). The owner can change them in Settings. */
import { pick, type Colors } from "@/lib/colors/pick";

export const BANDS: { from: number; color: string }[] = [
  { from: 0, color: "#3b64ff" },
  { from: 15, color: "#27b4ff" },
  { from: 25, color: "#43e0b4" },
  { from: 35, color: "#ecec55" },
  { from: 45, color: "#ffa53a" },
  { from: 58, color: "#ff4a64" },
  { from: 75, color: "#ff54ee" },
];
export const bandKey = (i: number) => `wind.${i}`;

type Stops = [number, [number, number, number]][];
/** The ground under the streamlines: the same hues, deep enough for the light to read on top. */
const GROUND: Stops = [
  [0, [16, 24, 66]], [10, [30, 52, 140]], [17, [30, 108, 214]], [26, [20, 168, 190]], [34, [46, 196, 122]], [40, [214, 200, 62]],
  [49, [242, 134, 40]], [60, [236, 52, 82]], [76, [226, 58, 214]], [96, [255, 214, 250]], [120, [255, 255, 255]],
];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export function windPalette(colors?: Colors) {
  const bands = BANDS.map((b, i) => ({ from: b.from, color: pick(colors, bandKey(i), b.color) }));
  // Untouched colors keep the hand-tuned ground; changed ones carry down to the ground too.
  const changed = bands.some((b, i) => b.color !== BANDS[i].color);
  const stops: Stops = changed
    ? [[0, rgb(bands[0].color).map((v) => v * 0.25) as [number, number, number]], ...bands.map((b, i): Stops[number] => [(b.from + (bands[i + 1]?.from ?? b.from + 20)) / 2, rgb(b.color).map((v) => v * 0.84) as [number, number, number]]), [120, [255, 255, 255]]]
    : GROUND;
  return {
    bands,
    /** Ground color at a gust speed. */
    ground(mph: number): [number, number, number] {
      if (mph <= 0) return stops[0][1];
      for (let i = 1; i < stops.length; i++) {
        const [b, cb] = stops[i], [a, ca] = stops[i - 1];
        if (mph <= b) {
          const t = (mph - a) / (b - a);
          return [0, 1, 2].map((k) => Math.round(ca[k] + (cb[k] - ca[k]) * t)) as [number, number, number];
        }
      }
      return stops[stops.length - 1][1];
    },
    /** Label and legend color at a gust speed. */
    at(mph: number) {
      let color = bands[0].color;
      for (const b of bands) if (mph >= b.from) color = b.color;
      return color;
    },
  };
}
export type Palette = ReturnType<typeof windPalette>;
