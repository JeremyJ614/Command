/** Astronomy, Tonight: the real sky over one place, every star, planet and the moon where they will be. */
import { GOLD, TEXT, panel as glass, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { vivid } from "../maps/areas";
import { heading } from "../maps/board";
import { stepsOf } from "../maps/palettes";
import { loadKit, placeOf, plateFilm, tile, zoneOf, type Tile } from "../painted";
import { mapLayout } from "../stage";
import { Layers, clamp, darkness, glow, lay, ridge, sky, skyAt, tag, tree, type Win } from "../sky/art";
import { moonIllumination, moonPhases, moonPosition, nextMoonEvent, nightWindow, starPosition, sunPosition, sunTimes } from "../sky/astro";
import { addDays, alpha, clockIn, localDate, mix, zonedMidnight, type HudCtx } from "../sky/kit";
import { loadMoon, paintedMoon } from "../sky/moon";
import { NAKED_EYE_PLANETS, planetPosition, planetsTonight } from "../sky/planets";
import { nextShowers } from "../sky/showers";
import type { Studio } from "./types";

type StarFile = { stars: [number, number, number, number, string?][]; figures: [string, number, number, number, [number, number][][]][] };
const HOUR = 3_600_000, RAD = Math.PI / 180;
const WAYS = { south: 180, east: 90, west: 270, north: 0 } as const;
const POINTS: [string, number][] = [["N", 0], ["NE", 45], ["E", 90], ["SE", 135], ["S", 180], ["SW", 225], ["W", 270], ["NW", 315]];
/** Roughly how bright each planet looks, for its size on the chart. */
const BRIGHT: Record<string, number> = { Venus: 1.35, Jupiter: 1.15, Mars: 0.85, Saturn: 0.85, Mercury: 0.75 };
/** The color of a star from its B-V index, blue to orange. */
const tint = (bv: number) => (bv < 0 ? "#a9c4ff" : bv < 0.3 ? "#d6e2ff" : bv < 0.65 ? "#fff8ee" : bv < 1.1 ? "#ffe3b0" : "#ffb877");
type Cover = { properties: { skyCover?: { values: { validTime: string; value: number | null }[] } } };
const lasts = (iso: string) => { const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(iso); return (Number(m?.[1] ?? 0) * 24 + Number(m?.[2] ?? 0) || 1) * HOUR; };

export const astronomy: Studio = {
  area: "place",
  mapless: true,
  seconds: { choices: [12], value: 12 },
  options: [
    { key: "at", label: "Show the sky", kind: "choice", choices: [{ value: "best", label: "Best show tonight" }, { value: "dark", label: "When it gets dark" }, { value: "ten", label: "10 PM" }, { value: "midnight", label: "Midnight" }, { value: "dawn", label: "Before dawn" }], value: "best" },
    { key: "way", label: "Looking", kind: "choice", choices: [{ value: "best", label: "Best view" }, { value: "south", label: "South" }, { value: "east", label: "East" }, { value: "west", label: "West" }, { value: "north", label: "North" }], value: "best" },
    { key: "figures", label: "Constellations", kind: "toggle", value: true },
  ],
  async gather(ask, progress) {
    progress("Finding tonight's stars", 0.3);
    const spot = await placeOf(ask.selection), { lat, lon } = spot;
    const cover = getJson<{ properties: { forecastGridData: string } }>(`https://api.weather.gov/points/${lat.toFixed(3)},${lon.toFixed(3)}`, "The National Weather Service", 1440).then((p) => getJson<Cover>(p.properties.forecastGridData, "The National Weather Service")).catch(() => null);
    const [kit, { tz, sure }, chart, grid] = await Promise.all([loadKit(), zoneOf(spot), getJson<StarFile>("/sky/stars.json", "The star chart", 1440), cover, loadMoon()]);
    const now = new Date(), night = nightWindow(lat, lon, now), eve = localDate(night.start.getTime() - (night.started ? 9 * HOUR : 0), tz);
    // The clock hours count from the evening the night began, and never from a time that's already gone.
    const clockAt = (h: number) => { const d = h >= 24 ? addDays(eve, 1) : eve; return new Date((zonedMidnight(d, tz) ?? 0) + (h % 24) * HOUR); };
    const hold = (d: Date) => (d < night.start ? night.start : d > night.end ? night.end : d);
    const times = { dark: hold(night.darkStart ?? new Date((night.start.getTime() + night.end.getTime()) / 2)), ten: hold(clockAt(22)), midnight: hold(clockAt(24)), dawn: hold(night.darkEnd ?? new Date(night.end.getTime() - HOUR)) };
    const ways = Object.keys(WAYS) as (keyof typeof WAYS)[], pickWay = ask.values.way as keyof typeof WAYS, look = (when: Date) => {
      const moonAt = moonPosition(when, lat, lon), planets = NAKED_EYE_PLANETS.map((p) => ({ ...p, ...planetPosition(p.name, when, lat, lon) }));
      const stars = chart.stars.map(([ra, de, mag, bv, name]) => ({ mag, bv, name, ...starPosition(when, lat, lon, ra / 15, de) })).filter((s) => s.altitude > -1);
      // Best view: whichever way has the moon, the planets and the brightest stars in it.
      const bright = [...planets.map((p) => ({ a: p, w: 3 * (BRIGHT[p.name] ?? 1) })), { a: moonAt, w: 4 }, ...stars.filter((s) => s.mag < 1.6).map((s) => ({ a: s, w: 1 }))];
      const seen = (az: number) => bright.reduce((n, { a, w }) => n + (a.altitude > 6 && a.altitude < 66 && Math.abs(((a.azimuth - az + 540) % 360) - 180) < 55 ? w : 0), 0);
      const way = pickWay in WAYS ? pickWay : ways.reduce((a, b) => (seen(WAYS[b]) > seen(WAYS[a]) ? b : a));
      return { at: when, moonAt, planets, stars, way, score: seen(WAYS[way]) };
    };
    const one = times[ask.values.at as keyof typeof times], { at, moonAt, planets, stars, way } = one ? look(one) : Object.values(times).map(look).reduce((a, b) => (b.score > a.score ? b : a)), ms = at.getTime();
    const [sunC, setC, , , dusk, darkC] = stepsOf("sun", ask.colors).map((s) => s.color), moonC = stepsOf("brief", ask.colors)[6].color;
    const ill = moonIllumination(at), list = planetsTonight(lat, lon, night.start, new Date(Math.max(night.start.getTime() + HOUR, night.end.getTime() - 0.75 * HOUR)), now), sun = sunTimes(new Date((zonedMidnight(eve, tz) ?? ms) + 12 * HOUR), lat, lon);
    const clouds = grid?.properties.skyCover?.values.find((v) => { const [s, d] = v.validTime.split("/"), a = Date.parse(s); return a <= ms && ms < a + lasts(d ?? ""); })?.value ?? null;
    const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz }), time = (d: Date | null) => (d ? clockIn(d.getTime(), tz) : "None");
    const rise = nextMoonEvent("rise", lat, lon, now), set = nextMoonEvent("set", lat, lon, now), full = moonPhases(now, 5).find((e) => /full/i.test(e.name)), shower = nextShowers(now, 1)[0];
    const first = rise && set && set < rise ? { k: "Moon sets", d: set } : { k: "Moon rises", d: rise };
    const tiles: Tile[] = [
      { k: "Sunset", v: time(sun.sunset), sub: `Sun back up ${time(night.end)}`, color: setC },
      { k: "Dark sky", v: night.darkStart ? (night.started && night.darkStart <= now ? "Now" : time(night.darkStart)) : "None", sub: night.darkEnd ? `Until ${time(night.darkEnd)}` : "Twilight all night", color: darkC },
      { k: first.k, v: time(first.d), sub: full ? `Full moon ${day(full.at)}` : ill.name, color: moonC },
      { k: "Next meteors", v: shower ? day(shower.at) : "None", sub: shower ? shower.name : "None listed", color: dusk },
    ];
    const layout = mapLayout(ask.ratio, 352), facing = way[0].toUpperCase() + way.slice(1);
    return {
      title: "Tonight's Sky",
      sub: `${spot.name} · Looking ${way} at ${clockIn(ms, tz)}${clouds === null ? "" : ` · ${Math.round(clouds)}% cloud cover forecast`}`,
      notes: [sure ? "" : "The place's time zone didn't load, so the times are in your phone's zone.", clouds !== null && clouds >= 70 ? `The forecast has ${Math.round(clouds)}% cloud cover then, so most of this may be hidden.` : ""].filter(Boolean),
      film(o) {
        const L = new Layers();
        return plateFilm({
          ...o, kit, layout, kick: `Astronomy · Facing ${facing}`, source: `Sky worked out for ${spot.name} · ${day(at)}, ${clockIn(ms, tz)}`, credit: "Moon: NASA LRO. Planets: JPL. Stars: Hipparcos. Clouds: National Weather Service",
          paint(c, h) {
            dome(h, L, { x: 0, y: layout.stage.y * h.u, w: 1080 * h.u, h: (layout.stage.h + 10) * h.u }, { at, lat, lon, az: WAYS[way], stars, chart, planets, moon: moonAt, figures: Boolean(ask.values.figures), font: c.font });
            board(c, layout.panel * h.u, { at, ill, list, tz, moonC, tiles, up: moonAt.altitude > 0 });
          },
        });
      },
    };
  },
};

type Place = { altitude: number; azimuth: number };
type Dome = { at: Date; lat: number; lon: number; az: number; stars: (Place & { mag: number; bv: number; name?: string })[]; chart: StarFile; planets: (Place & { name: string; color: string })[]; moon: Place; figures: boolean; font: Ctx["font"] };
/** The sky as you'd see it standing there: a stereographic view with a level horizon, about 130 degrees wide. */
function dome(h: HudCtx, L: Layers, W: Win, o: Dome) {
  const { g, w, h: H, u } = h, hy = W.y + W.h - 62 * u, scale = (w / 2) / (2 * Math.tan((66 / 2) * RAD)), sunAlt = sunPosition(o.at, o.lat, o.lon).altitude, night = darkness(sunAlt);
  const at = (p: Place): [number, number] | null => {
    const a = p.altitude * RAD, d = (((p.azimuth - o.az + 540) % 360) - 180) * RAD, z = 1 + Math.cos(a) * Math.cos(d);
    return z < 0.35 ? null : [w / 2 + ((2 * Math.cos(a) * Math.sin(d)) / z) * scale, hy - ((2 * Math.sin(a)) / z) * scale];
  };
  const eq = (ra: number, de: number) => starPosition(o.at, o.lat, o.lon, ra / 15, de);
  const inside = (q: [number, number] | null, pad = 0): q is [number, number] => !!q && q[0] > pad && q[0] < w - pad && q[1] < hy - pad && q[1] > W.y + pad;
  lay(h, L.full(h, "sky", "", (q) => {
    sky(q, { x: 0, y: 0, w, h: hy }, sunAlt);
    q.save();
    q.beginPath();
    q.rect(0, 0, w, hy);
    q.clip();
    q.globalCompositeOperation = "lighter";
    // The real Milky Way: soft light laid along the galaxy's own plane, brightest toward its center.
    const pole = 27.128 * RAD;
    for (let l = 0; l < 360; l += 2.5) for (const b of [-7, 0, 7]) {
      const k = (122.932 - l) * RAD, bb = b * RAD, de = Math.asin(Math.sin(bb) * Math.sin(pole) + Math.cos(bb) * Math.cos(pole) * Math.cos(k));
      const ra = 192.859 + Math.atan2(Math.cos(bb) * Math.sin(k), Math.sin(bb) * Math.cos(pole) - Math.cos(bb) * Math.sin(pole) * Math.cos(k)) / RAD, s = eq((ra + 360) % 360, de / RAD), p = s.altitude > -4 ? at(s) : null;
      if (!p || p[1] < -200 * u) continue;
      const core = Math.max(0, Math.cos(l * RAD)), v = (0.055 + 0.09 * core) * night * (b ? 0.7 : 1) * (0.75 + 0.25 * Math.sin(l * 1.7 + b));
      glow(q, p[0], p[1], (120 + 40 * Math.sin(l)) * u, core > 0.6 ? "#d9c3a4" : "#8fa4e8", v);
    }
    // Town glow on the horizon.
    glow(q, w / 2, hy, w * 0.7, "#3c57b8", 0.24 * night, 0.24);
    glow(q, w * 0.72, hy, w * 0.3, "#ff9f5a", 0.16 * night, 0.2);
    q.restore();
  }));
  g.save();
  g.beginPath();
  g.rect(0, 0, w, hy);
  g.clip();
  const names: { x: number; y: number; w: number }[] = [], free = (x: number, y: number, ww: number) => names.every((n) => Math.abs(n.y - y) > 27 * u || Math.abs(n.x - x) > (n.w + ww) / 2 + 10 * u);
  const word = (text: string, x: number, y: number, font: string, color: string, spread = 0) => {
    g.font = font;
    g.letterSpacing = `${spread}px`;
    const ww = g.measureText(text).width, xx = clamp(x, ww / 2 + 26 * u, w - ww / 2 - 26 * u);
    if (y > hy - 20 * u || y < W.y + 26 * u || !free(xx, y, ww)) { g.letterSpacing = "0px"; return; }
    names.push({ x: xx, y, w: ww });
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.lineJoin = "round";
    g.lineWidth = 5 * u;
    g.strokeStyle = "rgba(3,5,14,0.75)";
    g.strokeText(text, xx, y);
    g.fillStyle = color;
    g.fillText(text, xx, y);
    g.letterSpacing = "0px";
  };
  if (o.figures) for (const [, , , , lines] of o.chart.figures) for (const line of lines) {
    const pts = line.map(([ra, de]) => { const s = eq(ra, de); return s.altitude > -8 ? at(s) : null; });
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (!a || !b) continue;
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]), cut = Math.min(0.3, (9 * u) / Math.max(n, 1));
      g.beginPath();
      g.moveTo(a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut);
      g.lineTo(b[0] - (b[0] - a[0]) * cut, b[1] - (b[1] - a[1]) * cut);
      g.strokeStyle = "rgba(140,178,255,0.42)";
      g.lineWidth = 1.7 * u;
      g.stroke();
    }
  }
  const washed = (p: Place) => clamp(p.altitude / 9, 0.15, 1);
  for (const s of o.stars) {
    const p = at(s);
    if (!p || p[1] < 0 || p[0] < 0 || p[0] > w || (night < 0.8 && s.mag > 1.5 + 4 * night)) continue;
    const col = tint(s.bv), r = Math.max(1.15, 5 - s.mag * 0.86) * u, a = washed(s) * clamp(1.2 - s.mag * 0.12, 0.45, 1);
    if (s.mag < 2.6) glow(g, p[0], p[1], r * 6.5, col, 0.5 * a);
    g.globalAlpha = a;
    g.fillStyle = s.mag < 2 ? "#ffffff" : col;
    g.beginPath();
    g.arc(p[0], p[1], r * 0.74, 0, 7);
    g.fill();
    if (s.mag < 1.3) {
      g.strokeStyle = alpha(col, 0.75);
      g.lineWidth = 1.3 * u;
      g.beginPath();
      g.moveTo(p[0] - r * 4, p[1]); g.lineTo(p[0] + r * 4, p[1]);
      g.moveTo(p[0], p[1] - r * 4); g.lineTo(p[0], p[1] + r * 4);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  const m = at(o.moon), orb = 62 * u;
  if (o.moon.altitude > -2 && inside(m, -orb)) {
    glow(g, m[0], m[1], orb * 3.6, "#cdd6ff", 0.5);
    const pic = paintedMoon(o.at, orb * 2);
    if (pic) g.drawImage(pic, m[0] - orb, m[1] - orb, orb * 2, orb * 2);
    word("MOON", m[0], m[1] + orb + 30 * u, `800 ${28 * u}px ${o.font.display}`, "#ffffff");
  }
  for (const p of o.planets) {
    const q = at(p);
    if (p.altitude < 1 || !inside(q, 8 * u)) continue;
    const col = vivid(p.color, 0.62), r = 11 * (BRIGHT[p.name] ?? 1) * u, ball = g.createRadialGradient(q[0] - r * 0.3, q[1] - r * 0.35, 0, q[0], q[1], r);
    glow(g, q[0], q[1], r * 7.5, col, 0.85);
    if (p.name === "Saturn") {
      g.strokeStyle = "#f3e2bd";
      g.lineWidth = 2.6 * u;
      g.beginPath();
      g.ellipse(q[0], q[1], r * 2, r * 0.55, -0.35, 0, 7);
      g.stroke();
    }
    ball.addColorStop(0, "#ffffff");
    ball.addColorStop(0.55, mix(col, "#ffffff", 0.45));
    ball.addColorStop(1, col);
    g.fillStyle = ball;
    g.beginPath();
    g.arc(q[0], q[1], r, 0, 7);
    g.fill();
    word(p.name.toUpperCase(), q[0], q[1] - r - 16 * u, `800 ${30 * u}px ${o.font.display}`, mix(col, "#ffffff", 0.35));
  }
  for (const s of o.stars) if (s.name && s.mag < 1.9) { const p = at(s); if (inside(p, 20 * u) && !(m && o.moon.altitude > -2 && Math.hypot(p[0] - m[0], p[1] + 20 * u - m[1]) < orb * 1.5)) word(s.name, p[0], p[1] + 32 * u, `600 ${20 * u}px ${o.font.body}`, "#eef3ff"); }
  if (o.figures) for (const [name, ra, de, rank] of o.chart.figures) {
    if (rank > 2) continue;
    const s = eq(ra, de), p = s.altitude > 6 ? at(s) : null;
    if (inside(p, 30 * u)) word(name.toUpperCase(), p[0], p[1], `700 ${16 * u}px ${o.font.mono}`, "rgba(150,186,255,0.85)", 3 * u);
  }
  g.restore();
  lay(h, L.full(h, "land", "", (q) => {
    const [, mid, low] = skyAt(sunAlt);
    ridge(q, { x: 0, y: hy - 40 * u, w, h: 40 * u }, 40 * u, mix(mix(low, mid, 0.55), "#050812", 0.62), 2, hy + 2);
    for (let i = 0; i < 84; i++) {
      const x = ((i * 0.6180339) % 1) * w, k = 0.55 + 0.45 * Math.sin(i * 12.9);
      if (Math.sin(x / (130 * u) + 0.6) > -0.35) tree(q, x, hy + 1, (16 + 22 * k) * u, "#04070e", i % 4 !== 0, i);
    }
    const earth = q.createLinearGradient(0, hy, 0, H);
    earth.addColorStop(0, "#080d1b");
    earth.addColorStop(1, "#03050d");
    q.fillStyle = earth;
    q.fillRect(0, hy, w, H - hy);
  }));
  for (const [name, az] of POINTS) {
    const p = at({ altitude: 0, azimuth: az });
    if (p && p[0] > 30 * u && p[0] < w - 30 * u) tag(h, name, p[0], hy + 36 * u, { align: "center", size: name.length === 1 ? 28 : 19, face: name.length === 1 ? "display" : "mono", color: name.length === 1 ? GOLD : undefined });
  }
}

type Board = { at: Date; ill: ReturnType<typeof moonIllumination>; list: ReturnType<typeof planetsTonight>; tz: string; moonC: string; tiles: Tile[]; up: boolean };
function board(c: Ctx, y: number, o: Board) {
  const { g, u, font } = c, x = 40 * u, gap = 12 * u, top = 228 * u, mw = 390 * u, px = x + mw + gap, pw = 1000 * u - mw - gap, orb = 142 * u;
  glass(c, x, y, mw, top, o.moonC);
  heading(c, { x, y, w: mw, h: top }, "The moon", `DAY ${Math.floor(o.ill.age)} OF 29`);
  const pic = paintedMoon(o.at, orb), mx = x + 26 * u, my = y + 62 * u;
  glow(g, mx + orb / 2, my + orb / 2, orb * 0.95, o.moonC, 0.34);
  if (pic) g.drawImage(pic, mx, my, orb, orb);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = `800 ${74 * u}px ${font.display}`;
  g.fillStyle = "#fff";
  g.shadowColor = alpha(o.moonC, 0.8);
  g.shadowBlur = 22 * u;
  g.fillText(`${Math.round(o.ill.fraction * 100)}%`, mx + orb + 24 * u, y + 124 * u);
  g.shadowBlur = 0;
  g.font = `700 ${26 * u}px ${font.display}`;
  g.fillStyle = mix(o.moonC, "#ffffff", 0.3);
  g.fillText(o.ill.name, mx + orb + 24 * u, y + 162 * u, mw - orb - 66 * u);
  g.font = `500 ${18 * u}px ${font.body}`;
  g.fillStyle = alpha(TEXT, 0.8);
  g.fillText(o.up ? "Up in the picture's hour" : "Below the horizon then", mx + orb + 24 * u, y + 192 * u, mw - orb - 66 * u);

  glass(c, px, y, pw, top, GOLD);
  heading(c, { x: px, y, w: pw, h: top }, "Planets tonight", "WHEN HIGHEST");
  const row = (top - 58 * u) / o.list.length;
  o.list.forEach((p, i) => {
    const yy = y + 50 * u + (i + 0.5) * row, col = vivid(p.color, 0.62), a = p.upTonight ? 1 : 0.45;
    g.globalAlpha = a;
    glow(g, px + 34 * u, yy, 24 * u, col, 0.8);
    g.fillStyle = mix(col, "#ffffff", 0.35);
    g.beginPath();
    g.arc(px + 34 * u, yy, 7.5 * u, 0, 7);
    g.fill();
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.font = `800 ${27 * u}px ${font.display}`;
    g.fillStyle = "#fff";
    g.fillText(p.name, px + 58 * u, yy + 1.5 * u);
    g.font = `500 ${20 * u}px ${font.body}`;
    g.fillStyle = alpha(TEXT, 0.85);
    g.fillText(p.upTonight ? `${clockIn(p.peakAt.getTime(), o.tz)}, look ${p.peakCompass}` : "Not up tonight", px + 178 * u, yy + u);
    if (p.upTonight) {
      g.textAlign = "right";
      g.font = `800 ${27 * u}px ${font.display}`;
      g.fillStyle = col;
      g.fillText(`${Math.round(p.peakAltitude)}° up`, px + pw - 22 * u, yy + 1.5 * u);
    }
    g.globalAlpha = 1;
  });
  g.textBaseline = "alphabetic";
  const tw = (1000 * u - gap * 3) / 4;
  o.tiles.forEach((it, i) => tile(c, x + i * (tw + gap), y + top + gap, tw, 112 * u, 9, it));
}
