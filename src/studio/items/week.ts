/** The Week Ahead (video): seven days pass over one town, hour by hour, under the sky, sun and moon each hour will have. */
import { GOLD, TEXT, clamp, ease, halo, panel as glass, smooth, alpha } from "../broadcast";
import { getJson } from "../fetch";
import { stepsOf } from "../maps/palettes";
import { loadKit, placeOf, plateFilm, zoneOf } from "../painted";
import { Layers } from "../sky/art";
import { moonPosition, sunPosition } from "../sky/astro";
import { drawSky, skyOf, type Sky } from "../sky/icons";
import { clockIn, localDate, mix } from "../sky/kit";
import { loadMoon } from "../sky/moon";
import { view } from "../sky/scenery";
import { mapLayout } from "../stage";
import type { Studio } from "./types";

const HOUR = 3_600_000;
type Period = { startTime: string; temperature: number; isDaytime: boolean; shortForecast: string; windSpeed: string; windDirection: string; probabilityOfPrecipitation?: { value: number | null } };
type Periods = { properties: { periods: Period[] } };
type Day = { date: string; from: number; to: number; hi: number; lo: number | null; short: string; kind: Sky; pop: number; name: string };

export const week: Studio = {
  area: "place",
  mapless: true,
  seconds: { choices: [18, 25, 35], value: 25 },
  options: [{ key: "days", label: "Days", kind: "range", min: 3, max: 7, step: 1, value: 7 }],
  async gather(ask, progress) {
    progress("Reading the week's forecast", 0.3);
    const spot = await placeOf(ask.selection), nws = "The National Weather Service", point = await getJson<{ properties: { forecast: string; forecastHourly: string } }>(`https://api.weather.gov/points/${spot.lat.toFixed(3)},${spot.lon.toFixed(3)}`, nws, 1440);
    const [kit, daily, hourly, { tz }] = await Promise.all([loadKit(), getJson<Periods>(point.properties.forecast, nws), getJson<Periods>(point.properties.forecastHourly, nws), zoneOf(spot), loadMoon()]);
    const now = Date.now(), hours = hourly.properties.periods.map((p) => ({ ms: Date.parse(p.startTime), t: p.temperature, pop: p.probabilityOfPrecipitation?.value ?? 0, wind: parseInt(p.windSpeed) || 0, dir: p.windDirection, short: p.shortForecast, kind: skyOf(p.shortForecast, p.isDaytime), date: p.startTime.slice(0, 10) })).filter((x) => x.ms + HOUR > now);
    if (hours.length < 60) throw new Error("The hourly forecast for this place is incomplete right now. Try again in a few minutes.");
    // A day belongs in the week when its afternoon is still ahead.
    const all = [...new Set(hours.map((x) => x.date))].map((date): Day | null => {
      const own = hours.filter((x) => x.date === date), noon = own.filter((x) => { const k = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(x.ms)); return k >= 9 && k <= 18; });
      if (noon.length < 4) return null;
      const d = daily.properties.periods.find((p) => p.isDaytime && p.startTime.startsWith(date)), night = daily.properties.periods.find((p) => !p.isDaytime && p.startTime.startsWith(date)), short = d?.shortForecast ?? noon[Math.floor(noon.length / 2)].short;
      return { date, from: own[0].ms, to: own[own.length - 1].ms + HOUR, hi: d?.temperature ?? Math.max(...own.map((x) => x.t)), lo: night?.temperature ?? null, short, kind: skyOf(short, true), pop: Math.max(...own.map((x) => x.pop)), name: date === localDate(now, tz) ? "Today" : new Date(`${date}T12:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) };
    }).filter((d): d is Day => !!d).slice(0, Number(ask.values.days));
    if (all.length < 2) throw new Error("The forecast for this place doesn't reach far enough right now. Try again later.");
    const [rain, hot, cold, wind, , sunC, moonC] = stepsOf("brief", ask.colors).map((s) => s.color), start = all[0].from, end = Math.min(all[all.length - 1].to, hours[hours.length - 1].ms), span = hours.filter((x) => x.ms >= start && x.ms <= end), temps = span.map((x) => x.t), lo = Math.min(...temps), hi = Math.max(...temps), heat = (v: number) => mix(cold, hot, clamp((v - 25) / 65));
    // Days take their time; the dark hours of the night go by three times as fast.
    const beat = [0];
    for (let m = start; m < end; m += HOUR / 4) beat.push(beat[beat.length - 1] + (sunPosition(new Date(m), spot.lat, spot.lon).altitude > -7 ? 1 : 0.33));
    const clockAt = (k: number) => { const want = k * beat[beat.length - 1]; let a = 0, b = beat.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (beat[m] <= want) a = m; else b = m; } return Math.min(end, start + (a + (want - beat[a]) / Math.max(0.01, beat[b] - beat[a])) * (HOUR / 4)); };
    const best = all.reduce((a, d) => (d.pop > a.pop ? d : a)), day = (d: Day) => (d.name === "Today" ? "today" : d.name), fall = /snow|flurr/i.test(best.short) ? "snow" : "rain";
    const warmest = all.reduce((a, d) => (d.hi > a.hi ? d : a)), coolest = all.reduce((a, d) => (d.hi < a.hi ? d : a)), layout = mapLayout(ask.ratio, 400), tall = ask.ratio > 1.5;
    const range = `${new Date(`${all[0].date}T12:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })} to ${new Date(`${all[all.length - 1].date}T12:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}`;
    return {
      title: `${spot.name} Week Ahead`,
      sub: `${warmest.hi === coolest.hi ? `Steady near ${warmest.hi}°` : `Warmest ${day(warmest)} at ${warmest.hi}°, coolest ${day(coolest)} at ${coolest.hi}°`}${best.pop >= 20 ? `, ${best.pop}% chance of ${fall} ${day(best)}` : ", mostly dry"}`,
      notes: [],
      film(o) {
        const A = new Layers(), B = new Layers(), T0 = 0.9, T1 = o.seconds - 0.6;
        return plateFilm({
          ...o, kit, layout, kick: `The week ahead · ${range}`, source: `National Weather Service forecast · Updated ${clockIn(now, tz)}`, credit: "Sun and moon at their true height for every hour",
          paint(c, h, t) {
            const { g, u, font } = c, { w, h: H } = h, k = clamp((t - T0) / (T1 - T0)), ms = clockAt(k), i = Math.min(span.length - 2, Math.max(0, span.findIndex((x) => x.ms + HOUR > ms))), f = clamp((ms - span[i].ms) / HOUR), a = span[i], b = span[i + 1], temp = a.t + (b.t - a.t) * f, di = Math.max(0, all.findIndex((d) => ms < d.to)), day = all[di];
            const when = new Date(ms), alt = sunPosition(when, spot.lat, spot.lon).altitude, moonAlt = moonPosition(when, spot.lat, spot.lon).altitude, hourOf = ((ms - day.from) / HOUR + (24 - (day.to - day.from) / HOUR)) / 24;
            // The sky fills the whole picture; when the weather changes, one sky melts into the next.
            const foot = tall ? 0.3 : 0.4, win = { x: 0, y: 0, w, h: H }, look = (kind: Sky, L: Layers, id: string) => view(h, L, id, win, { kind, alt, moonAlt, at: ms, pop: Math.max(0.3, (a.pop + (b.pop - a.pop) * f) / 100), seed: 7, sun: sunC, moon: moonC, foot, x: 0.14 + 0.74 * (alt > -1 ? clamp((hourOf - 0.22) / 0.56) : ((hourOf + 0.35) % 1) * 0.9) });
            const cut = (() => { for (let j = Math.max(1, i - 3); j <= Math.min(span.length - 1, i + 3); j++) if (span[j].kind !== span[j - 1].kind && Math.abs(ms - span[j].ms) < 2.4 * HOUR) return j; return 0; })();
            if (cut) {
              look(span[cut - 1].kind, A, "a");
              g.save();
              g.globalAlpha = smooth((ms - span[cut].ms + 2.4 * HOUR) / (4.8 * HOUR));
              look(span[cut].kind, B, "b");
              g.restore();
            } else look(a.kind, A, "a");
            for (const [y0, y1, a0, a1] of [[0, layout.stage.y + 40, 0.82, 0], [layout.panel - 260, layout.panel + 60, 0, 0.86], [layout.panel + 60, layout.H, 0.86, 0.94]] as const) { const v = g.createLinearGradient(0, y0 * u, 0, y1 * u); v.addColorStop(0, `rgba(4,7,16,${a0})`); v.addColorStop(1, `rgba(4,7,16,${a1})`); g.fillStyle = v; g.fillRect(0, y0 * u, w, (y1 - y0) * u); }

            // The day in front, sliding in as midnight passes.
            const since = (ms - day.from) / HOUR, into = di === 0 ? ease((t - 0.7) / 0.7) : smooth(since / 2.2), left = smooth((day.to - ms) / (2 * HOUR)), show = di === all.length - 1 ? into : into * left, x = 46 * u, y = (layout.stage.y + 96) * u, tone = heat(temp);
            g.save();
            g.globalAlpha = show;
            g.translate((1 - into) * 130 * u - (1 - left) * (di === all.length - 1 ? 0 : 130 * u), 0);
            g.textAlign = "left";
            g.textBaseline = "alphabetic";
            halo(c, day.name.toUpperCase(), x, y, { align: "left", font: `800 ${112 * u}px ${font.display}`, color: "#fff", glow: GOLD, width: 12 });
            halo(c, day.short, x, y + 48 * u, { align: "left", font: `500 ${33 * u}px ${font.body}`, color: TEXT, width: 7 });
            g.restore();
            g.save();
            g.globalAlpha = ease((t - 0.9) / 0.6);
            g.textAlign = "right";
            halo(c, `${Math.round(temp)}°`, 1036 * u, y + 28 * u, { align: "right", font: `800 ${176 * u}px ${font.display}`, color: "#fff", glow: tone, width: 16 });
            halo(c, clockIn(Math.round(ms / HOUR) * HOUR, tz).replace(":00", ""), 1030 * u, y + 70 * u, { align: "right", font: `700 ${26 * u}px ${font.mono}`, color: mix(tone, "#ffffff", 0.5), width: 6 });
            g.restore();

            // The week's temperature as one ribbon of light.
            const px = 40 * u, pw = 1000 * u, py = layout.panel * u, rh = 156 * u, cardY = py + rh + 14 * u, cardH = layout.panelH * u - rh - 14 * u, pop = ease((t - 0.7) / 0.8);
            g.save();
            g.globalAlpha = pop;
            glass(c, px, py, pw, rh, GOLD);
            const X = (m: number) => px + 26 * u + ((m - start) / (end - start)) * (pw - 52 * u), Y = (v: number) => py + rh - 34 * u - ((v - lo) / Math.max(6, hi - lo)) * (rh - 78 * u);
            for (const s of span) if (s.pop >= 15) { const bh = (s.pop / 100) * (rh - 40 * u), bw = ((pw - 52 * u) * HOUR) / (end - start); g.fillStyle = alpha(rain, s.ms <= ms ? 0.42 : 0.16); g.fillRect(X(s.ms), py + rh - 12 * u - bh, bw - 0.8 * u, bh); }
            all.slice(1).forEach((d) => { g.fillStyle = "rgba(255,255,255,0.14)"; g.fillRect(X(d.from), py + 14 * u, 1.5 * u, rh - 28 * u); });
            const ribbon = (to: number, wd: number, bright: boolean) => { const grad = g.createLinearGradient(0, Y(hi), 0, Y(lo)); grad.addColorStop(0, bright ? heat(hi) : "rgba(255,255,255,0.32)"); grad.addColorStop(1, bright ? heat(lo) : "rgba(255,255,255,0.32)"); g.beginPath(); span.forEach((s, j) => { if (s.ms > to) return; if (j) { const q = span[j - 1], mx = (X(q.ms) + X(s.ms)) / 2; g.bezierCurveTo(mx, Y(q.t), mx, Y(s.t), X(s.ms), Y(s.t)); } else g.moveTo(X(s.ms), Y(s.t)); }); if (bright) g.lineTo(X(ms), Y(temp)); g.strokeStyle = grad; g.lineWidth = wd * u; g.lineJoin = g.lineCap = "round"; g.stroke(); };
            ribbon(end, 3, false);
            g.shadowColor = tone;
            g.shadowBlur = 20 * u;
            ribbon(ms, 6, true);
            g.beginPath();
            g.arc(X(ms), Y(temp), 10 * u, 0, 7);
            g.fillStyle = "#fff";
            g.fill();
            g.shadowBlur = 0;
            g.font = `700 ${15 * u}px ${font.mono}`;
            g.fillStyle = alpha(TEXT, 0.75);
            g.textAlign = "left";
            g.fillText("TEMPERATURE", px + 26 * u, py + 26 * u);
            g.textAlign = "right";
            g.fillStyle = mix(rain, "#ffffff", 0.35);
            g.fillText("CHANCE OF RAIN OR SNOW", px + pw - 26 * u, py + 26 * u);
            g.restore();

            const gap = 10 * u, cw = (pw - gap * (all.length - 1)) / all.length;
            all.forEach((d, j) => {
              const e = ease((t - 0.9 - j * 0.1) / 0.6), on = j === di ? 1 : 0, cx = px + j * (cw + gap), mid = cx + cw / 2, yy = cardY + (1 - e) * 40 * u - on * 5 * u, dim = j < di ? 0.72 : 1;
              if (e <= 0) return;
              g.save();
              g.globalAlpha = e * dim;
              if (on) { g.shadowColor = GOLD; g.shadowBlur = 30 * u; }
              glass(c, cx, yy, cw, cardH, on ? GOLD : "#5a6a92");
              g.shadowBlur = 0;
              if (on) { g.fillStyle = alpha(GOLD, 0.14); g.beginPath(); g.roundRect(cx, yy, cw, cardH, 16 * u); g.fill(); }
              g.textAlign = "center";
              g.font = `800 ${28 * u}px ${font.display}`;
              g.fillStyle = on ? GOLD : "#fff";
              g.fillText(d.name === "Today" ? "TODAY" : d.name.slice(0, 3).toUpperCase(), mid, yy + 38 * u);
              drawSky(g, d.kind, mid, yy + 82 * u, 68 * u, t + j, { ink: "#ffffff", accent: sunC, rain, snow: "#ffffff", bolt: sunC });
              g.font = `800 ${50 * u}px ${font.display}`;
              g.fillStyle = "#fff";
              g.fillText(`${d.hi}°`, mid + 4 * u, yy + 162 * u);
              g.font = `800 ${29 * u}px ${font.display}`;
              g.fillStyle = mix(cold, "#ffffff", 0.2);
              if (d.lo !== null) g.fillText(`${d.lo}°`, mid + 3 * u, yy + 196 * u);
              g.font = `700 ${16 * u}px ${font.mono}`;
              g.fillStyle = mix(rain, "#ffffff", 0.35);
              g.fillText(d.pop >= 5 ? `${d.pop}%` : "Dry", mid, yy + cardH - 10 * u);
              g.restore();
            });
            g.save();
            g.globalAlpha = ease((t - 1.2) / 0.6) * (a.wind >= 12 ? 1 : 0);
            g.textAlign = "left";
            halo(c, `WIND ${a.dir} ${a.wind} MPH`, x, y + 88 * u, { align: "left", font: `700 ${21 * u}px ${font.mono}`, color: mix(wind, "#ffffff", 0.4), width: 6 });
            g.restore();
          },
        });
      },
    };
  },
};
