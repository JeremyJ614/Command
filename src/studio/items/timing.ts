/** Storm Timing, the Storm Line: the next two days as one long sky, every storm chance a cloud as tall as its threat. */
import { TEXT, ease, panel as glass, smooth, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { heading } from "../maps/board";
import { stepsOf } from "../maps/palettes";
import { loadKit, placeOf, plateFilm, tile, type Tile } from "../painted";
import { mapLayout } from "../stage";
import { HEAD, HEAD_X, Layers, clamp, cloudTone, cumulus, darkness, glow, lay, moonOrb, pill, poles, rain, skyAt, sun, tag, thunderhead, town, type Win } from "../sky/art";
import { sunPosition } from "../sky/astro";
import { bolt } from "../sky/bolt";
import { alpha, mix, rng, zonedMidnight, type HudCtx } from "../sky/kit";
import { loadMoon } from "../sky/moon";
import { HAZ, HAZARDS, RISK, hazardProbs, leader, riskIndex, shear06, srh, swti, threat, worstWindow, type Haz } from "../sky/timing";
import type { Studio } from "./types";

const HOUR = 3_600_000, LEVELS = ["10m", "925hPa", "850hPa", "700hPa", "500hPa"];
type Feed = { timezone: string; hourly: { time: string[] } & Record<string, (number | null)[]> };
type Hr = { time: string; ms: number; alt: number; pop: number; threat: number; prob: Record<Haz, number> };
const hourOf = (t: string) => Number(t.slice(11, 13));
const hr = (t: string) => `${hourOf(t) % 12 || 12} ${hourOf(t) < 12 ? "AM" : "PM"}`;
const wday = (t: string, style: "short" | "long" = "short") => new Date(`${t.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { weekday: style, timeZone: "UTC" });

export const timing: Studio = {
  area: "place",
  mapless: true,
  seconds: { choices: [12, 18, 25], value: 18 },
  options: [],
  async gather(ask, progress) {
    progress("Reading the storm models", 0.3);
    const spot = await placeOf(ask.selection), { lat, lon } = spot;
    const vars = ["cape", "lifted_index", "dew_point_2m", "precipitation_probability", ...LEVELS.flatMap((l) => [`wind_speed_${l}`, `wind_direction_${l}`])];
    const [kit, feed] = await Promise.all([loadKit(), getJson<Feed>(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&hourly=${vars.join(",")}&wind_speed_unit=ms&forecast_days=4&forecast_hours=72&timezone=auto`, "The storm model feed", 20), loadMoon()]);
    const f = feed.hourly, missing = f.time.filter((_, j) => f.cape[j] === null).length;
    if (f.time.length < 48 || missing > 12) throw new Error("The storm models are incomplete for this place right now. Try again in a few minutes.");
    const midnight = new Map<string, number>();
    const all: Hr[] = f.time.map((time, j) => {
      const v = (k: string) => Number(f[k]?.[j] ?? 0) || 0, w = (l: string): [number, number] => [v(`wind_speed_${l}`), v(`wind_direction_${l}`)], p = { w10: w("10m"), w925: w("925hPa"), w850: w("850hPa"), w700: w("700hPa"), w500: w("500hPa") };
      const cape = v("cape"), li = v("lifted_index"), s = srh(p), sh = shear06(p), day = time.slice(0, 10);
      if (!midnight.has(day)) midnight.set(day, zonedMidnight(day, feed.timezone) ?? 0);
      const ms = midnight.get(day)! + hourOf(time) * HOUR;
      return { time, ms, alt: sunPosition(new Date(ms + HOUR / 2), lat, lon).altitude, pop: v("precipitation_probability"), threat: threat(swti({ cape, srh: s, shear: sh, li, dew: v("dew_point_2m") }).score, cape), prob: hazardProbs(cape, s, sh, li) };
    });
    const win = worstWindow(all.map((x) => ({ swti: x.threat }))), n = Math.min(all.length, win && win.end > 46 ? 72 : 48), hours = all.slice(0, n), top = Math.max(...all.map((x) => x.threat)), ri = riskIndex(top);
    const risk = stepsOf("timing", ask.colors).map((s) => s.color), hz = stepsOf("timinghaz", ask.colors).map((s) => s.color), haz: Record<Haz, string> = { tornado: hz[0], wind: hz[1], hail: hz[2] }, c = risk[ri];
    // A tower at every peak of the threat, a few hours apart, the tallest first.
    const sites: number[] = [];
    for (const { i } of hours.map((x, i) => ({ i, v: x.threat })).filter((x) => x.v >= 5).sort((a, b) => b.v - a.v)) if (sites.length < 11 && sites.every((q) => Math.abs(q - i) >= n / 15)) sites.push(i);
    const domes: Dome[] = [];
    for (let i = 0; i < n; i++) {
      if (hours[i].alt < -0.8 || (i && hours[i - 1].alt >= -0.8)) continue;
      let j = i;
      while (j < n - 1 && hours[j + 1].alt >= -0.8) j++;
      const edge = (q: number) => q + (-0.8 - hours[q].alt) / (hours[q + 1].alt - hours[q].alt);
      let mid = i;
      for (let q = i; q <= j; q++) if (hours[q].alt > hours[mid].alt) mid = q;
      const to = j < n - 1 ? edge(j) : 2 * mid - (i ? edge(i - 1) : i), from = i ? edge(i - 1) : Math.min(0, 2 * mid - to);
      domes.push({ from, to, mid, alt: Math.max(12, hours[mid].alt) });
    }
    const fair = hours.map((x, i) => ({ i, x })).filter(({ i, x }) => x.threat < 5 && i % 5 === 2 && sites.every((q) => Math.abs(q - i) > 3)).map(({ i }) => i);
    const today = all[0].time.slice(0, 10), tomorrow = all.find((x) => x.time.slice(0, 10) > today)?.time.slice(0, 10);
    const day = (t: string) => (t.slice(0, 10) === today ? "Today" : t.slice(0, 10) === tomorrow ? "Tomorrow" : wday(t, "long"));
    const soon = win ? hours[0].ms + win.start * HOUR - Date.now() <= HOUR : false, over = win ? all[win.end + 1] : undefined;
    const tiles: Tile[] = win ? [
      { k: "Be ready by", v: soon ? "Now" : hr(all[Math.max(0, win.start - 1)].time), sub: soon ? "The window is open" : day(all[Math.max(0, win.start - 1)].time), color: "#ffffff" },
      { k: "Storms begin", v: hr(all[win.start].time), sub: day(all[win.start].time), color: risk[3] },
      { k: "Peak", v: hr(all[win.peak].time), sub: `${day(all[win.peak].time)}, index ${Math.round(top)}`, color: c },
      { k: "Over by", v: over ? hr(over.time) : "Later", sub: over ? day(over.time) : "Past this forecast", color: risk[5] },
    ] : [...new Set(all.map((x) => x.time.slice(0, 10)))].slice(0, 4).map((d) => { const p = Math.max(...all.filter((x) => x.time.startsWith(d)).map((x) => x.threat)); return { k: d === today ? "Today" : wday(d, "long"), v: "Quiet", sub: `Top index ${Math.round(p)} of 100`, color: risk[riskIndex(p)] }; });
    const layout = mapLayout(ask.ratio, 362), scene = { hours, all, n, win, sites, domes, fair, haz, c };
    const span = win ? `${day(all[win.start].time)} ${hr(all[win.start].time)} to ${day(all[win.end].time) === day(all[win.start].time) ? "" : `${day(all[win.end].time)} `}${hr(all[win.end].time)}` : `Nothing organized for ${all.length} hours`;
    return {
      title: win ? `${RISK[ri].label} Storm Threat` : "All Clear for Storms",
      sub: `${spot.name} · ${span}`,
      notes: ["This index is worked out from the weather models. It is not a Storm Prediction Center outlook, so check theirs too.", missing ? `${missing} of the ${f.time.length} hours are missing storm fuel and count as quiet.` : ""].filter(Boolean),
      film(o) {
        const L = new Layers();
        return plateFilm({
          ...o, kit, layout, kick: `Storm timing · Next ${n} hours`, source: `Storm timing index from the weather models · ${day(all[0].time)}, ${hr(all[0].time)}`, credit: "Model data: Open-Meteo",
          paint(ctx, h, t) {
            const u = h.u, sweep = smooth((t - 1.2) / (o.seconds - 5)) * (n + 3), box = { x: 40 * u, y: layout.stage.y * u, w: 1000 * u, h: (layout.stage.h + 6) * u };
            line(h, L, box, scene, sweep);
            const y = layout.panel * u, gap = 12 * u, tw = (1000 * u - gap * 3) / 4;
            tiles.forEach((it, i) => tile(ctx, 40 * u + i * (tw + gap), y, tw, 112 * u, t - 0.8 - i * 0.12, it));
            strips(ctx, 40 * u, y + 124 * u, 1000 * u, 238 * u, t, sweep, scene, day);
          },
        });
      },
    };
  },
};

type Dome = { from: number; to: number; mid: number; alt: number };
type Line = { hours: Hr[]; all: Hr[]; n: number; win: { start: number; end: number; peak: number } | null; sites: number[]; domes: Dome[]; fair: number[]; haz: Record<Haz, string>; c: string };
const PAD = 24;

function line(h: HudCtx, L: Layers, S: Win, m: Line, now: number) {
  const { g, w, h: H, u, sec } = h, { hours, all, n, win, c } = m, left = S.x + PAD * u, step = (S.w - PAD * 2 * u) / n, X = (i: number) => left + (i + 0.5) * step;
  const hy = S.y + S.h - 74 * u, tall = hy - S.y, base = hy - Math.max(54 * u, tall * 0.13), hourAt = (x: number) => hours[Math.round(clamp((x - left) / step - 0.5, 0, n - 1))];
  const gloom = (i: number) => clamp(hours[i].threat / 75) * 0.75 + (hours[i].pop / 100) * 0.4;

  lay(h, L.full(h, "sky", "", (q) => {
    const g0 = q.createLinearGradient(0, 0, 0, hy);
    skyAt(-19).forEach((k, i) => g0.addColorStop(i / 2, k));
    q.fillStyle = g0;
    q.fillRect(0, 0, w, hy + 1);
    // Each day is a dome of light standing on the horizon, sunrise to sunset.
    for (const d of m.domes) {
      const [a, b, e] = skyAt(d.alt, Math.min(0.75, gloom(d.mid)));
      q.save();
      q.beginPath();
      q.rect(0, 0, w, hy + 1);
      q.clip();
      q.translate(X((d.from + d.to) / 2), hy);
      q.scale(((d.to - d.from) / 2 + 2.6) * step, tall * 1.04);
      const gr = q.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, e);
      gr.addColorStop(0.42, mix(e, b, 0.6));
      gr.addColorStop(0.66, b);
      gr.addColorStop(0.8, alpha(mix(b, a, 0.6), 0.82));
      gr.addColorStop(0.91, alpha(mix(a, "#4a3f9a", 0.4), 0.36));
      gr.addColorStop(1, alpha("#2a2a78", 0));
      q.fillStyle = gr;
      q.fillRect(-1, -1, 2, 1.01);
      q.restore();
    }
    for (let i = 0; i < n - 1; i++) {
      const [a, b] = [hours[i].alt, hours[i + 1].alt];
      if (a > -0.8 === b > -0.8) continue;
      const x = X(i + (-0.8 - a) / (b - a)), k = 1 - 0.75 * gloom(i);
      q.save();
      q.beginPath();
      q.rect(0, 0, w, hy);
      q.clip();
      glow(q, x, hy, step * 9, "#7a4a9c", 0.5 * k, 0.9);
      glow(q, x, hy, step * 6.4, "#ff7a4d", 0.8 * k, 0.62);
      glow(q, x, hy, step * 3.6, "#ffd08a", 0.85 * k, 0.5);
      q.restore();
    }
    const r = rng(7);
    q.fillStyle = "#e9eeff";
    for (let k = 0; k < 760; k++) {
      const x = r() * w, y = r() * hy, lit = m.domes.some((d) => ((x - X((d.from + d.to) / 2)) / (((d.to - d.from) / 2 + 2) * step)) ** 2 + ((hy - y) / (tall * 0.98)) ** 2 < 1), z0 = 0.25 + 0.7 * r() ** 2, z = (0.9 + 2 * r() ** 5) * u;
      q.globalAlpha = lit ? 0 : z0 * clamp((hy - y) / (tall * 0.35));
      q.fillRect(x, y, z, z);
    }
    q.globalAlpha = 1;
    const e = q.createLinearGradient(0, hy, 0, H);
    e.addColorStop(0, "#0b101d");
    e.addColorStop(0.3, "#070a14");
    e.addColorStop(1, "#04060d");
    q.fillStyle = e;
    q.fillRect(0, hy, w, H - hy);
  }));

  for (let i = 1; i < n - 1; i++) {
    const [a, b, e] = [hours[i - 1].alt, hours[i].alt, hours[i + 1].alt], y = hy - tall * (0.3 + 0.42 * clamp(Math.abs(b) / 75)), on = clamp((now - i + 1) / 2);
    if (b > 4 && b >= a && b > e && gloom(i) < 0.62) sun(h, X(i), y + (1 - on) * 40 * u, 25 * u, { color: "#ffc65a", a: (1 - gloom(i) * 0.7) * on });
    if (b < -12 && b <= a && b < e) moonOrb(h, X(i), y - tall * 0.1 + (1 - on) * 40 * u, 24 * u, hours[i].ms, "#cdd6ff", (1 - gloom(i) * 0.75) * on);
  }
  const lit = win && win.start < n ? smooth((now - win.start) / Math.max(3, win.end - win.start)) : 0;
  if (win && lit > 0) {
    const x0 = X(win.start) - step / 2, x1 = X(Math.min(win.end, n - 1)) + step / 2, b = { x: x0 - step * 1.5, y: S.y, w: x1 - x0 + step * 3, h: tall };
    g.save();
    g.globalAlpha = lit;
    lay(h, L.part(h, "worst", "", b, (q) => {
      const up = q.createLinearGradient(0, 0, 0, b.h);
      up.addColorStop(0.1, alpha(c, 0));
      up.addColorStop(0.62, alpha(c, 0.12));
      up.addColorStop(1, alpha(c, 0.55));
      q.fillStyle = up;
      q.fillRect(0, 0, b.w, b.h);
      q.globalCompositeOperation = "destination-in";
      const side = q.createLinearGradient(0, 0, b.w, 0), e = (step * 2.4) / b.w;
      side.addColorStop(0, "rgba(0,0,0,0)");
      side.addColorStop(Math.min(0.5, e), "#000");
      side.addColorStop(Math.max(0.5, 1 - e), "#000");
      side.addColorStop(1, "rgba(0,0,0,0)");
      q.fillStyle = side;
      q.fillRect(0, 0, b.w, b.h);
    }), b);
    g.restore();
  }
  m.fair.forEach((i, k) => {
    const cw = (150 + 50 * ((k * 7) % 3)) * u, b = { x: 0, y: 0, w: cw, h: cw * 0.42 }, on = smooth((now - i + 2) / 4);
    if (on <= 0) return;
    const pic = L.part(h, `fair${k}`, "", b, (q) => cumulus(q, b.w, b.h, 11 + k * 5, cloudTone(hours[i].alt)));
    g.globalAlpha = (0.4 + 0.45 * clamp((hours[i].alt + 10) / 20)) * on;
    lay(h, pic, { ...b, x: X(i) - cw / 2 + Math.sin(sec * 0.12 + k) * 16 * u - (1 - on) * 60 * u, y: hy - tall * (0.3 + 0.12 * ((k * 5) % 4)) });
    g.globalAlpha = 1;
  });
  // The storms build up out of the horizon as the light passes their hour.
  const flick = (k: number) => { const t = (sec * 0.9 + k * 1.37) % 3.1; return t < 0.34 ? Math.abs(Math.sin(t * 34)) * (1 - t / 0.34) : 0; };
  m.sites.forEach((i, k) => {
    const on = smooth((now - i + 3) / 5);
    if (on <= 0) return;
    const hh = hours[i], v = clamp(hh.threat / 78), ht = (base - S.y) * (0.3 + 0.72 * v ** 0.72), tw = ht * HEAD, b = { x: 0, y: 0, w: tw, h: ht };
    const pic = L.part(h, `cb${k}`, "", b, (q) => thunderhead(q, ht, 3 + i * 7, cloudTone(hh.alt, 0.3 + 0.7 * v), clamp(v * 1.5)));
    const cx = X(i), sw = 0.55 + 0.45 * on, sh = 0.25 + 0.75 * on, x = cx - tw * HEAD_X * sw + Math.sin(sec * 0.09 + k * 2) * 7 * u, y = base - ht * 0.9 * sh, col = m.haz[leader(hh.prob)], wet = clamp(0.25 + hh.pop / 90) * clamp(v * 2) * on, rw = ht * 0.4, rg = g.createLinearGradient(0, base - 10 * u, 0, hy);
    rg.addColorStop(0, alpha("#8fa6c9", 0.42 * wet));
    rg.addColorStop(1, alpha("#8fa6c9", 0.05 * wet));
    g.fillStyle = rg;
    g.beginPath();
    g.moveTo(cx - rw * 0.42, base - 12 * u);
    g.lineTo(cx + rw * 0.62, base - 12 * u);
    g.lineTo(cx + rw * 0.4, hy);
    g.lineTo(cx - rw * 0.62, hy);
    g.fill();
    g.globalAlpha = Math.min(1, on * 1.6);
    lay(h, pic, { x, y, w: tw * sw, h: ht * sh });
    g.globalAlpha = 1;
    g.save();
    g.globalCompositeOperation = "lighter";
    glow(g, cx, base + 2 * u, ht * 0.46, col, (0.62 * v + 0.1) * on, 0.3);
    const fl = flick(k) * v * on;
    if (fl > 0.02) {
      glow(g, cx + ht * 0.03, y + ht * 0.42, ht * 0.3, "#dfe6ff", 0.8 * fl);
      glow(g, cx + ht * 0.03, y + ht * 0.62, ht * 0.42, col, 0.55 * fl);
    }
    g.restore();
  });
  if (win && lit > 0.5) {
    const x0 = X(win.start), x1 = X(Math.min(win.end, n - 1)), every = 2.3, turn = Math.floor(sec / every), r = rng(turn * 31 + 5), inside = m.sites.filter((i) => i >= win.start - 1 && i <= win.end + 1), i = inside[Math.floor(r() * inside.length)];
    rain(h, { x: x0, y: base, w: Math.max(step, x1 - x0), h: hy - base }, 0.75 * lit, { n: 130 });
    if (i !== undefined && hours[i].threat >= 15) {
      const x = X(i) + (r() - 0.5) * step * 2;
      bolt(h, [x, base - 6 * u], [x + (r() - 0.5) * 60 * u, hy], sec - turn * every - 0.4, { seed: turn + 3, color: "#cfe0ff", width: 3.4 });
    }
  }
  lay(h, L.full(h, "town", "", (q) => {
    poles(q, -20 * u, w + 60 * u, hy + 3 * u, 46 * u, "#0a0e19");
    town(q, 0, w, hy + 2 * u, 35 * u, 41, { color: (x) => mix("#070b15", skyAt(hourAt(x).alt, 0.6)[2], 0.16 * (1 - darkness(hourAt(x).alt))), lit: (x) => clamp((8 - hourAt(x).alt) / 10), dense: 0.35 });
    q.fillStyle = "#0b101d";
    q.fillRect(0, hy, w, 8 * u);
  }));
  // The light that carries the clock across.
  if (now > 0 && now < n) {
    const x = X(now - 0.5), beam = g.createLinearGradient(0, S.y, 0, hy);
    beam.addColorStop(0, "rgba(255,255,255,0)");
    beam.addColorStop(1, "rgba(255,255,255,0.85)");
    g.fillStyle = beam;
    g.fillRect(x - 1.2 * u, S.y, 2.4 * u, tall);
    g.save();
    g.globalCompositeOperation = "lighter";
    glow(g, x, hy, 120 * u, "#fff0c8", 0.5, 1.6);
    g.restore();
    const at = hours[Math.min(n - 1, Math.floor(now))];
    pill(h, `${wday(at.time).toUpperCase()} ${hr(at.time)}`, x, S.y + 20 * u, "#fff4d8", { size: 22, keep: S });
  }
  if (win && win.start < n && lit > 0) {
    const x0 = X(win.start) - step / 2, x1 = X(Math.min(win.end, n - 1)) + step / 2, done = smooth(now - n + 1.5);
    g.save();
    g.globalAlpha = lit;
    g.shadowColor = c;
    g.shadowBlur = 22 * u;
    g.fillStyle = c;
    g.beginPath();
    g.roundRect(x0, hy + 3 * u, (x1 - x0) * lit, 7 * u, 4 * u);
    g.fill();
    g.restore();
    if (win.peak < n && done > 0) {
      const px = X(win.peak), beat = 0.7 + 0.3 * Math.sin(sec * 2.4), y0 = S.y + 34 * u, gr = g.createLinearGradient(0, y0, 0, hy);
      g.save();
      g.globalAlpha = done;
      gr.addColorStop(0, alpha(c, 0.95));
      gr.addColorStop(1, alpha("#ffffff", 0.75 * beat));
      g.fillStyle = gr;
      g.fillRect(px - 1.3 * u, y0, 2.6 * u, hy - y0 + 5 * u);
      glow(g, px, hy + 5 * u, 46 * u, c, 0.8 * beat * done, 0.5);
      g.beginPath();
      g.arc(px, hy + 6.5 * u, 9 * u, 0, 7);
      g.fillStyle = "#fff";
      g.fill();
      pill(h, `PEAK ${hr(all[win.peak].time)}`, px, S.y + 20 * u, c, { size: 24, keep: S });
      g.restore();
    }
  }
  hours.forEach((x, i) => {
    const q = hourOf(x.time), mid = q === 0;
    if (q % 6 || i < 2 || (mid && i > n - 5)) return;
    g.fillStyle = alpha("#ffffff", mid ? 0.6 : 0.3);
    g.fillRect(X(i) - 0.8 * u, hy + 14 * u, 1.6 * u, (mid ? 18 : 10) * u);
    tag(h, mid ? wday(x.time).toUpperCase() : q === 12 ? "NOON" : hr(x.time), X(i), hy + 54 * u, { align: "center", size: mid ? 24 : 16, face: mid ? "display" : "mono", color: mid ? "#ffffff" : undefined, a: mid ? 1 : 0.78 });
  });
  if (![0, 6, 12, 18].some((q) => [2, 3].some((i) => hourOf(hours[i].time) === q))) tag(h, "NOW", left, hy + 54 * u, { size: 18, color: "#ffffff" });
}

/** Each hazard's own chances, on the same clock as the sky above. */
function strips(c: Ctx, x: number, y: number, w: number, h: number, t: number, now: number, m: Line, day: (t: string) => string) {
  const { g, u, font } = c, k = ease((t - 1.3) / 0.7), px = x + PAD * u, pw = w - PAD * 2 * u, row = 60 * u;
  g.save();
  g.globalAlpha = k;
  g.translate(0, (1 - k) * 36 * u);
  glass(c, x, y, w, h, m.c);
  heading(c, { x, y, w, h }, "Chances by the hour", "ON THE CLOCK ABOVE");
  HAZARDS.forEach((z, i) => {
    const at = m.all.reduce((b, v, j) => (v.prob[z] > m.all[b].prob[z] ? j : b), 0), v = Math.round(m.all[at].prob[z]), most = Math.max(30, ...m.hours.map((q) => q.prob[z])), yy = y + 46 * u + i * row, col = m.haz[z];
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `700 ${23 * u}px ${font.display}`;
    g.fillStyle = mix(col, "#ffffff", 0.3);
    g.fillText(HAZ[z].label, px, yy + 23 * u);
    g.textAlign = "right";
    g.font = `800 ${28 * u}px ${font.display}`;
    g.fillStyle = "#fff";
    g.fillText(`${v}%`, px + pw, yy + 24 * u);
    const vw = g.measureText(`${v}%`).width;
    g.font = `500 ${18 * u}px ${font.body}`;
    g.fillStyle = alpha(TEXT, 0.75);
    g.fillText(v > 0 ? `most at ${hr(m.all[at].time)} ${day(m.all[at].time).toLowerCase()}` : "no hour has a chance", px + pw - vw - 12 * u, yy + 23 * u);
    g.save();
    g.beginPath();
    g.roundRect(px, yy + 33 * u, pw, 15 * u, 7.5 * u);
    g.clip();
    g.fillStyle = "rgba(255,255,255,0.07)";
    g.fillRect(px, yy + 33 * u, pw, 15 * u);
    const grad = g.createLinearGradient(px, 0, px + pw, 0);
    m.hours.forEach((q, j) => grad.addColorStop((j + 0.5) / m.n, alpha(col, q.prob[z] < 0.5 ? 0 : 0.1 + 0.9 * (q.prob[z] / most))));
    g.fillStyle = grad;
    g.fillRect(px, yy + 33 * u, pw * clamp(now / m.n), 15 * u);
    g.restore();
  });
  g.restore();
}
