/** Daily Brief: the next 24 hours seen through four windows, each under the sky, sun and moon it will really have. */
import { GOLD, TEXT, ease, panel as glass, smooth, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { stepsOf } from "../maps/palettes";
import { vivid } from "../maps/areas";
import { heading } from "../maps/board";
import { loadKit, placeOf, plateFilm, tile, zoneOf, type Tile } from "../painted";
import { mapLayout } from "../stage";
import { Layers, clamp, glow, sky, stars, type Win } from "../sky/art";
import { moonIllumination, moonPosition, sunPosition } from "../sky/astro";
import { drawSky, skyOf } from "../sky/icons";
import { alpha, clockIn, localDate, longDay, mix, zonedMidnight } from "../sky/kit";
import { sunDay } from "../sky/daylight";
import { loadMoon } from "../sky/moon";
import { dayParts24, type Hour } from "../sky/parts";
import { view } from "../sky/scenery";
import { outlookAreas } from "./spc";
import type { Studio } from "./types";

const HOUR = 3_600_000;
/** The hours each part of the day covers, so its light can move through them. */
const SPAN: Record<string, [number, number]> = { Morning: [6.5, 11], Afternoon: [12.5, 17], Evening: [18, 23], Overnight: [24, 30] };
const RISKS = ["Storms possible", "Marginal", "Slight", "Enhanced", "Moderate", "High"];
type Period = { startTime: string; temperature: number; isDaytime: boolean; shortForecast: string; probabilityOfPrecipitation?: { value: number | null } };
type Periods = { properties: { periods: Period[]; updateTime?: string } };
type Point = { properties: { forecast: string; forecastHourly: string; forecastGridData: string; timeZone: string } };
type Grid = { properties: { windGust?: { values: { validTime: string; value: number | null }[]; uom?: string } } };

const inRing = (ring: [number, number][], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};
const air = (v: number) => (v <= 50 ? ["Good", "#4fd38a"] : v <= 100 ? ["Moderate", "#ffd84d"] : v <= 150 ? ["Hard on some", "#ff9a3d"] : v <= 200 ? ["Unhealthy", "#ff5a50"] : v <= 300 ? ["Very unhealthy", "#b26bff"] : ["Hazardous", "#d0456f"]);
const phase = (at: number) => {
  const a = moonIllumination(new Date(at)).fraction, grows = moonIllumination(new Date(at + 6 * HOUR)).fraction > a;
  return { pct: Math.round(a * 100), name: a < 0.02 ? "New moon" : a > 0.98 ? "Full moon" : a > 0.46 && a < 0.54 ? (grows ? "First quarter" : "Last quarter") : `${grows ? "Waxing" : "Waning"} ${a < 0.5 ? "crescent" : "gibbous"}` };
};

export const brief: Studio = {
  area: "place",
  mapless: true,
  seconds: { choices: [12, 18, 25], value: 18 },
  options: [{ key: "pack", label: "Show what to take along", kind: "toggle", value: true }],
  async gather(ask, progress) {
    progress("Reading the forecast", 0.3);
    const spot = await placeOf(ask.selection), at = `${spot.lat.toFixed(3)},${spot.lon.toFixed(3)}`, nws = "The National Weather Service";
    const point = await getJson<Point>(`https://api.weather.gov/points/${at}`, nws, 1440), { tz } = await zoneOf(spot);
    const soft = <T,>(p: Promise<T>) => p.catch(() => null);
    const [kit, daily, hourly, grid, alerts, aq, risk] = await Promise.all([
      loadKit(), getJson<Periods>(point.properties.forecast, nws), getJson<Periods>(point.properties.forecastHourly, nws),
      soft(getJson<Grid>(point.properties.forecastGridData, nws)),
      soft(getJson<{ features: { properties: { event: string; severity: string } }[] }>(`https://api.weather.gov/alerts/active?point=${at}`, nws, 1)),
      soft(getJson<{ current: { us_aqi: number | null } }>(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${spot.lat.toFixed(2)}&longitude=${spot.lon.toFixed(2)}&current=us_aqi`, "The air quality feed", 30)),
      soft(outlookAreas(1, ask.colors)), loadMoon(),
    ]);
    const now = Date.now(), today = localDate(now, tz), t0 = zonedMidnight(today, tz) ?? now;
    const hours: Hour[] = hourly.properties.periods.filter((p) => Date.parse(p.startTime) + HOUR > now).slice(0, 24).map((p) => ({ start: p.startTime, temp: p.temperature, pop: p.probabilityOfPrecipitation?.value ?? 0, short: p.shortForecast, isDay: p.isDaytime }));
    if (hours.length < 12) throw new Error("The hourly forecast for this place is incomplete right now. Try again in a few minutes.");
    const [rain, hot, cold, wind, red, sunC, moonC] = stepsOf("brief", ask.colors).map((s) => s.color);
    const date = (p: Period) => p.startTime.slice(0, 10), list = daily.properties.periods, dayOn = list.find((p) => p.isDaytime && date(p) === today), nightOn = list.find((p) => !p.isDaytime && Date.parse(p.startTime) >= (dayOn ? Date.parse(dayOn.startTime) : 0));
    const lead = dayOn ?? list[0], high = dayOn?.temperature ?? null, low = nightOn?.temperature ?? null;
    const parts = dayParts24(hours, tz).map((q, i) => {
      // A part that starts tomorrow (this morning's hours are gone) sits a day later.
      const [a, b] = SPAN[q.name], first = hours.find((x) => Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date(x.start))) === Math.floor(a % 24));
      const day = first ? Date.parse(first.start) - Math.floor(a % 24) * HOUR : t0, base = q.name === "Overnight" && first ? day - 24 * HOUR : day;
      return { ...q, from: base + a * HOUR, to: base + b * HOUR, kind: skyOf(q.short, q.isDay), seed: 3 + i * 4 };
    });
    const most = Math.max(...hours.map((x) => x.pop ?? 0)), wetAt = hours.find((x) => (x.pop ?? 0) >= 40), all = [lead?.shortForecast, ...parts.map((p) => p.short)].join(" ");
    const gust = Math.round(Math.max(0, ...(grid?.properties.windGust?.values ?? []).filter((v) => { const s = Date.parse(v.validTime.split("/")[0]); return s > now - HOUR && s < now + 24 * HOUR; }).map((v) => v.value ?? 0)) * 0.621371);
    const level = risk && !risk.old ? Math.max(-1, ...risk.areas.filter((a) => a.polygons.some((p) => inRing(p[0], spot.lon, spot.lat) && !p.slice(1).some((r) => inRing(r, spot.lon, spot.lat)))).map((a) => a.level)) : null;
    const events = [...new Set((alerts?.features ?? []).map((f) => f.properties.event))], aqi = aq?.current?.us_aqi ?? null, S = sunDay(spot.lat, spot.lon, today), moon = phase(now), kind = /snow|flurr/i.test(all) ? "Snow" : "Rain";
    const facts: Tile[] = [
      { k: kind, v: wetAt ? clockIn(Date.parse(wetAt.start), tz).replace(":00", "") : most >= 15 ? `${most}%` : "Dry", sub: wetAt ? `Likely from then, ${most}% at most` : most >= 15 ? "A low chance, next 24 hours" : "Nothing for 24 hours", color: rain },
      ...(level === null ? [] : [{ k: "Severe risk", v: level < 0 ? "None" : RISKS[level], sub: level < 0 ? "Nothing from the SPC today" : level ? `Level ${level} of 5 today` : "Storms, none severe", color: red }]),
      ...(gust ? [{ k: "Top gust", v: `${gust} mph`, sub: gust >= 25 ? "Windy at times" : "Next 24 hours", color: wind }] : []),
      ...(aqi === null ? [] : [{ k: "Air quality", v: String(Math.round(aqi)), sub: air(aqi)[0], color: air(aqi)[1] }]),
      { k: "Sun", v: S.rise ? clockIn(S.rise.getTime(), tz) : "None", sub: `Sets ${S.set ? clockIn(S.set.getTime(), tz) : "not today"}`, color: sunC },
      { k: "Moon", v: `${moon.pct}%`, sub: moon.name, color: moonC },
    ];
    const pack: { text: string; color: string }[] = [];
    if (events.length || (level ?? 0) >= 2 || /thunder/i.test(all)) pack.push({ text: "Warnings turned on", color: red });
    if (/snow|sleet|ice|freezing/i.test(all)) pack.push({ text: "Boots and a scraper", color: cold });
    else if (most >= 35) pack.push({ text: "Umbrella", color: rain });
    if (low !== null && low <= 34) pack.push({ text: "Warm coat", color: cold });
    else if (high !== null && low !== null && (low <= 50 || high - low >= 24)) pack.push({ text: "Jacket for later", color: cold });
    if ((high ?? 0) >= 88) pack.push({ text: "Extra water", color: rain });
    if ((aqi ?? 0) > 100) pack.push({ text: "Easy on outdoor work", color: air(aqi!)[1] });
    if (gust >= 25) pack.push({ text: "Tie down loose things", color: wind });
    if (/sunny|clear/i.test(lead?.shortForecast ?? "") && most < 50) pack.push({ text: "Sunglasses", color: sunC });

    const layout = mapLayout(ask.ratio, 0), tall = ask.ratio > 1.5;
    return {
      title: `${longDay(now, tz).split(",")[0]}'s Daily Brief`,
      sub: `${spot.name} · ${lead?.shortForecast ?? parts[0].short}${high !== null ? `, high ${high}°` : ""}${low !== null ? `, low ${low}°` : ""}`,
      notes: [events.length ? `In effect here now: ${events.join(", ")}.` : alerts ? "" : "The alert list didn't answer, so check for warnings before posting.", level === null ? "The severe outlook didn't answer, so that box is left out." : ""].filter(Boolean),
      film(o) {
        const L = new Layers();
        return plateFilm({
          ...o, kit, layout, kick: "Daily brief · Next 24 hours", source: `National Weather Service · ${longDay(now, tz)}, ${clockIn(now, tz)}`, credit: aqi === null ? "Severe risk: Storm Prediction Center" : "Severe risk: Storm Prediction Center. Air quality: Open-Meteo, CAMS",
          paint(c, h, t) {
            const run = o.page ? 0.4 : smooth(t / o.seconds), { g, w, h: H, u } = h, gap = 14 * u, x0 = 40 * u, y0 = layout.stage.y * u, wide = 1000 * u, floor = (tall ? 1720 : 1268) * u;
            const alt = sunPosition(new Date(now), spot.lat, spot.lon).altitude;
            g.drawImage(L.full(h, "back", "", (q) => {
              sky(q, { x: 0, y: 0, w, h: H }, alt);
              const v = q.createLinearGradient(0, 0, 0, H);
              v.addColorStop(0, "rgba(4,7,16,0.42)");
              v.addColorStop(0.55, "rgba(4,7,16,0.66)");
              v.addColorStop(1, "rgba(3,5,12,0.94)");
              q.fillStyle = v;
              q.fillRect(0, 0, w, H);
            }), 0, 0, w, H);
            stars(h, { x: 0, y: 0, w, h: H }, alt < -4 ? 0.8 : 0, { n: 160, seed: 21 });

            const factH = 116 * u, midH = 168 * u, winH = (floor - y0 - factH * 2 - gap - midH - gap * 3) / 2, winW = (wide - gap) / 2;
            parts.forEach((q, i) => {
              const k = ease((t - 0.5 - i * 0.22) / 0.9);
              if (k <= 0) return;
              const b: Win = { x: x0 + (i % 2) * (winW + gap), y: y0 + Math.floor(i / 2) * (winH + gap) + (1 - k) * 50 * u, w: winW, h: winH };
              // Each window runs through its own hours while the film plays.
              const when = q.from + (q.to - q.from) * run, d = new Date(when), sunAlt = sunPosition(d, spot.lat, spot.lon).altitude, moonAlt = moonPosition(d, spot.lat, spot.lon).altitude, lit = sunAlt > 0 ? sunC : moonC, r = 24 * u;
              g.save();
              g.globalAlpha = k;
              glow(g, b.x + b.w / 2, b.y + b.h / 2, b.w * 0.7, lit, 0.16 * k, b.h / b.w);
              g.beginPath();
              g.roundRect(b.x, b.y, b.w, b.h, r);
              g.clip();
              view(h, L, `w${i}`, b, { kind: q.kind, alt: sunAlt, moonAlt, at: when, pop: q.pop / 100, seed: q.seed, sun: sunC, moon: moonC, foot: 0.33, x: 0.56 + 0.2 * (run - 0.5) });
              const v = g.createLinearGradient(0, b.y + b.h * 0.45, 0, b.y + b.h);
              v.addColorStop(0, "rgba(3,5,12,0)");
              v.addColorStop(1, "rgba(3,5,12,0.88)");
              g.fillStyle = v;
              g.fillRect(b.x, b.y + b.h * 0.45, b.w, b.h * 0.55);
              const top = g.createLinearGradient(0, b.y, 0, b.y + 84 * u);
              top.addColorStop(0, "rgba(3,5,12,0.6)");
              top.addColorStop(1, "rgba(3,5,12,0)");
              g.fillStyle = top;
              g.fillRect(b.x, b.y, b.w, 84 * u);
              const s = ((t * 0.11 + i * 0.06) % 1) * (b.w * 2.4) - b.w * 0.7, sh = g.createLinearGradient(b.x + s, 0, b.x + s + b.w * 0.5, b.h * 0.3);
              sh.addColorStop(0, "rgba(255,255,255,0)");
              sh.addColorStop(0.5, "rgba(255,255,255,0.1)");
              sh.addColorStop(1, "rgba(255,255,255,0)");
              g.fillStyle = sh;
              g.fillRect(b.x, b.y, b.w, b.h);
              g.restore();
              g.save();
              g.globalAlpha = k;
              g.beginPath();
              g.roundRect(b.x, b.y, b.w, b.h, r);
              g.lineWidth = 2 * u;
              g.strokeStyle = alpha(lit, 0.6);
              g.stroke();
              drawSky(g, q.kind, b.x + b.w - 48 * u, b.y + 46 * u, 72 * u, t, { ink: "#ffffff", accent: sunC, rain, snow: "#ffffff", bolt: sunC });
              g.textAlign = "left";
              g.textBaseline = "alphabetic";
              g.shadowColor = "rgba(0,0,0,0.8)";
              g.shadowBlur = 10 * u;
              g.font = `700 ${19 * u}px ${c.font.mono}`;
              g.letterSpacing = `${3 * u}px`;
              g.fillStyle = lit;
              g.fillText(q.name.toUpperCase(), b.x + 22 * u, b.y + 40 * u);
              g.letterSpacing = "0px";
              const base = b.y + b.h - 56 * u, hi = `${Math.round(q.hi * ease((t - 0.8 - i * 0.22) / 1.1))}°`;
              g.font = `800 ${78 * u}px ${c.font.display}`;
              g.fillStyle = "#fff";
              g.fillText(hi, b.x + 22 * u, base);
              const hw = g.measureText(`${q.hi}°`).width;
              if (q.lo !== q.hi) {
                g.font = `800 ${42 * u}px ${c.font.display}`;
                g.fillStyle = cold;
                g.fillText(`${q.lo}°`, b.x + 32 * u + hw, base);
              }
              g.textAlign = "right";
              g.font = `800 ${32 * u}px ${c.font.display}`;
              g.fillStyle = rain;
              g.fillText(`${q.pop}%`, b.x + b.w - 22 * u, base);
              g.font = `700 ${13 * u}px ${c.font.mono}`;
              g.fillText(kind.toUpperCase(), b.x + b.w - 22 * u, base - 32 * u);
              g.textAlign = "left";
              g.font = `500 ${24 * u}px ${c.font.body}`;
              g.fillStyle = TEXT;
              g.fillText(q.short, b.x + 22 * u, b.y + b.h - 22 * u, b.w - 44 * u);
              g.restore();
            });

            const my = y0 + (winH + gap) * 2, packing = ask.values.pack && pack.length > 0, chartW = packing || events.length ? wide * 0.6 : wide, mk = ease((t - 1.6) / 0.7);
            g.save();
            g.globalAlpha = mk;
            g.translate(0, (1 - mk) * 36 * u);
            glass(c, x0, my, chartW, midH, rain);
            // On a dry day an empty rain chart says nothing, so the hours show their temperatures instead.
            const wet = most >= 15, temps = hours.map((x) => x.temp), tMin = Math.min(...temps), tMax = Math.max(...temps), bw = (chartW - 48 * u) / hours.length, foot = my + midH - 32 * u, up = (wet ? 78 : 66) * u;
            heading(c, { x: x0, y: my, w: chartW, h: midH }, wet ? `Chance of ${kind.toLowerCase()}` : "Hour by hour temperature", "NEXT 24 HOURS");
            hours.forEach((x, i) => {
              const part = wet ? (x.pop ?? 0) / 100 : 0.3 + 0.7 * ((x.temp - tMin) / Math.max(1, tMax - tMin)), tone = wet ? rain : mix(cold, hot, clamp((x.temp - 20) / 75));
              const f = ease((t - 1.9 - i * 0.03) / 0.7), bh = Math.max(3 * u, part * up * f), bx = x0 + 24 * u + i * bw, grad = g.createLinearGradient(0, foot - up, 0, foot);
              grad.addColorStop(0, mix(tone, "#ffffff", 0.7));
              grad.addColorStop(0.35, tone);
              grad.addColorStop(1, alpha(tone, 0.3));
              g.fillStyle = "rgba(255,255,255,0.06)";
              if (wet) g.fillRect(bx + bw * 0.14, foot - up, bw * 0.72, up);
              g.fillStyle = grad;
              g.beginPath();
              g.roundRect(bx + bw * 0.14, foot - bh, bw * 0.72, bh, 3 * u);
              g.fill();
              if (!wet && i % 3 === 1) {
                g.font = `800 ${19 * u}px ${c.font.display}`;
                g.textAlign = "center";
                g.fillStyle = "#fff";
                g.globalAlpha = mk * f;
                g.fillText(`${x.temp}°`, bx + bw / 2, foot - bh - 6 * u);
                g.globalAlpha = mk;
              }
            });
            g.font = `700 ${14 * u}px ${c.font.mono}`;
            g.fillStyle = alpha(TEXT, 0.75);
            g.textAlign = "left";
            [0, 6, 12, 18].forEach((i) => g.fillText(i ? new Date(hours[i].start).toLocaleTimeString("en-US", { hour: "numeric", timeZone: tz }) : "NOW", x0 + 24 * u + i * bw, my + midH - 11 * u));
            if (chartW < wide) {
              const px = x0 + chartW + gap, pw = wide - chartW - gap;
              glass(c, px, my, pw, midH, events.length ? red : GOLD);
              heading(c, { x: px, y: my, w: pw, h: midH }, events.length ? "In effect now" : "Take with you", events.length > 2 ? `+${events.length - 2} MORE` : "");
              (events.length ? events.slice(0, 2).map((text) => ({ text, color: red })) : pack.slice(0, 4)).forEach((it, i, shown) => {
                const f = ease((t - 2.2 - i * 0.12) / 0.5), step = (midH - 50 * u) / Math.max(3, shown.length), y = my + 46 * u + (i + 0.62) * step, tone = vivid(it.color, 0.55), beat = events.length ? 0.6 + 0.4 * Math.sin(t * 4) : 1;
                g.save();
                g.globalAlpha = f * mk;
                g.fillStyle = tone;
                g.shadowColor = tone;
                g.shadowBlur = 14 * u * beat;
                g.beginPath();
                g.arc(px + 32 * u, y - 7 * u, 6 * u, 0, 7);
                g.fill();
                g.shadowBlur = 0;
                g.font = `700 ${24 * u}px ${c.font.display}`;
                g.fillStyle = "#fff";
                g.fillText(it.text, px + 50 * u, y + u, pw - 70 * u);
                g.restore();
              });
            }
            g.restore();

            const fy = my + midH + gap, cols = facts.length > 4 ? 3 : 2, tw = (wide - gap * (cols - 1)) / cols;
            facts.forEach((it, i) => {
              const last = facts.length === 5 && i > 2, ww = last ? (wide - gap) / 2 : tw, col = last ? i - 3 : i % cols;
              tile(c, x0 + col * (ww + gap), fy + Math.floor(i / cols) * (factH + gap), ww, factH, t - 2 - i * 0.1, it);
            });
          },
        });
      },
    };
  },
};
