/**
 * Storm Timing Index (port of VIP's Severe Timing): hour-by-hour hazard chances from
 * the model profile, the worst stretch of the window, and whether it falls after dark.
 * Pure; shared by the API, the page and tests.
 */

export const HAZ = {
  tornado: { label: "Tornado", color: "#ef4444", trigger: 5 },
  wind: { label: "Wind", color: "#22d3ee", trigger: 10 },
  hail: { label: "Hail", color: "#a855f7", trigger: 8 },
} as const;
export type Haz = keyof typeof HAZ;
export const HAZARDS = Object.keys(HAZ) as Haz[];

/** The six SPC-style threat words, by SWTI score (VIP's bands). */
export const RISK = [
  { at: 80, label: "High", color: "#d946ef" },
  { at: 60, label: "Moderate", color: "#ef4444" },
  { at: 40, label: "Enhanced", color: "#f97316" },
  { at: 20, label: "Slight", color: "#eab308" },
  { at: 8, label: "Marginal", color: "#86efac" },
  { at: 0, label: "None", color: "#4ade80" },
] as const;
export const riskIndex = (score: number) =>
  RISK.findIndex((r) => score >= r.at);

/**
 * How much the instability lets the other ingredients matter: 0 with no CAPE, 1 from
 * 500 J/kg. VIP scored shear and helicity even with zero CAPE, which put 20% tornado
 * chances on a cold, stable night; without fuel there are no storms to organize.
 */
export const fuel = (cape: number) =>
  Math.min(1, Math.sqrt(Math.max(0, cape) / 500));

/** The hour's threat for timing: the SWTI, held back by the fuel available. */
export const threat = (swtiScore: number, cape: number) =>
  Math.round(swtiScore * fuel(cape));

/** Percent chances from CAPE (J/kg), 0–1 km-ish SRH (m²/s²), 0–6 km shear (kt) and LI. Ours, not the SPC's. */
export function hazardProbs(
  cape: number,
  srh: number,
  shear: number,
  li: number,
) {
  const tornado = Math.min(
    100,
    (cape > 0 ? (cape / 1500) ** 0.6 * 20 : 0) +
      (srh > 0 ? (srh / 300) ** 0.7 * 12 : 0) +
      (shear > 0 ? (shear / 60) * 8 : 0) +
      (li < -3 ? Math.min(10, Math.abs(li) * 2) : 0),
  );
  const wind = Math.min(
    100,
    (shear > 0 ? (shear / 80) * 25 : 0) +
      (cape > 500 ? (cape / 2000) * 15 : 0) +
      (srh > 100 ? (srh / 500) * 10 : 0),
  );
  const hail = Math.min(
    100,
    (cape > 0 ? (cape / 2000) ** 0.5 * 22 : 0) +
      (shear > 0 ? (shear / 70) * 18 : 0) +
      (li < -2 ? Math.min(8, Math.abs(li) * 1.5) : 0),
  );
  const g = fuel(cape);
  const r = (v: number) => Math.round(Math.max(0, v * g) * 10) / 10;
  return { tornado: r(tornado), wind: r(wind), hail: r(hail) };
}

/** Which hazard leads an hour, each measured against its own trigger. */
export function leader(p: Record<Haz, number>): Haz {
  return HAZARDS.reduce((a, b) =>
    p[b] / HAZ[b].trigger > p[a] / HAZ[a].trigger ? b : a,
  );
}

/** Local "YYYY-MM-DDTHH:MM" is after dark, given that day's sunrise and sunset. */
export function isNight(
  time: string,
  sun: { date: string; rise: string; set: string }[],
): boolean {
  const d = sun.find((x) => x.date === time.slice(0, 10));
  if (!d) {
    const h = Number(time.slice(11, 13));
    return h >= 20 || h < 6;
  }
  return time < d.rise || time > d.set;
}

/**
 * The dangerous stretch around the peak: consecutive hours that stay above a third
 * of it. Null when nothing reaches Marginal.
 */
export function worstWindow<T extends { swti: number }>(hours: T[]) {
  if (!hours.length) return null;
  let peak = 0;
  hours.forEach((h, i) => {
    if (h.swti > hours[peak].swti) peak = i;
  });
  if (hours[peak].swti < 8) return null;
  const floor = Math.max(8, hours[peak].swti * 0.34);
  let a = peak;
  let b = peak;
  while (a > 0 && hours[a - 1].swti >= floor) a--;
  while (b < hours.length - 1 && hours[b + 1].swti >= floor) b++;
  return { start: a, end: b, peak };
}

/** One line per day: its peak threat, the hour it peaks and its worst stretch. */
export function days<T extends { time: string; swti: number }>(hours: T[]) {
  const by = new Map<string, T[]>();
  for (const h of hours) {
    const k = h.time.slice(0, 10);
    by.set(k, [...(by.get(k) ?? []), h]);
  }
  return [...by.entries()].map(([date, list]) => ({
    date,
    hours: list,
    window: worstWindow(list),
    peak: Math.max(...list.map((h) => h.swti)),
  }));
}

/**
 * Storm-relative helicity and deep-layer shear from a few pressure levels
 * (ported from the VIP app's weatherCalc). Winds in m/s, results in knots
 * (shear) and m²/s² (SRH, the VIP approximation).
 */

const KT = 1.94384;

export function uv(speedMs: number, dirDeg: number): [number, number] {
  const k = speedMs * KT;
  const r = (dirDeg * Math.PI) / 180;
  return [-k * Math.sin(r), -k * Math.cos(r)];
}

/** Bunkers-style right mover from the mean wind, as VIP estimated it. */
export function stormMotion(levels: [number, number][]): [number, number] {
  const u = levels.reduce((a, l) => a + l[0], 0) / levels.length;
  const v = levels.reduce((a, l) => a + l[1], 0) / levels.length;
  const spd = Math.hypot(u, v);
  if (spd < 0.5) return [2.5, 2.5];
  const ang = Math.atan2(u, v) + Math.PI / 6;
  const dev = Math.min(7.5, spd * 0.4);
  return [u + dev * Math.sin(ang), v + dev * Math.cos(ang)];
}

export type Profile = {
  /** [speed m/s, direction °] at 10 m, 925, 850, 700 and 500 hPa. */
  w10: [number, number];
  w925: [number, number];
  w850: [number, number];
  w700: [number, number];
  w500: [number, number];
};

export function srh(p: Profile): number {
  const l10 = uv(...p.w10);
  const l925 = uv(...p.w925);
  const l850 = uv(...p.w850);
  const l700 = uv(...p.w700);
  const l500 = uv(...p.w500);
  const [su, sv] = stormMotion([l500, l850, l925]);
  const layers = [l10, l925, l850, l700];
  let h = 0;
  for (let i = 0; i < layers.length - 1; i++) {
    const [u0, v0] = [layers[i][0] - su, layers[i][1] - sv];
    const [u1, v1] = [layers[i + 1][0] - su, layers[i + 1][1] - sv];
    h += u0 * v1 - u1 * v0;
  }
  return Math.abs(h);
}

export function shear06(p: Profile): number {
  const [u0, v0] = uv(...p.w10);
  const [u1, v1] = uv(...p.w500);
  return Math.hypot(u1 - u0, v1 - v0);
}


const step = (v: number, cuts: [number, number][]) =>
  cuts.find(([at]) => v >= at)?.[1] ?? 0;

export type SwtiPart = {
  key: "cape" | "srh" | "shear" | "li" | "dew";
  label: string;
  score: number;
  max: number;
  value: number;
  unit: string;
};

/** VIP's Severe Weather Threat Index: 0–100 from five ingredients. */
export function swti(i: {
  cape: number;
  srh: number;
  shear: number;
  li: number;
  dew: number;
}) {
  const capeScore = step(i.cape, [
    [4000, 30],
    [3000, 24],
    [2000, 18],
    [1500, 14],
    [1000, 10],
    [500, 5],
  ]);
  const srhScore = step(i.srh, [
    [500, 30],
    [400, 25],
    [300, 20],
    [200, 14],
    [150, 10],
    [100, 6],
    [50, 3],
  ]);
  const shearScore = step(i.shear, [
    [60, 20],
    [50, 16],
    [40, 13],
    [30, 10],
    [20, 6],
    [10, 3],
  ]);
  const liScore =
    i.li <= -8
      ? 12
      : i.li <= -6
        ? 10
        : i.li <= -4
          ? 8
          : i.li <= -2
            ? 6
            : i.li <= 0
              ? 3
              : 0;
  const dewScore = step(i.dew, [
    [22, 8],
    [19, 6],
    [16, 4],
    [13, 2],
  ]);
  const score = Math.min(
    100,
    capeScore + srhScore + shearScore + liScore + dewScore,
  );
  const tornado =
    score >= 90 && i.srh >= 400 && i.cape >= 3000
      ? "violent"
      : score >= 70 && i.srh >= 300 && i.cape >= 2000
        ? "high"
        : score >= 50 && i.srh >= 200 && i.cape >= 1500
          ? "moderate"
          : score >= 35 && i.srh >= 100 && i.cape >= 1000
            ? "slight"
            : score >= 20 && (i.srh >= 50 || i.cape >= 500)
              ? "marginal"
              : "none";
  const hail =
    i.cape >= 4000 && i.shear >= 50
      ? "giant"
      : i.cape >= 2500 && i.shear >= 35
        ? "large"
        : i.cape >= 1000 && i.shear >= 20
          ? "small"
          : "none";
  const wind =
    i.cape >= 2000 && i.shear >= 40 && i.li <= -4
      ? "significant"
      : i.cape >= 1000 && i.shear >= 25
        ? "marginal"
        : "none";
  const parts: SwtiPart[] = [
    {
      key: "cape",
      label: "Instability",
      score: capeScore,
      max: 30,
      value: i.cape,
      unit: "J/kg",
    },
    {
      key: "srh",
      label: "Helicity",
      score: srhScore,
      max: 30,
      value: i.srh,
      unit: "m²/s²",
    },
    {
      key: "shear",
      label: "Shear",
      score: shearScore,
      max: 20,
      value: i.shear,
      unit: "kt",
    },
    {
      key: "li",
      label: "Lifted index",
      score: liScore,
      max: 12,
      value: i.li,
      unit: "°C",
    },
    {
      key: "dew",
      label: "Moisture",
      score: dewScore,
      max: 8,
      value: i.dew,
      unit: "°C",
    },
  ];
  return { score, parts, tornado, hail, wind };
}
