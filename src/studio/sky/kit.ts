/** Shared by the painted-sky scenes: color mixing, steady random numbers and a place's own clock. */
export { alpha } from "../broadcast";
/** What a painted scene draws with; `u` is one design unit (the frame is 1080 of them wide). */
export type HudCtx = { g: CanvasRenderingContext2D; w: number; h: number; u: number; sec: number; font: { display: string; mono: string; body: string }; ink: string };

const hex = (c: string) => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(c.trim());
  return m
    ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
    : [128, 128, 128];
};

/** A color between two hex colors (0 gives `a`, 1 gives `b`), as hex. */
export function mix(a: string, b: string, t: number) {
  const q = Math.min(1, Math.max(0, t));
  const [r0, g0, b0] = hex(a);
  const [r1, g1, b1] = hex(b);
  const h = (x: number, y: number) =>
    Math.round(x + (y - x) * q)
      .toString(16)
      .padStart(2, "0");
  return `#${h(r0, r1)}${h(g0, g1)}${h(b0, b1)}`;
}

/** The same numbers every time for a seed (a sky that never jumps between frames). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Midnight at the start of the local date "YYYY-MM-DD" in `tz`, as ms; null when the text isn't a date. */
export function zonedMidnight(date: string, tz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  if (!Number.isFinite(guess)) return null;
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
  const wall = (ms: number) => {
    const p = f.formatToParts(ms);
    const g = (t: string) => +p.find((x) => x.type === t)!.value;
    return Date.UTC(
      g("year"),
      g("month") - 1,
      g("day"),
      g("hour"),
      g("minute"),
    );
  };
  // The zone's offset, then once more (it can differ at the far end of a clock change).
  const t = guess - (wall(guess) - guess);
  return guess - (wall(t) - t);
}

export const localDate = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(ms);

/** A calendar date (YYYY-MM-DD) `n` days after another. */
export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const clockIn = (ms: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(ms);
export const longDay = (ms: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(ms);
