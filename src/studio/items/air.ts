/** The Atmosphere in Slices 3D (video): one moment of the forecast at five heights, as slabs of glass cut in the shape of the country, set down one by one from the ground to the jet stream. */
import { GOLD, TEXT, clamp, ease, halo, panel as glass, smooth, alpha } from "../broadcast";
import { getJson } from "../fetch";
import { stepsOf, type PaletteId } from "../maps/palettes";
import { loadKit, plateFilm } from "../painted";
import { loadCities, loadStates } from "../places";
import { milesApart } from "../scans";
import { Slabs, WINDOW, uvOf, type Slab } from "../slabs";
import { Layers, glow } from "../sky/art";
import { mix, rng } from "../sky/kit";
import { mapLayout } from "../stage";
import { space } from "./earthday";
import type { Studio } from "./types";

const BASE = process.env.NEXT_PUBLIC_DATA_URL || "https://raw.githubusercontent.com/JeremyJ614/Command/data/wind";
type Meta = { run: string; cols: number; rows: number; frames: { f: number; valid: string }[] };
type Level = { id: PaletteId; name: string; feet: string; tall: string; line: string; from: number; to: number; ends: [string, string]; relief: [number, number, number]; tint: string };
const LEVELS: Level[] = [
  { id: "airrain", name: "The Ground", feet: "At the surface", tall: "SURFACE", line: "Rain, snow and storms. Everything above decides what falls here.", from: 10, to: 60, ends: ["Light", "Heavy"], relief: [10, 60, 0.13], tint: "#5fd38a" },
  { id: "airwarm", name: "Warm and Cold Air", feet: "About 5,000 feet up", tall: "5,000 FT", line: "Where the colors crowd together, a front is on the move.", from: -10, to: 80, ends: ["Cold", "Warm"], relief: [-10, 80, 0.16], tint: "#ff8a5c" },
  { id: "airdamp", name: "Moisture", feet: "About 10,000 feet up", tall: "10,000 FT", line: "Damp air here means clouds. Dry air clears the sky.", from: 0, to: 100, ends: ["Dry", "Damp"], relief: [20, 100, 0.1], tint: "#3ed6b4" },
  { id: "airspin", name: "Spin", feet: "About 18,000 feet up", tall: "18,000 FT", line: "These swirls lift the air ahead of them and steer the storms.", from: 8, to: 34, ends: ["Calm", "Spinning"], relief: [10, 36, 0.24], tint: "#c98bff" },
  { id: "jet", name: "The Jet Stream", feet: "About 34,000 feet up", tall: "34,000 FT", line: "The river of wind that drives it all.", from: 30, to: 170, ends: ["30 mph", "170 mph"], relief: [40, 180, 0.24], tint: "#4fc3ff" },
];

export const air: Studio = {
  area: "none",
  mapless: true,
  seconds: { choices: [22, 30, 40], value: 30 },
  options: [
    { key: "ahead", label: "Forecast for", kind: "choice", choices: [{ value: "6", label: "Next few hours" }, { value: "12", label: "12 hours ahead" }, { value: "24", label: "Tomorrow" }, { value: "48", label: "2 days ahead" }, { value: "66", label: "3 days ahead" }], value: "12" },
    { key: "relief", label: "Height of the shapes", kind: "range", min: 0, max: 2, step: 0.1, value: 1 },
    { key: "flow", label: "Wind running in the jet stream", kind: "toggle", value: true },
  ],
  async gather(ask, progress) {
    progress("Reading five heights of the air", 0.15);
    const [meta, states, cities, kit] = await Promise.all([getJson<Meta>(`${BASE}/air/meta.json`, "The upper-air forecast", 10), loadStates(), loadCities(), loadKit()]), want = Date.now() + Number(ask.values.ahead) * 3_600_000;
    const pick = meta.frames.reduce((a, b) => (Math.abs(Date.parse(b.valid) - want) < Math.abs(Date.parse(a.valid) - want) ? b : a)), when = Date.parse(pick.valid), { cols, rows } = meta;
    if (when < Date.now() - 7 * 3_600_000) throw new Error("The upper-air forecast is out of date. It rebuilds every six hours.");
    const pixels = async (letter: string) => {
      const r = await fetch(`${BASE}/air/${letter}${String(pick.f).padStart(3, "0")}.png?run=${encodeURIComponent(meta.run)}`);
      if (!r.ok) throw new Error("Part of the upper-air forecast didn't load. Try again.");
      const img = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }), g = new OffscreenCanvas(cols, rows).getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, cols, rows).data;
    };
    const [a, b] = await Promise.all([pixels("a"), pixels("b")]), n = cols * rows;
    progress("Cutting the glass", 0.6);
    const each = (f: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => f(i * 4)), U = each((i) => b[i + 1] - 128), V = each((i) => b[i + 2] - 128);
    const data = [each((i) => a[i] / 3), each((i) => (a[i + 1] / 2.5 - 50) * 1.8 + 32), each((i) => a[i + 2] / 2.5), each((i) => b[i] / 5), each((i) => Math.hypot(b[i + 1] - 128, b[i + 2] - 128) * 2.23694)];
    const soften = (q: Float32Array, times: number) => { for (let p = 0; p < times; p++) { const o = q.slice(); for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) { const i = y * cols + x; q[i] = (o[i] * 4 + o[i - 1] + o[i + 1] + o[i - cols] + o[i + cols]) / 8; } } };
    data.forEach((q, i) => soften(q, [1, 2, 3, 3, 2][i]));
    const read = (q: Float32Array, u: number, v: number) => { const x = clamp(u) * (cols - 1.001), y = clamp(v) * (rows - 1.001), i = Math.floor(x), j = Math.floor(y), p = x - i, s = y - j, k = j * cols + i; return (q[k] * (1 - p) + q[k + 1] * p) * (1 - s) + (q[k + cols] * (1 - p) + q[k + cols + 1] * p) * s; };
    const ramps = LEVELS.map((l) => stepsOf(l.id, ask.colors).map((s) => s.color)), fields = LEVELS.map((l, i) => {
      const W = 1120, H = 560, color = document.createElement("canvas"), g = color.getContext("2d")!, img = g.createImageData((color.width = W), (color.height = H)), rgb = ramps[i].map((c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16))), d = img.data;
      for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k += 4) { const v = read(data[i], (x + 0.5) / W, (y + 0.5) / H), p = clamp((v - l.from) / (l.to - l.from)) * (rgb.length - 1), j = Math.min(rgb.length - 2, Math.floor(p)), s = p - j; for (let c = 0; c < 3; c++) d[k + c] = rgb[j][c] + (rgb[j + 1][c] - rgb[j][c]) * s; d[k + 3] = 255 * (i === 0 ? smooth((v - 8) / 7) : i === 3 ? 0.35 + 0.65 * smooth((v - 9) / 7) : i === 4 ? 0.25 + 0.75 * smooth((v - 35) / 40) : 1); }
      g.putImageData(img, 0, 0);
      return { color, height: Uint8Array.from(data[i], (v) => 255 * clamp((v - l.relief[0]) / (l.relief[1] - l.relief[0]))), cols, rows };
    });
    const big = cities.filter((c) => c[1].length === 2 && !["MX", "AK", "HI"].includes(c[1])).slice(0, 60).map((c) => ({ name: c[0].replace(/^New York City$/, "New York"), lon: c[2], lat: c[3], uv: uvOf(c[2], c[3]) })), best = (i: number, dir: 1 | -1) => big.map((c) => ({ c, v: read(data[i], ...c.uv) })).reduce((m, x) => ((x.v - m.v) * dir > 0 ? x : m));
    const slabs0 = new Slabs(states, fields), peak = (i: number) => { let top = -1, at: [number, number] = [0, 0]; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const v = data[i][y * cols + x]; if (v > top && slabs0.inside(x / cols, y / rows)) { top = v; at = [WINDOW.w + (x / (cols - 1)) * 70, WINDOW.n - (y / (rows - 1)) * 35]; } } const near = big.reduce((m, c) => (milesApart(at[1], at[0], c.lat, c.lon) < milesApart(at[1], at[0], m.lat, m.lon) ? c : m)); return { v: top, near: near.name }; };
    const wet = big.slice(0, 40).filter((c) => read(data[0], ...c.uv) >= 15), hot = best(1, 1), cold = best(1, -1), damp = best(2, 1), spin = peak(3), jet = peak(4);
    slabs0.dispose();
    const facts: [string, string][] = [wet.length ? [`${wet.length} of 40`, `big cities under rain or snow, ${wet[0].name} among them`] : ["Dry", "at all 40 of the biggest cities"], [`${Math.round(cold.v)}° to ${Math.round(hot.v)}°`, `${cold.c.name} to ${hot.c.name}, up there`], [`${Math.round(damp.v)}%`, `humidity over ${damp.c.name}`], [spin.near, "is nearest the strongest swirl"], [`${Math.round(jet.v)} mph`, `peak wind, nearest ${jet.near}`]];
    // The jet's own streams.
    const r = rng(12), flow: { pts: Float32Array; n: number; phase: number; fast: number }[] = [];
    for (let tries = 0; ask.values.flow && flow.length < 210 && tries < 6000; tries++) {
      let lon = -126 + r() * 60, lat = 24 + r() * 26;
      const s0 = read(data[4], ...uvOf(lon, lat));
      if (s0 < 45 || r() > (s0 / jet.v) ** 1.5) continue;
      const pts = new Float32Array(84);
      let k = 0;
      for (; k < 42; k++) { const [u, v] = uvOf(lon, lat); if (!slabs0.inside(u, v)) { if (k) break; k = 0; break; } pts[k * 2] = u; pts[k * 2 + 1] = v; lon += (read(U, u, v) * 0.0072) / Math.cos(lat * 0.01745); lat += read(V, u, v) * 0.0072; }
      if (k > 9) flow.push({ pts, n: k, phase: r(), fast: s0 });
    }
    const layout = mapLayout(ask.ratio, 262), says = new Date(when).toLocaleString("en-US", { weekday: "long", hour: "numeric" });
    return {
      title: "The Atmosphere in Slices",
      sub: `Five heights of the same moment, ${says}, from the ground to the jet stream`,
      notes: [],
      film(o) {
        const scene = new Slabs(states, fields), sky = new Layers(), stage = layout.stage, D = o.seconds, cake = 3.2, end = 4.6, step = (D - cake - end) / 5, last = D - end, tint = LEVELS.map((l) => [1, 3, 5].map((i) => parseInt(l.tint.slice(i, i + 2), 16) / 255) as [number, number, number]), up = Number(ask.values.relief);
        scene.resize(o.width, o.height);
        return plateFilm({
          ...o, kit, layout, kick: "Inside the atmosphere · 3D", source: `NOAA GFS forecast · ${new Date(meta.run).toLocaleString("en-US", { weekday: "short", hour: "numeric" })} run`, credit: "Heights are not to scale",
          dispose: () => scene.dispose(),
          paint(c, h, t) {
            const { g, u, font } = c, all = smooth((t - last) / 1.5), act = t < cake ? -1 : Math.min(4, Math.floor((t - cake) / step)), climb = LEVELS.reduce((s, _, i) => s + (i ? smooth((t - (cake + i * step) + 0.5) / 1.2) : 0), 0), apart = 0.36 - 0.13 * all;
            space(h, sky);
            const glowing = act < 0 ? GOLD : all > 0.5 ? "#4fc3ff" : LEVELS[act].tint;
            glow(g, 540 * u, (stage.y + stage.h * 0.55) * u, 700 * u, glowing, 0.2, 0.6);
            const slabs: Slab[] = LEVELS.map((l, i) => {
              const mine = cake + i * step, lift = i ? smooth((t - cake + 0.55 - (4 - i) * 0.09) / 0.9) : 0, down = i ? ease((t - mine + 0.55) / 1.05) : 1, y = i * 0.115 * (1 - lift) + (i * apart + (1 - down) * 2.4) * lift, on = act === i || act < 0 ? 1 : 0, was = act - 1 === i ? 1 - smooth((t - cake - act * step + 0.1) / 0.6) : 0;
              return { y, a: ease((t - 0.2 - i * 0.16) / 0.6) * (1 - lift * (1 - smooth((t - mine + 0.55) / 0.5))), lit: Math.max(on, was, all), tint: tint[i], relief: l.relief[2] * up * (act < 0 ? 0.4 : 1) };
            });
            const turn = 0.36 - 0.72 * (t / D) + 0.03 * Math.sin(t * 0.6), pitch = 0.62 - 0.12 * all + 0.06 * Math.sin(t * 0.33);
            const focus = act < 0 ? 0.23 : climb * apart * (1 - all) + 2 * apart * all - 0.06 * (1 - all), size = (act < 0 ? 960 : 1010 - 260 * all) * (0.9 + 0.1 * ease(t / 2)) * u;
            scene.render({ x: (540 - 120 * all) * u, y: (stage.y + stage.h * (0.5 + 0.04 * (1 - all))) * u, size, turn, pitch, ty: focus, time: t }, slabs);
            g.save();
            g.beginPath();
            g.rect(0, stage.y * u - 12 * u, 1080 * u, (stage.h + 30) * u);
            g.clip();
            g.drawImage(scene.canvas, 0, 0);
            const top = slabs[4], windy = top.a * top.lit * smooth((t - cake - 4 * step - 0.2) / 0.8);
            if (windy > 0.02) {
              const bits = [new Path2D(), new Path2D(), new Path2D()], L4 = LEVELS[4].relief;
              for (const s of flow) { const tail = 11, run = s.n + tail, head = (t * (9 + s.fast * 0.1) + s.phase * run) % run, from = Math.max(0, Math.floor(head - tail)), to = Math.min(s.n - 1, Math.floor(head)); let px = 0, py = 0; for (let q = from; q <= to; q++) { const uu = s.pts[q * 2], vv = s.pts[q * 2 + 1], [x, y] = scene.project(uu, vv, top.y + 0.015 + top.relief * clamp((read(data[4], uu, vv) - L4[0]) / (L4[1] - L4[0]))); if (q > from) { const k = bits[Math.min(2, Math.max(0, Math.floor(((q - (head - tail)) / tail) * 3)))]; k.moveTo(px, py); k.lineTo(x, y); } px = x; py = y; } }
              g.save();
              g.globalCompositeOperation = "lighter";
              g.lineCap = "round";
              bits.forEach((k, q) => { g.strokeStyle = `rgba(235,250,255,${[0.16, 0.42, 0.85][q] * windy})`; g.lineWidth = (1.5 + q * 0.9) * u; g.stroke(k); });
              g.restore();
            }
            // Every height gets its name once they all hang together.
            LEVELS.forEach((l, i) => {
              const k = all * ease((t - last - 0.7 - i * 0.14) / 0.5);
              if (k <= 0) return;
              const [x, y] = scene.project(...uvOf(-81.5, 31.5), slabs[i].y), X = 1040 * u;
              g.save();
              g.globalAlpha = k;
              g.strokeStyle = alpha(l.tint, 0.9);
              g.lineWidth = 2 * u;
              g.font = `800 ${27 * u}px ${font.display}`;
              const edge = X - g.measureText(l.name.replace("The ", "")).width - 16 * u;
              if (edge > x) { g.beginPath(); g.moveTo(x, y); g.lineTo(edge, y); g.stroke(); }
              g.beginPath(); g.arc(x, y, 5 * u, 0, 7); g.fillStyle = "#fff"; g.fill();
              halo(c, l.name.replace("The ", ""), X, y - 2 * u, { align: "right", font: `800 ${27 * u}px ${font.display}`, color: "#fff", glow: l.tint, width: 7 });
              halo(c, l.tall, X, y + 20 * u, { align: "right", font: `700 ${16 * u}px ${font.mono}`, color: mix(l.tint, "#ffffff", 0.4), width: 5 });
              g.restore();
            });
            g.restore();

            const x = 40 * u, y = layout.panel * u, w = 1000 * u, H = layout.panelH * u, k0 = ease((t - 0.6) / 0.7), i = Math.max(0, act), l = LEVELS[i], inn = act < 0 || all > 0.4 ? 0 : ease((t - cake - act * step - 0.05) / 0.6);
            g.save();
            g.globalAlpha = k0;
            glass(c, x, y, w, H, act < 0 || all > 0.4 ? GOLD : l.tint);
            g.textBaseline = "alphabetic";
            if (act < 0 || all > 0.4) {
              const e = act < 0 ? 1 : ease((t - last - 0.6) / 0.6);
              g.globalAlpha = k0 * e;
              g.textAlign = "left";
              const words: [string, string][] = act < 0 ? LEVELS.map((v) => [v.tall, v.name.replace("The ", "")]) : LEVELS.map((v, j) => [v.name.replace("The ", ""), facts[j][0]]), cw = (w - 40 * u) / 5;
              words.forEach(([m, v], j) => {
                const q = ease((t - (act < 0 ? 0.8 : last + 0.7) - j * 0.1) / 0.5), cx = x + 20 * u + cw * (j + 0.5);
                g.globalAlpha = k0 * q;
                g.textAlign = "center";
                g.fillStyle = LEVELS[j].tint; g.shadowColor = LEVELS[j].tint; g.shadowBlur = 18 * u;
                g.beginPath(); g.arc(cx, y + 56 * u, 11 * u, 0, 7); g.fill(); g.shadowBlur = 0;
                g.font = `700 ${15 * u}px ${font.mono}`; g.fillStyle = mix(LEVELS[j].tint, "#ffffff", 0.4); g.fillText(m.toUpperCase(), cx, y + 104 * u, cw - 10 * u);
                let s = 40; do g.font = `800 ${s * u}px ${font.display}`; while (g.measureText(v).width > cw - 16 * u && s-- > 18);
                g.fillStyle = "#fff"; g.fillText(v, cx, y + 156 * u);
              });
              g.globalAlpha = k0 * e;
              g.textAlign = "center"; g.font = `500 ${25 * u}px ${font.body}`; g.fillStyle = TEXT;
              g.fillText(act < 0 ? "The same moment, five heights apart. Here is how they fit together." : `All of it at once, ${says}.`, x + w / 2, y + 220 * u);
            } else {
              g.globalAlpha = k0 * inn;
              g.translate((1 - inn) * 50 * u, 0);
              g.textAlign = "left";
              g.font = `700 ${19 * u}px ${font.mono}`; g.fillStyle = l.tint; g.fillText(l.feet.toUpperCase(), x + 30 * u, y + 46 * u);
              halo(c, l.name, x + 30 * u, y + 112 * u, { align: "left", font: `800 ${66 * u}px ${font.display}`, color: "#fff", glow: l.tint, width: 4 });
              g.font = `500 ${25 * u}px ${font.body}`; g.fillStyle = TEXT; g.fillText(l.line, x + 30 * u, y + 160 * u, w * 0.6);
              let s = 74; do g.font = `800 ${s * u}px ${font.display}`; while (g.measureText(facts[i][0]).width > w * 0.36 && s-- > 30);
              halo(c, facts[i][0], x + w - 30 * u, y + 108 * u, { align: "right", font: `800 ${s * u}px ${font.display}`, color: "#fff", glow: l.tint, width: 4 });
              g.textAlign = "right"; g.font = `500 ${22 * u}px ${font.body}`; g.fillStyle = mix(l.tint, "#ffffff", 0.6); g.fillText(facts[i][1], x + w - 30 * u, y + 158 * u, w * 0.36);
              const bx = x + 150 * u, bw = w - 300 * u, by = y + 208 * u, ramp = g.createLinearGradient(bx, 0, bx + bw, 0);
              ramps[i].forEach((q, j) => ramp.addColorStop(j / (ramps[i].length - 1), q));
              g.fillStyle = ramp; g.beginPath(); g.roundRect(bx, by, bw * inn, 16 * u, 8 * u); g.fill();
              g.font = `700 ${18 * u}px ${font.mono}`; g.fillStyle = TEXT; g.textAlign = "right"; g.fillText(l.ends[0], bx - 14 * u, by + 14 * u); g.textAlign = "left"; g.fillText(l.ends[1], bx + bw + 14 * u, by + 14 * u);
            }
            g.restore();
          },
        });
      },
    };
  },
};
