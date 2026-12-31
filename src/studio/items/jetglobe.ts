/** Jet Stream Globe (video): the planet's rivers of wind lifted off the globe, streaming in real directions and speeds. */
import { GOLD, TEXT, ease, halo, panel as glass, pulse, smooth } from "../broadcast";
import { drawStreams, speedMap, streams, windAt, type WindGrid } from "../flow";
import { Globe, drawWorld, loadGround, loadWorld, subsolar } from "../globe";
import { stepsOf } from "../maps/palettes";
import { loadKit, plateFilm, tile } from "../painted";
import { loadCities } from "../places";
import { sharedJson } from "../shared";
import { Layers } from "../sky/art";
import { alpha } from "../sky/kit";
import { mapLayout } from "../stage";
import { space } from "./earthday";
import type { Studio } from "./types";

type Level = "jet" | "mid" | "low" | "sfc";
const LEVELS: Record<Level, { title: string; sub: string; from: number[] }> = {
  jet: { title: "Jet Stream Globe", sub: "Winds near 34,000 feet, where the jet stream steers our storms", from: [0, 25, 42, 60, 78] },
  mid: { title: "Winds at 18,000 Feet", sub: "The middle of the sky, where storms are steered", from: [0, 14, 24, 35, 48] },
  low: { title: "Winds a Mile Up", sub: "The low-level winds that carry warmth and moisture", from: [0, 8, 14, 21, 30] },
  sfc: { title: "Winds at the Ground", sub: "The wind we feel, around the whole planet", from: [0, 5, 9, 13, 18] },
};
const mph = (ms: number) => Math.round(ms * 2.237);

export const jetGlobe: Studio = {
  area: "none",
  mapless: true,
  seconds: { choices: [12, 18, 25, 40], value: 18 },
  options: [
    { key: "level", label: "Height", kind: "choice", choices: [{ value: "jet", label: "Jet stream" }, { value: "mid", label: "18,000 feet" }, { value: "low", label: "A mile up" }, { value: "sfc", label: "At the ground" }], value: "jet" },
    { key: "tour", label: "Camera", kind: "choice", choices: [{ value: "home", label: "Slow drift over the U.S." }, { value: "world", label: "Once around the world" }], value: "home" },
    { key: "planet", label: "Planet", kind: "choice", choices: [{ value: "dusk", label: "Dim, so the wind glows" }, { value: "live", label: "Real day and night" }], value: "dusk" },
    { key: "many", label: "Streams", kind: "range", min: 0.4, max: 1.6, step: 0.1, value: 1 },
    { key: "pace", label: "Wind speed on screen", kind: "range", min: 0.4, max: 2, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    progress("Loading the planet and its winds", 0.2);
    const level = ask.values.level as Level, L0 = LEVELS[level];
    const [kit, ground, winds, cities, world] = await Promise.all([loadKit(), loadGround(), sharedJson<Record<Level, WindGrid> & { built: string }>("globe/winds.json", "The global wind forecast"), loadCities(), loadWorld()]);
    const w = winds[level], valid = Date.parse(w.valid.replace("Z", ":00Z")), bands = stepsOf("jet", ask.colors).map((s, i) => ({ from: L0.from[i], color: s.color }));
    progress("Tracing the streams", 0.7);
    const list = streams(w, Math.round(2600 * Number(ask.values.many)), { floor: L0.from[1] * 0.7, reach: level === "jet" ? 46 : level === "mid" ? 70 : 100 });
    // The fastest wind over a town in the lower 48, and anywhere on Earth.
    let fast = 0, home = { name: "", lon: -98, lat: 39, s: 0 };
    for (let i = 0; i < w.u.length; i++) fast = Math.max(fast, Math.hypot(w.u[i], w.v[i]));
    for (const [name, st, lon, lat] of cities.slice(0, 900)) { if (st.length !== 2 || st === "AK" || st === "HI" || lat < 24.5) continue; const [u, v] = windAt(w, lon, lat), s = Math.hypot(u, v); if (s > home.s) home = { name: `${name}, ${st}`, lon, lat, s }; }
    const layout = mapLayout(ask.ratio, 176), when = new Date(valid).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric" });
    return {
      title: L0.title,
      sub: L0.sub,
      notes: Date.now() - valid > 30 * 3_600_000 ? [`These winds are for ${when}: the forecast file hasn't refreshed yet.`] : [],
      film(o) {
        const globe = new Globe(ground, null), Lr = new Layers(), S = layout.stage, R = Math.min(478, S.h / 2 - 22), cy = S.y + S.h / 2, live = ask.values.planet === "live";
        globe.lay(speedMap(w, bands, live ? 0.62 : 0.72));
        const lift = (s: number) => 0.012 + (level === "sfc" ? 0.01 : 0.055) * Math.min(1, s / L0.from[4]);
        return plateFilm({
          ...o, kit, layout, kick: `Around the world · ${when}`, source: `NOAA GFS forecast for ${when}`, credit: "Winds: NOAA Global Forecast System. Planet: NASA Blue Marble and Black Marble.",
          dispose: () => globe.dispose(),
          paint(c, h, t) {
            const { g, u, font } = c, k = Math.min(1, t / o.seconds), come = ease(t / 2.4), lon = ask.values.tour === "world" ? -98 + 360 * smooth(k) : -112 + 30 * k;
            space(h, Lr);
            globe.aim({ lon: lon - (1 - come) * 50, lat: 34 - 6 * k, x: 540 * u, y: cy * u, r: R * u * (0.74 + 0.26 * come) });
            g.drawImage(globe.draw(o.width, o.height, { sun: live ? subsolar(valid) : [lon - 38, 34], overlay: smooth((t - 0.8) / 1.4), dim: live ? 0.8 : 0.5, lights: 1 }), 0, 0, h.w, h.h);
            drawWorld(g, globe, world, u, { a: 0.75 * come });
            drawStreams(g, globe, list, t, { u, bands, lift, pace: 24 * Number(ask.values.pace), width: 1.7, a: smooth((t - 0.6) / 1.6) });
            const tip = globe.project(home.lon, home.lat, lift(home.s)), a = ease((t - 3) / 0.6) * smooth((tip.face - 0.25) / 0.2);
            if (a > 0 && tip.front) {
              g.save();
              g.globalAlpha = a;
              pulse(c, tip.x, tip.y, t, 0, 1);
              g.textAlign = "center";
              halo(c, `${mph(home.s)} MPH`, tip.x, tip.y - 44 * u, { font: `800 ${46 * u}px ${font.display}`, color: "#fff", glow: GOLD, width: 9 });
              halo(c, `Over ${home.name}`.toUpperCase(), tip.x, tip.y - 20 * u, { font: `700 ${18 * u}px ${font.mono}`, color: TEXT, width: 6 });
              g.restore();
            }
            const x = 40 * u, y = layout.panel * u, H = layout.panelH * u, gap = 14 * u, tw = 270 * u, e = ease((t - 0.9) / 0.7);
            tile(c, x, y, tw, H, t - 0.9, { k: "Fastest on Earth", v: `${mph(fast)}`, sub: "miles per hour", color: bands[4].color }, 76);
            const px = x + tw + gap, pw = 1000 * u - tw - gap;
            g.save();
            g.globalAlpha = e;
            glass(c, px, y, pw, H, GOLD);
            g.textBaseline = "alphabetic";
            g.textAlign = "left";
            g.font = `700 ${18 * u}px ${font.mono}`;
            g.fillStyle = GOLD;
            g.fillText("WIND SPEED, MPH", px + 26 * u, y + 40 * u);
            const bx = px + 26 * u, bw = pw - 52 * u, by = y + 66 * u, cells = bands.slice(1), ramp = g.createLinearGradient(bx, 0, bx + bw, 0);
            cells.forEach((b, i) => ramp.addColorStop(i / (cells.length - 1), b.color));
            g.shadowColor = alpha(cells[2].color, 0.8);
            g.shadowBlur = 18 * u;
            g.fillStyle = ramp;
            g.beginPath();
            g.roundRect(bx, by, bw, 26 * u, 13 * u);
            g.fill();
            g.shadowBlur = 0;
            // Light runs along the key at the speed it stands for.
            g.save();
            g.clip();
            for (let i = 0; i < 26; i++) { const p = (i / 26 + t * 0.16) % 1; g.fillStyle = `rgba(255,255,255,${0.5 * Math.sin(p * 3.14)})`; g.fillRect(bx + p * bw, by, 16 * u, 26 * u); }
            g.restore();
            g.font = `800 ${28 * u}px ${font.display}`;
            g.fillStyle = "#fff";
            cells.forEach((b, i) => { g.textAlign = i === 0 ? "left" : i === cells.length - 1 ? "right" : "center"; g.fillText(`${mph(b.from)}${i === cells.length - 1 ? "+" : ""}`, bx + (i / (cells.length - 1)) * bw, by + 60 * u); });
            g.restore();
          },
        });
      },
    };
  },
};
