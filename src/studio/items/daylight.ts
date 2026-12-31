/** Daylight Tracker, the Sun's Road: a real horizon, and the sun travelling its whole day over and under it. */
import { GOLD, TEXT, ease, panel as glass, smooth, type Ctx } from "../broadcast";
import { vivid } from "../maps/areas";
import { stepsOf } from "../maps/palettes";
import { heading } from "../maps/board";
import { loadKit, placeOf, plateFilm, zoneOf } from "../painted";
import { mapLayout } from "../stage";
import { Layers, clamp, darkness, glow, lay, milkyWay, pill, ridge, sky, skyAt, stars, sun, tag, tree, type Win } from "../sky/art";
import { moonIllumination, moonPosition, seasonEvents, sunPosition } from "../sky/astro";
import { hms, sunDay, yearDays } from "../sky/daylight";
import { addDays, alpha, clockIn, localDate, longDay, mix, zonedMidnight, type HudCtx } from "../sky/kit";
import { loadMoon, paintedMoon } from "../sky/moon";
import type { Studio } from "./types";

const HOUR = 3_600_000;
const short = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const span = (min: number) => { const t = hms(min); return `${t.h}h ${t.m}m`; };
const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const stateOf = (alt: number) => (alt > 6 ? "Daylight" : alt > -0.8 ? "Golden hour" : alt > -6 ? "Civil twilight" : alt > -12 ? "Nautical twilight" : alt > -18 ? "Astronomical twilight" : "Night");

type Track = { date: string; t0: number; t1: number; pts: { p: number; alt: number }[]; top: { p: number; alt: number }; min: number };

export const daylight: Studio = {
  area: "place",
  mapless: true,
  seconds: { choices: [12, 18, 25], value: 18 },
  options: [
    { key: "hold", label: "Finish on", pageLabel: "Show the sun at", kind: "choice", choices: [{ value: "now", label: "Right now" }, { value: "sunrise", label: "Sunrise" }, { value: "noon", label: "Midday" }, { value: "sunset", label: "Sunset" }], value: "now" },
  ],
  async gather(ask, progress) {
    progress("Finding the sun", 0.3);
    const spot = await placeOf(ask.selection), [kit, { tz, sure }] = await Promise.all([loadKit(), zoneOf(spot), loadMoon()]);
    const { lat, lon } = spot, now = Date.now(), ymd = localDate(now, tz), year = Number(ymd.slice(0, 4));
    const track = (date: string): Track => {
      const t0 = zonedMidnight(date, tz) ?? 0, t1 = zonedMidnight(addDays(date, 1), tz) ?? t0 + 24 * HOUR;
      const pts = Array.from({ length: 193 }, (_, i) => ({ p: i / 192, alt: sunPosition(new Date(t0 + ((t1 - t0) * i) / 192), lat, lon).altitude }));
      return { date, t0, t1, pts, top: pts.reduce((a, b) => (b.alt > a.alt ? b : a)), min: sunDay(lat, lon, date).dayMinutes };
    };
    const day = track(ymd), S = sunDay(lat, lon, ymd), diff = S.dayMinutes - sunDay(lat, lon, addDays(ymd, -1)).dayMinutes, all = yearDays(lat, lon, year, tz);
    const north = lat >= 0, high = track(`${year}-${north ? "06-21" : "12-21"}`), low = track(`${year}-${north ? "12-21" : "06-21"}`);
    const shorter = all.filter((x) => x.dayMinutes < S.dayMinutes - 1e-6).length, longer = all.length - shorter;
    const rank = shorter < 60 ? `${shorter ? `${nth(shorter + 1)} ` : "The "}shortest day of ${year}` : longer <= 60 ? `${longer > 1 ? `${nth(longer)} ` : "The "}longest day of ${year}` : `Longer than ${Math.round((shorter / all.length) * 100)}% of ${year}`;
    const event = [...seasonEvents(year), ...seasonEvents(year + 1)].find((x) => x.at.getTime() > now);
    const next = event && (() => {
      const date = localDate(event.at.getTime(), tz), gain = sunDay(lat, lon, date).dayMinutes - S.dayMinutes;
      return `${short(date)} ${event.name.split(" ")[1]} in ${Math.ceil((event.at.getTime() - now) / 864e5)} days: ${gain >= 0 ? "+" : "−"}${span(Math.abs(gain))}`;
    })();
    const [rise, set, noon, dawn, dusk, dark] = stepsOf("sun", ask.colors).map((s) => s.color), c = { rise, set, noon, dawn, dusk, dark };
    const part = (t: Date | null) => (t ? clamp((t.getTime() - day.t0) / (day.t1 - day.t0)) : null);
    const end = { now: part(new Date(now)), sunrise: part(S.rise), noon: part(S.noon), sunset: part(S.set) }[String(ask.values.hold)] ?? part(new Date(now))!;
    const live = ask.values.hold === "now", change = hms(diff), dSec = Math.round(diff * 60);
    const since = dSec === 0 ? "the same as yesterday" : `${diff > 0 ? "+" : "−"}${change.m ? `${change.m} min ` : ""}${change.s} sec since yesterday`;
    const layout = mapLayout(ask.ratio, 320), carpet = yearPicture(lat, lon, year, tz), doy = (all.findIndex((x) => x.ymd === ymd) + 0.5) / all.length;
    return {
      title: `${span(S.dayMinutes)} of Daylight`,
      sub: `${spot.name} · ${longDay(now, tz)} · ${since}`,
      notes: sure ? [] : ["The place's time zone didn't load, so the times are in your phone's zone."],
      film(o) {
        const L = new Layers();
        return plateFilm({
          ...o, kit, layout, kick: "Daylight tracker", source: `Sun and moon worked out for ${spot.name} · ${short(ymd)}, ${year}`, credit: "Solar math: NOAA and Meeus. Moon: NASA LRO.",
          paint(ctx, h, t) {
            // One full day's trip that leaves from the closing moment and comes back to it.
            const k = smooth((t - 1.2) / (o.seconds - 4)), p = (end + k) % 1, still = k <= 0 || k >= 1;
            road(h, L, { x: 40 * h.u, y: layout.stage.y * h.u, w: 1000 * h.u, h: (layout.stage.h + 8) * h.u }, { day, high, low, S, c, p, tz, lat, lon, draw: ease((t - 0.5) / 1.6), label: live && still ? "NOW " : "" });
            board(ctx, layout.panel * h.u, t, { S, c, tz, rank, next: next ?? `${span(low.min)} to ${span(high.min)}`, carpet, x: doy, y: p, year });
          },
        });
      },
    };
  },
};

type Sky = Record<"rise" | "set" | "noon" | "dawn" | "dusk" | "dark", string>;
function road(h: HudCtx, L: Layers, W: Win, o: { day: Track; high: Track; low: Track; S: ReturnType<typeof sunDay>; c: Sky; p: number; tz: string; lat: number; lon: number; draw: number; label: string }) {
  const { g, w, h: H, u, sec } = h, { day, S, c, p: pNow, tz } = o, now = day.t0 + pNow * (day.t1 - day.t0), at = new Date(now), alt = sunPosition(at, o.lat, o.lon).altitude;
  const hy = W.y + W.h * 0.665, up = (hy - W.y - 40 * u) / Math.max(o.high.top.alt, 30), deep = W.h * 0.245;
  const X = (p: number) => W.x + p * W.w, yOf = (a: number) => (a >= 0 ? hy - a * up : hy + (1 - Math.exp(a / 13)) * deep);
  const night = darkness(alt), sx = X(pNow), sy = yOf(alt), near = clamp(1 - Math.abs(alt) / 16);

  sky(g, { x: 0, y: 0, w, h: hy }, alt);
  milkyWay(h, L, { x: 0, y: 0, w, h: hy }, night);
  stars(h, { x: 0, y: 0, w, h: hy }, night * 0.95, { n: 420, fade: 0.3 });
  g.save();
  g.beginPath();
  g.rect(0, 0, w, hy);
  g.clip();
  g.globalCompositeOperation = "lighter";
  glow(g, sx, hy, W.w * 0.62, mix(c.set, c.rise, 0.4), 0.62 * near, 0.34);
  glow(g, sx, hy, W.w * 0.3, "#ff8a5a", 0.4 * near * near, 0.5);
  glow(g, X(0.5), hy, W.w * 0.7, "#3c57b8", 0.2 * night, 0.26);
  g.restore();

  // Hills and pines, then the ground, with the three twilights as layers in it.
  lay(h, L.full(h, "land", `${Math.round(alt * 2)}`, (q) => {
    const [, mid, low] = skyAt(alt);
    ridge(q, { x: 0, y: hy - 62 * u, w, h: 62 * u }, 58 * u, mix(mix(low, mid, 0.55), "#050812", 0.52), 2, hy + 2);
    ridge(q, { x: 0, y: hy - 30 * u, w, h: 30 * u }, 30 * u, mix(mix(low, mid, 0.7), "#050812", 0.8), 6, hy + 2);
    for (let i = 0; i < 74; i++) {
      const t = ((i * 0.6180339) % 1) * w, k = 0.55 + 0.45 * Math.sin(i * 12.9);
      if (Math.sin(t / (150 * u) + 1.4) > -0.15) tree(q, t, hy + 1, (15 + 19 * k) * u, "#05080f", i % 4 !== 0, i);
    }
    const earth = q.createLinearGradient(0, hy, 0, H);
    earth.addColorStop(0, "#0a0f20");
    earth.addColorStop(0.35, "#070b18");
    earth.addColorStop(1, "#03050d");
    q.fillStyle = earth;
    q.fillRect(0, hy, w, H - hy);
    for (const [a, b, col] of [[0, -6, mix(c.set, c.dusk, 0.5)], [-6, -12, c.dusk], [-12, -18, c.dark]] as const) {
      const y0 = yOf(a), y1 = yOf(b), gr = q.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, alpha(col, 0.34));
      gr.addColorStop(1, alpha(col, 0.1));
      q.fillStyle = gr;
      q.fillRect(0, y0, w, y1 - y0);
      q.fillStyle = alpha(col, 0.55);
      q.fillRect(0, y1 - 0.6 * u, w, 1.3 * u);
    }
  }));
  if (alt < 0) {
    g.save();
    g.globalCompositeOperation = "lighter";
    glow(g, sx, sy, W.w * 0.36, c.set, 0.3, 0.62);
    g.restore();
  }
  const hz = g.createLinearGradient(0, 0, w, 0);
  hz.addColorStop(0, alpha(c.rise, 0.18));
  hz.addColorStop(clamp(sx / w, 0.02, 0.98), alpha("#fff4d8", 0.4 + 0.6 * near));
  hz.addColorStop(1, alpha(c.set, 0.18));
  g.fillStyle = hz;
  g.fillRect(0, hy - u, w, 2.4 * u);

  const path = (pts: Track["pts"], pick: (x: { p: number; alt: number }) => boolean) => {
    g.beginPath();
    let pen = false;
    for (const q of pts) {
      if (!pick(q)) { pen = false; continue; }
      if (pen) g.lineTo(X(q.p), yOf(q.alt));
      else g.moveTo(X(q.p), yOf(q.alt));
      pen = true;
    }
  };
  // The year's highest and lowest roads behind today's; their names keep clear of it.
  const named = [yOf(day.top.alt) - 15 * u];
  for (const [r, col] of [[o.high, c.set], [o.low, c.dawn]] as const) {
    if (Math.abs(r.top.alt - day.top.alt) < 5) continue;
    g.save();
    g.setLineDash([3 * u, 9 * u]);
    g.lineCap = "round";
    g.lineWidth = 2.6 * u;
    g.strokeStyle = alpha(mix(col, "#ffffff", 0.35), 0.62);
    path(r.pts, (q) => q.alt >= 0 && q.p <= o.draw);
    g.stroke();
    g.restore();
    const ty = yOf(r.top.alt) + (r === o.high ? -13 : 27) * u;
    if (named.some((v) => Math.abs(v - ty) <= 25 * u)) continue;
    named.push(ty);
    tag(h, `${short(r.date).toUpperCase()}  ${span(r.min)}`, X(r.top.p), ty, { align: "center", size: 17, color: mix(col, "#ffffff", 0.5), a: o.draw });
  }

  // Today's daylight as a soft vault under today's road, then the road: travelled in light, the rest in beads.
  const lit = day.pts.filter((q) => q.alt >= 0 && q.p <= o.draw);
  if (lit.length > 1) {
    g.save();
    g.beginPath();
    g.moveTo(X(lit[0].p), hy);
    for (const q of lit) g.lineTo(X(q.p), yOf(q.alt));
    g.lineTo(X(lit[lit.length - 1].p), hy);
    g.closePath();
    const v = g.createLinearGradient(0, yOf(day.top.alt), 0, hy);
    v.addColorStop(0, alpha(c.rise, 0.42));
    v.addColorStop(1, alpha(c.rise, 0.05));
    g.globalCompositeOperation = "lighter";
    g.fillStyle = v;
    g.fill();
    g.restore();
  }
  g.save();
  g.lineCap = g.lineJoin = "round";
  const done = Math.min(pNow + 0.004, o.draw);
  for (const [wide, a] of [[20, 0.12], [11, 0.24], [5, 1]]) {
    g.lineWidth = wide * u;
    g.strokeStyle = alpha(c.rise, a);
    path(day.pts, (q) => q.alt >= 0 && q.p <= done);
    g.stroke();
    g.strokeStyle = alpha(mix(c.dusk, "#ffffff", 0.25), a * 0.75);
    path(day.pts, (q) => q.alt <= 0.6 && q.p <= done);
    g.stroke();
  }
  g.setLineDash([0.1, 11 * u]);
  g.lineWidth = 5 * u;
  g.strokeStyle = alpha(c.noon, 0.95);
  path(day.pts, (q) => q.alt >= 0 && q.p >= pNow && q.p <= o.draw);
  g.stroke();
  g.lineWidth = 3.6 * u;
  g.strokeStyle = alpha(mix(c.dusk, "#ffffff", 0.35), 0.6);
  path(day.pts, (q) => q.alt <= 0.6 && q.p >= pNow && q.p <= o.draw);
  g.stroke();
  g.restore();

  const floor = W.y + W.h - 9 * u;
  for (let k = 0; k <= 8; k++) {
    g.fillStyle = "rgba(255,255,255,0.3)";
    g.fillRect(X(k / 8) - 0.7 * u, floor - 30 * u, 1.4 * u, 9 * u);
    tag(h, ["12 AM", "3", "6 AM", "9", "NOON", "3", "6 PM", "9", "12 AM"][k], X(k / 8), floor, { align: k === 0 ? "left" : k === 8 ? "right" : "center", size: 16, a: 0.75 });
  }
  for (const [a, b, name, col] of [[0, -6, "CIVIL TWILIGHT", mix(c.set, "#ffffff", 0.45)], [-6, -12, "NAUTICAL", mix(c.dusk, "#ffffff", 0.35)], [-12, -18, "ASTRONOMICAL", mix(c.dark, "#ffffff", 0.45)]] as const)
    tag(h, name, X(1), (yOf(a) + yOf(b)) / 2 + 5.5 * u, { align: "right", size: 14.5, color: col, a: 0.92 });

  const place = (t: Date) => X((t.getTime() - day.t0) / (day.t1 - day.t0)), roomy = !!S.rise && !!S.set && place(S.set) - place(S.rise) > 330 * u;
  const mark = (t: Date | null, name: string, col: string, side: 1 | -1) => {
    if (!t) return;
    const x = place(t), hot = clamp(1 - Math.abs(sx - x) / (60 * u)), gr = g.createLinearGradient(0, hy - 104 * u, 0, hy);
    gr.addColorStop(0, alpha(col, 0));
    gr.addColorStop(1, alpha(col, 0.95));
    g.save();
    g.globalAlpha = clamp(o.draw * 3 - 1.4);
    g.fillStyle = gr;
    g.fillRect(x - 1.4 * u, hy - 104 * u, 2.8 * u, 104 * u);
    g.beginPath();
    g.arc(x, hy, (8 + 5 * hot) * u, 0, 7);
    g.fillStyle = col;
    g.shadowColor = col;
    g.shadowBlur = (20 + 40 * hot) * u;
    g.fill();
    g.restore();
    const dir = roomy ? -side : side, align = dir < 0 ? "right" : "left", a = clamp(o.draw * 3 - 1.6);
    tag(h, name, x + dir * 15 * u, hy + 24 * u, { size: 15, align, color: mix(col, "#ffffff", 0.3), a });
    tag(h, clockIn(t.getTime(), tz), x + dir * 14 * u, hy + 62 * u, { face: "display", size: 42, align, a });
  };
  mark(S.rise, "SUNRISE", c.rise, -1);
  mark(S.set, "SUNSET", c.set, 1);
  if (S.noon && day.top.alt > 0) {
    const x = X(day.top.p), y = yOf(day.top.alt);
    g.save();
    g.setLineDash([2 * u, 7 * u]);
    g.strokeStyle = alpha(c.noon, 0.55);
    g.lineWidth = 2 * u;
    g.beginPath();
    g.moveTo(x, y + 12 * u);
    g.lineTo(x, hy);
    g.stroke();
    g.restore();
    const away = alt < 0 ? 1 : clamp((Math.abs(x - sx) / u - 110) / 60);
    if (away > 0) tag(h, `${clockIn(S.noon.getTime(), tz)}  ${Math.round(day.top.alt)}° UP`, x, y - 15 * u, { size: 18, align: "center", color: c.noon, a: away * o.draw });
  }

  const ml = moonPosition(at, o.lat, o.lon).altitude;
  if (ml > 0) {
    const seen = clamp(ml / 3), my = Math.max(W.y + 34 * u, yOf(ml)), r = 31 * u, left = pNow > 0.8;
    glow(g, sx, my, r * 4.6, "#cdd6ff", 0.34 * (0.4 + 0.6 * night) * seen);
    const pic = paintedMoon(at, 320);
    if (pic) {
      g.globalAlpha = (0.45 + 0.55 * night) * seen;
      g.drawImage(pic, sx - r, my - r, r * 2, r * 2);
      g.globalAlpha = 1;
    }
    tag(h, `MOON ${Math.round(moonIllumination(at).fraction * 100)}%`, sx + (left ? -1 : 1) * (r + 13 * u), my + 6 * u, { size: 16, color: "#dfe5ff", align: left ? "right" : "left", a: seen });
  }
  g.save();
  g.setLineDash([5 * u, 6 * u]);
  g.lineWidth = 1.6 * u;
  g.strokeStyle = "rgba(255,255,255,0.42)";
  g.beginPath();
  g.moveTo(sx, Math.min(hy, sy));
  g.lineTo(sx, floor - 44 * u);
  g.stroke();
  g.restore();
  if (alt > -0.8) sun(h, sx, sy, 27 * u, { color: c.rise });
  else {
    glow(g, sx, sy, 88 * u, c.set, 0.5 * (0.75 + 0.25 * Math.sin(sec * 1.6)));
    sun(h, sx, sy, 17 * u, { color: c.set, a: 0.86, rays: false });
  }
  const text = `${o.label}${clockIn(now, tz)} · ${stateOf(alt).toUpperCase()}`;
  pill(h, text, sx, floor - 62 * u, "#fff4d8", { size: 22, keep: W, align: "center" });
}

/** The four moments people ask about, then every sky of the year with a light at this minute. */
function board(c: Ctx, y: number, t: number, o: { S: ReturnType<typeof sunDay>; c: Sky; tz: string; rank: string; next: string; carpet: HTMLCanvasElement; x: number; y: number; year: number }) {
  const { g, u, font } = c, x0 = 40 * u, w = 1000 * u, gap = 12 * u, cw = (w - gap * 3) / 4;
  ([["First light", o.S.civilDawn, o.c.dawn], ["Golden hour", o.S.goldenStart, o.c.set], ["Last light", o.S.civilDusk, o.c.dusk], ["Stars out", o.S.astroDusk, o.c.dark]] as const).forEach(([name, at, col], i) => {
    const k = ease((t - 0.7 - i * 0.1) / 0.6), x = x0 + i * (cw + gap), tone = vivid(col, 0.62);
    g.save();
    g.globalAlpha = k;
    g.translate(0, (1 - k) * 30 * u);
    glass(c, x, y, cw, 88 * u, tone);
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `700 ${15 * u}px ${font.mono}`;
    g.fillStyle = tone;
    g.fillText(name.toUpperCase(), x + 18 * u, y + 32 * u);
    g.font = `800 ${38 * u}px ${font.display}`;
    g.fillStyle = "#fff";
    g.fillText(at ? clockIn(at.getTime(), o.tz) : "None", x + 18 * u, y + 71 * u);
    g.restore();
  });
  const top = y + 100 * u, h = 220 * u, k = ease((t - 1.1) / 0.8);
  g.save();
  g.globalAlpha = k;
  g.translate(0, (1 - k) * 30 * u);
  glass(c, x0, top, w, h, o.c.rise);
  heading(c, { x: x0, y: top, w, h }, `Every sky of ${o.year}`, o.next.toUpperCase());
  const px = x0 + 24 * u, py = top + 50 * u, pw = w - 48 * u, ph = 120 * u, seen = smooth((t - 1.4) / 2.2);
  g.save();
  g.beginPath();
  g.roundRect(px, py, pw, ph, 10 * u);
  g.clip();
  g.fillStyle = "rgba(255,255,255,0.05)";
  g.fillRect(px, py, pw, ph);
  g.imageSmoothingQuality = "high";
  if (seen > 0) g.drawImage(o.carpet, 0, 0, o.carpet.width * seen, o.carpet.height, px, py, pw * seen, ph);
  g.restore();
  const lx = px + pw * o.x;
  if (seen >= o.x) {
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.fillRect(lx - u, py - 5 * u, 2 * u, ph + 10 * u);
    g.fillStyle = "#fff";
    g.shadowColor = o.c.rise;
    g.shadowBlur = 18 * u;
    g.beginPath();
    g.arc(lx, py + ph * o.y, 8 * u, 0, 7);
    g.fill();
    g.shadowBlur = 0;
  }
  g.font = `700 ${14 * u}px ${font.mono}`;
  g.fillStyle = alpha(TEXT, 0.7);
  g.textAlign = "center";
  [..."JFMAMJJASOND"].forEach((m, i) => g.fillText(m, px + (pw * (i + 0.5)) / 12, py + ph + 21 * u));
  g.textAlign = "left";
  g.font = `700 ${17 * u}px ${font.display}`;
  g.fillStyle = GOLD;
  g.fillText(o.rank.toUpperCase(), px, top + h - 9 * u);
  g.restore();
}

const pictures = new Map<string, HTMLCanvasElement>();
/** The year as a picture: a column for every other day, a row for every ten minutes, each the sky's color then. */
function yearPicture(lat: number, lon: number, year: number, tz: string) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${year},${tz}`, had = pictures.get(key);
  if (had) return had;
  const cols = 183, rows = 144, cv = document.createElement("canvas");
  cv.width = cols;
  cv.height = rows;
  const g = cv.getContext("2d")!, img = g.createImageData(cols, rows);
  const lut = Array.from({ length: 220 }, (_, i) => {
    const alt = -20 + i * 0.5, [, mid, low] = skyAt(alt), m = mix(mid, low, alt > -9 && alt < 9 ? 0.85 : 0.25);
    return [1, 3, 5].map((k) => parseInt(m.slice(k, k + 2), 16));
  });
  for (let x = 0; x < cols; x++) {
    const t0 = zonedMidnight(addDays(`${year}-01-01`, x * 2), tz) ?? 0;
    for (let y = 0; y < rows; y++) {
      const a = sunPosition(new Date(t0 + (y + 0.5) * 600_000), lat, lon).altitude;
      img.data.set([...lut[Math.round(clamp((a + 20) * 2, 0, 219))], 255], (y * cols + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  pictures.set(key, cv);
  return cv;
}
