/** Earth in 24 Hours (video): the planet through one real day, hour by hour from GOES, with city lights at night and every storm's lightning. */
import { GOLD, TEXT, ease, panel as glass, smooth } from "../broadcast";
import { Globe, loadGround, satFrame, subsolar, worldClouds, type SatFrame } from "../globe";
import { stepsOf } from "../maps/palettes";
import { loadKit, plateFilm } from "../painted";
import { sharedJson } from "../shared";
import { Layers, glow, lay, milkyWay, stars } from "../sky/art";
import { alpha, mix } from "../sky/kit";
import { mapLayout } from "../stage";
import type { Studio } from "./types";

const HOUR = 3_600_000;
type Bolts = { built: string; end: string; hours: number[][] };

export const earthDay: Studio = {
  area: "none",
  mapless: true,
  seconds: { choices: [15, 20, 30, 45], value: 20 },
  options: [
    { key: "step", label: "Satellite pictures", kind: "choice", choices: [{ value: "30", label: "Every 30 min (smoothest)" }, { value: "60", label: "Every hour" }, { value: "120", label: "Every 2 hours (quickest)" }], value: "60" },
    { key: "bolts", label: "Lightning", kind: "toggle", value: true },
    { key: "lights", label: "City lights", kind: "range", min: 0, max: 2, step: 0.1, value: 1 },
    { key: "turn", label: "Turn with the day", kind: "toggle", value: true },
  ],
  async gather(ask, progress) {
    progress("Loading the planet", 0.05);
    const [kit, ground, world, bolts] = await Promise.all([loadKit(), loadGround(), worldClouds(), sharedJson<Bolts>("earth24/earth.json", "The lightning record").catch(() => null)]);
    // The day ends on the last hour of the lightning record, or about an hour ago without it.
    const fresh = bolts && Date.now() - Date.parse(bolts.end) < 40 * HOUR, end = fresh ? Date.parse(bolts.end) : Math.floor((Date.now() - 1.5 * HOUR) / HOUR) * HOUR, start = end - 23 * HOUR;
    const step = Number(ask.values.step) * 60_000, times = Array.from({ length: Math.floor((23 * HOUR) / step) + 1 }, (_, i) => start + i * step);
    if (times[times.length - 1] < end) times.push(end);
    const frames: SatFrame[] = [];
    let next = 0, done = 0;
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let i = next++; i < times.length; i = next++) {
        frames[i] = await satFrame(times[i], ask.detail ? 14 : 10);
        progress(`Satellite picture ${++done} of ${times.length}`, 0.1 + 0.85 * (done / times.length));
      }
    }));
    const good = times.map((time, i) => ({ time, frame: frames[i] })).filter((x) => x.frame.east);
    if (good.length < 4) throw new Error("NASA's satellite pictures aren't answering right now. Try again in a few minutes.");
    // Each sampled flash gets its own moment inside its hour, the same in every render.
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, show = !!ask.values.bolts && !!fresh;
    const hours = show ? bolts.hours.slice(0, 24).map((h) => { const out: { lat: number; lon: number; at: number }[] = []; for (let i = 0; i + 1 < h.length; i += 2) out.push({ lat: h[i] / 10, lon: h[i + 1] / 10, at: rnd() }); return out.sort((a, b) => a.at - b.at); }) : [];
    const total = hours.reduce((s, h) => s + h.length, 0), day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric" });
    const layout = mapLayout(ask.ratio, 200), [bolt] = stepsOf("earthday", ask.colors).map((s) => s.color);
    return {
      title: "Earth in 24 Hours",
      sub: `${day(start)} to ${day(end)}, hour by hour from space`,
      notes: [good.length < times.length ? `${times.length - good.length} satellite pictures were missing, so those hours blend across.` : "", ask.values.bolts && !fresh ? "The lightning record isn't fresh, so lightning is left out." : ""].filter(Boolean),
      film(o) {
        const globe = new Globe(ground, world), L = new Layers(), S = layout.stage, k = o.width / 1080;
        const R = Math.min(500, S.h / 2 - 6), cy = S.y + S.h / 2, lead = 1.5, run = o.seconds - lead - 1.6, busiest = Math.max(1, ...hours.map((h) => h.length));
        return plateFilm({
          ...o, kit, layout, kick: "One day on our planet", source: "NOAA GOES East and West GeoColor, GLM lightning, NASA Black Marble", credit: "Satellite pictures: NASA GIBS and NOAA. Lightning is a sample of what GOES saw.",
          dispose: () => globe.dispose(),
          paint(c, h, t) {
            const { g, u, font } = c, q = Math.min(23, Math.max(0, ((t - lead) / run) * 23)), now = start + q * HOUR, come = ease(t / 2.2);
            space(h, L);
            globe.aim({ lon: ask.values.turn ? -66 - 44 * smooth(q / 23) + (1 - come) * 40 : -92 + (1 - come) * 40, lat: 14 + 9 * smooth(q / 23), x: 540 * u, y: cy * u, r: R * u * (0.72 + 0.28 * come) });
            let i = 0;
            while (i + 1 < good.length && good[i + 1].time <= now) i++;
            const a = good[i], b = good[Math.min(good.length - 1, i + 1)];
            g.drawImage(globe.draw(Math.round(1080 * k), Math.round(o.height), { sun: subsolar(now), a: a.frame, b: b.frame, mix: b === a ? 0 : (now - a.time) / (b.time - a.time), lights: Number(ask.values.lights) }), 0, 0, h.w, h.h);
            // Lightning: a white-hot point in a bloom, gone within the hour.
            let sofar = 0;
            const hr = Math.floor(q);
            g.save();
            g.globalCompositeOperation = "lighter";
            hours.forEach((list, j) => {
              if (j < hr) sofar += list.length;
              if (j !== hr && j !== hr - 1) return;
              for (const f of list) {
                const age = q - (j + f.at);
                if (age < 0) break;
                if (j === hr) sofar++;
                if (age > 0.7) continue;
                const p = globe.project(f.lon, f.lat);
                if (!p.front || p.face < 0.06) continue;
                const s = (1 - age / 0.7) ** 1.6;
                glow(g, p.x, p.y, (5 + 9 * s) * u, bolt, 0.55 * s);
                g.fillStyle = `rgba(255,255,255,${s})`;
                g.fillRect(p.x - 1.1 * u, p.y - 1.1 * u, 2.2 * u, 2.2 * u);
              }
            });
            g.restore();
            board();

            function board() {
              const x = 40 * u, y = layout.panel * u, w = 1000 * u, H = layout.panelH * u, e = ease((t - 0.8) / 0.8), left = 268 * u, right = show ? 250 * u : 0, d = new Date(now);
              g.save();
              g.globalAlpha = e;
              glass(c, x, y, w, H, GOLD);
              g.textBaseline = "alphabetic";
              g.textAlign = "left";
              g.font = `700 ${18 * u}px ${font.mono}`;
              g.fillStyle = GOLD;
              g.fillText(d.toLocaleDateString("en-US", { weekday: "long" }).toUpperCase(), x + 28 * u, y + 44 * u);
              g.font = `800 ${78 * u}px ${font.display}`;
              g.fillStyle = "#fff";
              g.fillText(d.toLocaleTimeString("en-US", { hour: "numeric" }), x + 28 * u, y + 120 * u, left - 40 * u);
              g.font = `500 ${19 * u}px ${font.body}`;
              g.fillStyle = alpha(TEXT, 0.78);
              g.fillText(`${d.toLocaleDateString("en-US", { month: "long", day: "numeric" })}, ${new Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(d).find((z) => z.type === "timeZoneName")?.value ?? ""}`, x + 28 * u, y + 158 * u);
              // The day as 24 bars: each hour's lightning, over a strip of day and night at home.
              const bx = x + left, bw = w - left - right - 24 * u, cw = bw / 24, base = y + H - 58 * u, top = y + 34 * u;
              for (let j = 0; j < 24; j++) {
                const lit = j <= q, n = show ? (hours[j]?.length ?? 0) / busiest : 0.12, bh = Math.max(5 * u, n * (base - top)) * (lit ? ease((q - j) / 0.8 + 0.1) : 1);
                g.fillStyle = lit ? mix(bolt, "#ffffff", 0.1) : "rgba(150,176,226,0.2)";
                g.beginPath();
                g.roundRect(bx + j * cw + cw * 0.16, base - bh, cw * 0.68, bh, 3 * u);
                g.fill();
              }
              const sun = g.createLinearGradient(bx, 0, bx + bw, 0);
              for (let j = 0; j <= 24; j++) { const [sl, sd] = subsolar(start + j * HOUR), up = Math.sin(39 * 0.01745) * Math.sin(sd * 0.01745) + Math.cos(39 * 0.01745) * Math.cos(sd * 0.01745) * Math.cos((-90 - sl) * 0.01745); sun.addColorStop(j / 24, mix("#16234f", "#ffd27a", smooth((up + 0.12) / 0.3))); }
              g.fillStyle = sun;
              g.beginPath();
              g.roundRect(bx, base + 12 * u, bw, 8 * u, 4 * u);
              g.fill();
              const px = bx + (Math.min(23.5, q + 0.5) / 24) * bw;
              glow(g, px, base + 16 * u, 22 * u, GOLD, 0.8);
              g.fillStyle = "#fff";
              g.beginPath();
              g.arc(px, base + 16 * u, 7 * u, 0, 7);
              g.fill();
              g.font = `500 ${16 * u}px ${font.body}`;
              g.fillStyle = alpha(TEXT, 0.7);
              g.fillText(show ? `Lightning by the hour${busiest >= 900 ? " (900 at most)" : ""}, day and night in the U.S.` : "Day and night over the U.S.", bx, y + H - 16 * u, bw);
              if (show) {
                g.textAlign = "right";
                g.font = `700 ${18 * u}px ${font.mono}`;
                g.fillStyle = mix(bolt, "#ffffff", 0.2);
                g.fillText("LIGHTNING", x + w - 28 * u, y + 44 * u);
                g.font = `800 ${70 * u}px ${font.display}`;
                g.fillStyle = "#fff";
                g.shadowColor = alpha(bolt, 0.9);
                g.shadowBlur = 18 * u;
                g.fillText(Math.min(total, sofar).toLocaleString("en-US"), x + w - 28 * u, y + 120 * u, right - 20 * u);
                g.shadowBlur = 0;
                g.font = `500 ${19 * u}px ${font.body}`;
                g.fillStyle = alpha(TEXT, 0.78);
                g.fillText("flashes sampled", x + w - 28 * u, y + 158 * u);
              }
              g.restore();
            }
          },
        });
      },
    };
  },
};

/** Deep space behind a globe: shared by every globe video. */
export function space(h: Parameters<typeof stars>[0], L: Layers) {
  lay(h, L.full(h, "space", "", (q) => {
    const s = q.createLinearGradient(0, 0, h.w, h.h);
    s.addColorStop(0, "#02040c");
    s.addColorStop(0.5, "#050a1c");
    s.addColorStop(1, "#02030a");
    q.fillStyle = s;
    q.fillRect(0, 0, h.w, h.h);
    milkyWay({ ...h, g: q }, new Layers(), { x: -h.w * 0.2, y: 0, w: h.w * 1.4, h: h.h }, 0.6);
  }));
  stars(h, { x: 0, y: 0, w: h.w, h: h.h }, 0.95, { n: 420, seed: 21, fade: 0.001 });
}
