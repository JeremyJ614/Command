/** The Weather Center's wind colors, set at gust strengths (mph). Surface, streamlines and legend. */
export const BANDS: { from: number; color: string }[] = [
  { from: 0, color: "#3b64ff" },
  { from: 15, color: "#27b4ff" },
  { from: 25, color: "#43e0b4" },
  { from: 35, color: "#ecec55" },
  { from: 45, color: "#ffa53a" },
  { from: 58, color: "#ff4a64" },
  { from: 75, color: "#ff54ee" },
];

/** The ground under them: the same hues, deep enough for the light to read on top. */
const RAMP: [number, [number, number, number]][] = [
  [0, [16, 24, 66]], [10, [30, 52, 140]], [17, [30, 108, 214]], [26, [20, 168, 190]], [34, [46, 196, 122]], [40, [214, 200, 62]],
  [49, [242, 134, 40]], [60, [236, 52, 82]], [76, [226, 58, 214]], [96, [255, 214, 250]], [120, [255, 255, 255]],
];

export function rampColor(mph: number): [number, number, number] {
  if (mph <= 0) return RAMP[0][1];
  for (let i = 1; i < RAMP.length; i++) {
    const [b, cb] = RAMP[i], [a, ca] = RAMP[i - 1];
    if (mph <= b) {
      const t = (mph - a) / (b - a);
      return [0, 1, 2].map((k) => Math.round(ca[k] + (cb[k] - ca[k]) * t)) as [number, number, number];
    }
  }
  return RAMP[RAMP.length - 1][1];
}

export function bandColor(mph: number) {
  let color = BANDS[0].color;
  for (const b of BANDS) if (mph >= b.from) color = b.color;
  return color;
}
