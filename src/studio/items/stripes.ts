/** Warming Stripes (video): every year since 1895 at one place. The stripes sweep in as a wall of light, stand up in 3D as years above and below average, then gather into decades. */
import { GOLD, TEXT, clamp, ease, halo, smooth } from "../broadcast";
import { getJson } from "../fetch";
import { stepsOf } from "../maps/palettes";
import { loadKit, placeOf, plateFilm, tile } from "../painted";
import { Layers, glow } from "../sky/art";
import { mix } from "../sky/kit";
import { mapLayout } from "../stage";
import { space } from "./earthday";
import type { Studio } from "./types";

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, sign = (v: number, d = 1) => `${v > 0.04 ? "+" : v < -0.04 ? "-" : ""}${Math.abs(v).toFixed(d)}°`;

export const stripes: Studio = {
  area: "place",
  mapless: true,
  seconds: { choices: [15, 20, 28], value: 20 },
  options: [
    { key: "base", label: "Compared with", kind: "choice", choices: [{ value: "1971", label: "1971 to 2000" }, { value: "1901", label: "1901 to 2000" }, { value: "1991", label: "1991 to 2020" }], value: "1971" },
    { key: "line", label: "Ten-year trend line", kind: "toggle", value: true },
    { key: "decades", label: "Finish with decades", kind: "toggle", value: true },
  ],
  async gather(ask, progress) {
    progress("Reading every year since 1895", 0.3);
    const spot = await placeOf(ask.selection), end = new Date().getFullYear() - (new Date().getMonth() === 0 ? 1 : 0), q = encodeURIComponent(JSON.stringify({ loc: `${spot.lon.toFixed(3)},${spot.lat.toFixed(3)}`, grid: "21", sdate: "1895", edate: String(end), elems: [{ name: "yly_avgt" }] }));
    const [kit, got] = await Promise.all([loadKit(), getJson<{ data?: [string, number][] }>(`https://data.rcc-acis.org/GridData?params=${q}`, "The climate record", 1440)]);
    const rows = (got.data ?? []).filter(([, t]) => t > -90).map(([y, t]) => ({ y: Number(y), t }));
    if (rows.length < 60) throw new Error("The yearly record only covers the lower 48 states. Pick a place there.");
    const b0 = Number(ask.values.base), b1 = b0 === 1991 ? 2020 : 2000, base = mean(rows.filter((r) => r.y >= b0 && r.y <= b1).map((r) => r.t)), dev = rows.map((r) => r.t - base), n = rows.length, first = rows[0].y, last = rows[n - 1].y;
    const spread = Math.max(1.6, 2.4 * Math.sqrt(mean(dev.map((d) => d * d)))), colors = stepsOf("stripes", ask.colors).map((s) => s.color);
    const colorOf = (d: number) => { const p = clamp((d / spread + 1) / 2) * (colors.length - 1), i = Math.min(colors.length - 2, Math.floor(p)); return mix(colors[i], colors[i + 1], p - i); };
    const cold = dev.indexOf(Math.min(...dev)), hot = dev.indexOf(Math.max(...dev)), trend = dev.map((_, i) => mean(dev.slice(Math.max(0, i - 9), i + 1))), late = mean(dev.slice(-10)), early = mean(dev.slice(0, 30));
    const decades = [...new Set(rows.map((r) => Math.floor(r.y / 10) * 10))].map((d) => { const at = rows.map((r, i) => [r.y, i]).filter(([y]) => Math.floor(y / 10) * 10 === d).map(([, i]) => i); return { d, from: at[0], to: at[at.length - 1], v: mean(at.map((i) => dev[i])), count: at.length }; });
    const decadeOf = rows.map((r) => decades.find((d) => d.d === Math.floor(r.y / 10) * 10)!), layout = mapLayout(ask.ratio, 176);
    return {
      title: `${spot.name} Warming Stripes`,
      sub: `Every year from ${first} to ${last}. Blue ran cooler than the ${b0} to ${b1} average, red ran warmer.`,
      notes: [last < new Date().getFullYear() - 1 ? `The newest finished year in the record is ${last}.` : ""].filter(Boolean),
      film(o) {
        const peak = Math.max(...decades.map((d) => Math.abs(d.v))) * 1.25, Lr = new Layers(), S = layout.stage, D = o.seconds, withDec = Boolean(ask.values.decades), T = { fill: 0.6, filled: D * 0.4, rise: D * 0.46, risen: D * 0.46 + 2.2, dec: withDec ? D * 0.76 : 1e9 }, tint = rows.map((_, i) => colorOf(dev[i]));
        return plateFilm({
          ...o, kit, layout, kick: `Climate · ${n} years`, source: `PRISM yearly average temperature, ${first} to ${last}`, credit: "Data: PRISM Climate Group and NOAA Regional Climate Centers",
          paint(c, h, t) {
            const { g, u, font } = c, up = smooth((t - T.rise) / (T.risen - T.rise)), dec = smooth((t - T.dec) / 1.6), fill = smooth((t - T.fill) / (T.filled - T.fill)) * n, now = Math.min(n - 1, Math.max(0, Math.floor(fill)));
            space(h, Lr);
            const avg = fill < n ? dev[now] : late;
            glow(g, 540 * u, (S.y + S.h * 0.5) * u, 720 * u, colorOf(avg), 0.24, 0.62);

            // A camera that starts square on and swings around as the years stand up.
            const yaw = -0.56 * up + 0.42 * up * smooth((t - T.risen) / Math.max(1, D - T.risen)), pitch = 0.3 * up, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), far = 4.4, zoom = (S.w / 2) * (1.02 - 0.05 * up) * far;
            const P = (x: number, y: number, z: number): [number, number, number] => { const a = x * cy + z * sy, b = -x * sy + z * cy, v = y * cp + b * sp, d = far - (b * cp - y * sp); return [(540 + (a * zoom) / d) * u, (S.y + S.h * (0.5 + 0.03 * up) - (v * zoom) / d) * u, d]; };
            const wall = (S.h / S.w) * 0.94, top = (0.7 + 0.2 * dec) * wall, tall = (d: number) => (d / (spread + (peak - spread) * dec)) * top, w = 2 / n, deep = (0.2 + 0.1 * dec) * up;
            // The average, as a floor of light.
            if (up > 0) {
              g.save();
              g.globalAlpha = up;
              const f = [P(-1.06, 0, -0.34), P(1.06, 0, -0.34), P(1.06, 0, 0.34), P(-1.06, 0, 0.34)];
              g.beginPath();
              f.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
              g.closePath();
              g.fillStyle = "rgba(140,170,255,0.1)";
              g.strokeStyle = "rgba(190,210,255,0.55)";
              g.lineWidth = 1.6 * u;
              g.fill();
              g.stroke();
              g.restore();
            }
            const face = (pts: [number, number, number][], color: string | CanvasGradient) => { g.fillStyle = color; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
            const bars = rows.map((_, i) => {
              const d = decadeOf[i], v = dev[i] + (d.v - dev[i]) * dec, wave = clamp(up * 1.7 - (i / n) * 0.7), rise = wave * wave * (3 - 2 * wave), hi = wall + ((v > 0 ? tall(v) : 0) - wall) * rise, lo = -wall + ((v < 0 ? tall(v) : 0) + wall) * rise, gap = w * (0.12 * rise * (1 - dec));
              const x0 = -1 + i * w + gap / 2 + (dec && i === d.from ? w * 0.7 * dec : 0), x1 = -1 + (i + 1) * w - gap / 2 - (dec && i === d.to ? w * 0.7 * dec : 0);
              return { i, x0, x1, lo: Math.min(lo, hi - 0.004), hi, color: dec ? mix(tint[i], colorOf(d.v), dec) : tint[i] };
            });
            // Once a decade has gathered, its years are drawn as one solid block.
            const blocks = dec > 0.97 ? decades.map((d) => ({ ...bars[d.from], x1: bars[d.to].x1, i: d.from })) : bars, order = yaw < 0 ? blocks : [...blocks].reverse();
            g.save();
            g.lineJoin = "round";
            for (const b of order) {
              if (b.i > fill) continue;
              const { x0, x1, lo, hi } = b, z = deep / 2, age = fill - b.i, a = P(x0, hi, z), e = P(x1, hi, z), f = P(x1, lo, z), q = P(x0, lo, z);
              if (deep > 0.002) {
                const side = yaw < 0 ? x1 : x0;
                face([P(side, hi, z), P(side, hi, -z), P(side, lo, -z), P(side, lo, z)], mix(b.color, "#04060e", 0.5));
                face([a, e, P(x1, hi, -z), P(x0, hi, -z)], mix(b.color, "#ffffff", 0.42));
              }
              const shade = g.createLinearGradient(0, a[1], 0, q[1]);
              shade.addColorStop(0, mix(b.color, "#ffffff", 0.26));
              shade.addColorStop(0.45, b.color);
              shade.addColorStop(1, mix(b.color, "#04060e", 0.3));
              // A hair of overlap closes the seams between stripes on the flat wall.
              face([[a[0] - 0.4 * (1 - up), a[1], 0], [e[0] + 0.7 * (1 - up), e[1], 0], [f[0] + 0.7 * (1 - up), f[1], 0], [q[0] - 0.4 * (1 - up), q[1], 0]], shade);
              if (age < 7 && fill < n) face([a, e, f, q], `rgba(255,255,255,${0.75 * (1 - age / 7)})`);
            }
            g.restore();
            // Light drifts across the finished wall.
            if (up < 1) {
              const lx = (((t * 0.17) % 1.5) - 0.25) * S.w + S.x, m = g.createLinearGradient((lx - 130) * u, 0, (lx + 130) * u, 0), edge = (S.x + (S.w * Math.min(n, fill)) / n) * u;
              m.addColorStop(0, "rgba(255,255,255,0)");
              m.addColorStop(0.5, `rgba(255,255,255,${0.16 * (1 - up)})`);
              m.addColorStop(1, "rgba(255,255,255,0)");
              const [, y0] = P(0, wall, 0), [, y1] = P(0, -wall, 0);
              g.fillStyle = m;
              g.fillRect(S.x * u, y0, Math.max(0, edge - S.x * u), y1 - y0);
              if (fill > 0 && fill < n) {
                g.save();
                g.shadowColor = "#ffffff";
                g.shadowBlur = 40 * u;
                g.fillStyle = "#ffffff";
                g.fillRect(edge - 2 * u, y0 - 12 * u, 4 * u, y1 - y0 + 24 * u);
                g.restore();
                const x = Math.min(930 * u, Math.max(150 * u, edge));
                g.textAlign = "center";
                halo(c, String(rows[now].y), x, (y0 + y1) / 2 + 20 * u, { font: `800 ${118 * u}px ${font.display}`, color: "#fff", glow: tint[now], width: 14 });
                halo(c, sign(dev[now]), x, (y0 + y1) / 2 + 78 * u, { font: `800 ${54 * u}px ${font.display}`, color: mix(tint[now], "#ffffff", 0.5), glow: tint[now], width: 10 });
              }
            }
            // The ten-year trend rides over the bars.
            const line = ask.values.line ? smooth((t - T.risen + 0.2) / 2) * (1 - dec) : 0;
            if (line > 0) {
              const pts = trend.slice(0, Math.max(2, Math.ceil(line * n))).map((v, i) => P(-1 + (i + 0.5) * w, tall(v), deep / 2 + 0.01));
              g.save();
              g.lineJoin = g.lineCap = "round";
              g.globalAlpha = 1 - dec;
              for (const [wd, col] of [[13, "rgba(4,6,14,0.75)"], [6, "#ffffff"]] as const) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineWidth = wd * u; g.strokeStyle = col; g.shadowColor = wd > 8 ? "transparent" : "#ffffff"; g.shadowBlur = wd > 8 ? 0 : 18 * u; g.stroke(); }
              g.restore();
            }
            const name = (i: number, words: string, at: number, below: boolean) => {
              const k = ease((t - at) / 0.6) * (1 - dec);
              if (k <= 0) return;
              const b = bars[i], [x, y] = P((b.x0 + b.x1) / 2, below ? b.lo : b.hi, deep / 2), d = below ? 1 : -1, px = Math.min(960 * u, Math.max(120 * u, x));
              g.save();
              g.globalAlpha = k;
              g.textAlign = "center";
              g.strokeStyle = "rgba(255,255,255,0.8)";
              g.lineWidth = 2 * u;
              g.beginPath();
              g.moveTo(x, y + d * 6 * u); g.lineTo(x, y + d * 34 * u);
              g.stroke();
              halo(c, String(rows[i].y), px, y + (below ? 84 : -72) * u, { font: `800 ${56 * u}px ${font.display}`, color: "#fff", glow: tint[i], width: 9 });
              halo(c, `${words}, ${rows[i].t.toFixed(1)}°`.toUpperCase(), px, y + (below ? 112 : -46) * u, { font: `700 ${19 * u}px ${font.mono}`, color: mix(tint[i], "#ffffff", 0.55), width: 6 });
              g.restore();
            };
            name(hot, "Warmest year", T.risen + 0.2, false);
            name(cold, "Coolest year", T.risen + 0.6, true);
            if (dec > 0) decades.forEach((d, i) => {
              const k = ease((t - T.dec - 0.9 - i * 0.07) / 0.5);
              if (k <= 0) return;
              const b = bars[d.from], e = bars[d.to], [x, y] = P((b.x0 + e.x1) / 2, d.v >= 0 ? b.hi : b.lo, deep / 2), low = d.v < 0, newest = i === decades.length - 1;
              g.save();
              g.globalAlpha = k;
              g.textAlign = "center";
              halo(c, sign(d.v), x, y + (low ? 42 : -18) * u, { font: `800 ${(newest ? 56 : 36) * u}px ${font.display}`, color: "#fff", glow: colorOf(d.v), width: 7 });
              const [, fy] = P((b.x0 + e.x1) / 2, 0, deep / 2);
              halo(c, `'${String(d.d).slice(2)}s`, x, fy + (low ? -14 : 32) * u, { font: `700 ${21 * u}px ${font.mono}`, color: TEXT, width: 5 });
              g.restore();
            });

            const y = layout.panel * u, H = layout.panelH * u, gap = 14 * u, tw = (1000 * u - gap * 2) / 3, x = 40 * u, done = fill >= n;
            tile(c, x, y, tw, H, t - 0.6, done ? { k: `${last - 9} to ${last}`, v: sign(late), sub: `against the ${b0} to ${b1} average`, color: colorOf(late) } : { k: `The year ${rows[now].y}`, v: `${rows[now].t.toFixed(1)}°`, sub: "average, day and night", color: tint[now] }, 74);
            const warm = rows.filter((r, i) => i <= now && dev[i] > 0).length;
            tile(c, x + tw + gap, y, tw, H, t - 0.75, { k: "Warmer than average", v: String(warm), sub: `of ${now + 1} years`, color: colors[colors.length - 2] }, 74);
            tile(c, x + (tw + gap) * 2, y, tw, H, t - 0.9, { k: "Since the first 30 years", v: sign(late - early), sub: "change to the last ten", color: GOLD }, 74);
          },
        });
      },
    };
  },
};
