/** Gulf Moisture Return (video): the forecast's humid air pouring north off the Gulf as a tide in 3D, its leading line glowing as it climbs, towns lighting up as it arrives, and the severe risk it feeds. */
import { GOLD, clamp, ease, halo, panel as glass, smooth, alpha } from "../broadcast";
import { fromBox, toBox } from "../geo";
import { onStage } from "../maps/build";
import { contour } from "../maps/dissolve";
import { mapFilm } from "../maps/film";
import { stepsOf } from "../maps/palettes";
import { DrapeScene, type Frame } from "../maps/scene";
import { loadModel } from "../model";
import { tile } from "../painted";
import { mix, rng } from "../sky/kit";
import { loadStage, mapLayout } from "../stage";
import type { Line } from "../scene3d";
import { outlookAreas } from "./spc";
import type { Studio } from "./types";

const WHERE: Record<string, string[]> = {
  central: ["TX", "OK", "KS", "MO", "AR", "LA", "MS", "TN", "KY", "IL", "IN", "AL"],
  south: ["TX", "LA", "MS", "AL", "FL", "GA", "AR", "TN", "SC", "OK"],
  east: ["TX", "OK", "KS", "NE", "IA", "MO", "AR", "LA", "MS", "AL", "GA", "FL", "SC", "NC", "TN", "KY", "VA", "WV", "OH", "IN", "IL", "MI", "WI", "PA"],
};
const RISKS = ["", "Marginal", "Slight", "Enhanced", "Moderate", "High"], LEVELS = [70, 65, 60, 55, 50, 45], FROM = 45, STEP = 5;
const say = (ms: number) => { const d = new Date(ms), h = d.getHours(); return `${d.toLocaleDateString("en-US", { weekday: "long" })} ${h < 5 ? "before dawn" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night"}`; };

export const gulf: Studio = {
  area: "none",
  seconds: { choices: [15, 20, 30], value: 20 },
  options: [
    { key: "where", label: "Area", kind: "choice", choices: [{ value: "central", label: "Plains and Midwest" }, { value: "south", label: "Gulf Coast and South" }, { value: "east", label: "Eastern half" }], value: "central" },
    { key: "span", label: "How far ahead", kind: "choice", choices: [{ value: "48", label: "2 days, sharp" }, { value: "72", label: "3 days" }, { value: "120", label: "5 days" }], value: "72" },
    { key: "line", label: "Leading line", kind: "choice", choices: [{ value: "auto", label: "Best for this forecast" }, ...LEVELS.slice(0, 5).map((v) => ({ value: String(v), label: `${v}° dew point` }))], value: "auto" },
    { key: "risk", label: "Severe risk from the SPC", kind: "toggle", value: true },
    { key: "flow", label: "Flowing air", kind: "toggle", value: true },
    { key: "lift", label: "Moisture height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const layout = mapLayout(ask.ratio, 262), span = Number(ask.values.span), sharp = span <= 48;
    const [stage, model, risks] = await Promise.all([
      loadStage({ selection: { kind: "states", states: WHERE[String(ask.values.where)] }, style: ask.style, layout, detail: ask.detail }, (l, p) => progress(l, p * 0.45)),
      loadModel(sharp ? "hrrr" : "gfs", span, sharp ? 6 : 3, (p) => progress("Reading the dew point forecast", 0.45 + p * 0.35)),
      ask.values.risk ? Promise.all([1, 2, 3].map((d) => outlookAreas(d, ask.colors).catch(() => null))) : Promise.resolve([]),
    ]);
    progress("Raising the moisture", 0.85);
    const { box, depth } = stage, C = 200, R = Math.round(C * depth), n = model.hours.length, colors = stepsOf("dew", ask.colors).map((s) => s.color), rgb = colors.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
    const spots = Array.from({ length: C * R }, (_, i) => fromBox(box, ((i % C) + 0.5) / C, (Math.floor(i / C) + 0.5) / R));
    const soft = (a: Float32Array) => { const b = new Float32Array(a.length); for (let p = 0; p < 2; p++) { for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) { const i = y * C + x; b[i] = (a[i] * 4 + a[x ? i - 1 : i] + a[x < C - 1 ? i + 1 : i] + a[y ? i - C : i] + a[y < R - 1 ? i + C : i]) / 8; } a.set(b); } return a; };
    const grids = model.hours.map((h) => soft(Float32Array.from(spots, ([lon, lat]) => model.dew(h, lon, lat)))), read = (a: Float32Array, u: number, v: number) => { const x = Math.min(C - 1.001, Math.max(0, u * C - 0.5)), y = Math.min(R - 1.001, Math.max(0, v * R - 0.5)), i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, k = j * C + i; return (a[k] * (1 - p) + a[k + 1] * p) * (1 - q) + (a[k + C] * (1 - p) + a[k + C + 1] * p) * q; };
    const tone = (v: number) => { const p = clamp((v - FROM) / STEP / (colors.length - 1)) * (colors.length - 1), i = Math.min(colors.length - 2, Math.floor(p)); return mix(colors[i], colors[i + 1], p - i); };

    // Towns on the map, well spaced, with the dew point each hour brings them.
    const f = stage.focus, fw = f[2] - f[0], fh = f[3] - f[1], towns: { name: string; lat: number; u: number; v: number; run: number[] }[] = [];
    for (const c of stage.cities) {
      const [u, v] = toBox(box, c[2], c[3]);
      if (towns.length >= 15) break;
      if (u < f[0] + fw * 0.03 || u > f[2] - fw * 0.03 || v < f[1] + fh * 0.02 || v > f[3] || towns.some((x) => Math.abs(x.u - u) < fw * 0.17 && Math.abs(x.v - v) < fh * 0.17)) continue;
      towns.push({ name: c[0], lat: c[3], u, v, run: grids.map((a) => read(a, u, v)) });
    }
    const north = (line: number, i: number) => towns.filter((x) => x.run[i] >= line).reduce<(typeof towns)[number] | null>((a, x) => (!a || x.lat > a.lat ? x : a), null), reachOf = (line: number) => Math.max(0, ...grids.map((_, i) => north(line, i)?.lat ?? 0));
    const chosen = String(ask.values.line), line = chosen === "auto" ? (LEVELS.find((l) => reachOf(l) > 34) ?? LEVELS.find((l) => reachOf(l) > 0) ?? 50) : Number(chosen);
    const cross = (run: number[]) => { if (run[0] >= line) return 0; for (let i = 1; i < run.length; i++) if (run[i] >= line) return i - 1 + (line - run[i - 1]) / (run[i] - run[i - 1]); return null; };
    const arrive = towns.map((x) => cross(x.run)), reached = towns.map((x, i) => ({ x, at: arrive[i] })).filter((r): r is { x: (typeof towns)[number]; at: number } => r.at !== null && r.at > 0).sort((a, b) => b.x.lat - a.x.lat), msAt = (p: number) => { const i = Math.min(n - 2, Math.floor(p)); return model.hours[i].ms + (model.hours[i + 1].ms - model.hours[i].ms) * (p - i); };
    const lead = reached[0], here = north(line, 0), cols = 240, rows = Math.round(cols * depth), PW = 420, PH = Math.round(PW * depth);
    const frames: Frame[] = grids.map((a) => {
      const color = document.createElement("canvas"), g = color.getContext("2d")!, height = new Uint8Array(cols * rows);
      color.width = PW;
      color.height = PH;
      const img = g.createImageData(PW, PH), d = img.data;
      for (let y = 0, k = 0; y < PH; y++) for (let x = 0; x < PW; x++, k += 4) {
        const v = read(a, (x + 0.5) / PW, (y + 0.5) / PH), p = clamp((v - FROM) / STEP / (rgb.length - 1)) * (rgb.length - 1), i = Math.min(rgb.length - 2, Math.floor(p)), s = p - i, band = 0.9 + 0.16 * (((v / STEP) % 1) + 1) % 1;
        for (let c = 0; c < 3; c++) d[k + c] = Math.min(255, (rgb[i][c] + (rgb[i + 1][c] - rgb[i][c]) * s) * band);
        d[k + 3] = 255 * 0.86 * smooth((v - (line - 13)) / 13);
      }
      g.putImageData(img, 0, 0);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const v = read(a, (x + 0.5) / cols, (y + 0.5) / rows); height[y * cols + x] = 255 * (0.42 * smooth((v - line + 6) / 8) + 0.58 * clamp((v - line) / 26)); }
      return { color, height };
    });
    // Streams of surface air for a few hours of the forecast; each fades into the next.
    const windy = model.hours.map((h, i) => ({ h, i })).filter((x) => x.h.wind), flows = ask.values.flow ? windy.map(({ h, i }, q) => {
      const r = rng(40 + q), list: { pts: Float32Array; n: number; phase: number }[] = [];
      for (let tries = 0; list.length < 230 && tries < 2600; tries++) {
        let u = f[0] - 0.12 + r() * (fw + 0.24), v = f[1] - 0.04 + r() * (fh + 0.3);
        if (u < 0 || u > 1 || v < 0 || v > 1 || read(grids[i], u, v) < line - 9) continue;
        const pts = new Float32Array(68);
        let k = 0;
        for (; k < 34; k++) { if (u < 0 || u > 1 || v < 0 || v > 1) break; pts[k * 2] = u; pts[k * 2 + 1] = v; const [lon, lat] = fromBox(box, u, v), [a, b] = model.wind(h, lon, lat); if (Math.hypot(a, b) < 1.2) break; const s = 0.024, [x2, y2] = toBox(box, lon + (a * s) / Math.cos(lat * 0.01745), lat + b * s); u = x2; v = y2; }
        if (k > 9) list.push({ pts, n: k, phase: r() });
      }
      return { at: i, list };
    }) : [];
    const day0 = (() => { const d = new Date(); if (d.getUTCHours() < 12) d.setUTCDate(d.getUTCDate() - 1); return d.setUTCHours(12, 0, 0, 0); })();
    const severe = risks.map((r, i) => (r && !r.old ? { from: day0 + i * 86_400_000, areas: r.areas.filter((a) => a.level >= 1).sort((a, b) => a.level - b.level).map((a) => ({ level: a.level, color: a.color, rings: a.polygons.map((p) => p[0].map(([x, y]) => toBox(box, x, y)) as Line) })) } : null)).filter((x) => x !== null).filter((x) => x.areas.length);
    return {
      title: "Gulf Moisture Return",
      sub: lead ? `${line}° dew points reach ${lead.x.name} by ${say(msAt(lead.at))}` : here ? `${line}° dew points hold from the Gulf to ${here.name}` : `${line}° dew points stay near the coast through ${say(model.hours[n - 1].ms).split(" ")[0]}`,
      notes: [ask.values.risk && risks.some((r) => !r) ? "Part of the severe outlook didn't answer, so some risk areas may be missing." : "", ask.values.risk && risks.every((r) => r) && !severe.length ? "The SPC has no severe risk above Level 0 in the next three days, so none is drawn." : ""].filter(Boolean),
      film(o) {
        const scene = new DrapeScene({ ...onStage(stage, ask.values), mask: new Uint8Array(stage.cols * stage.rows).fill(255), lift: 0.62 * Number(ask.values.lift), frames, heightCols: cols, heightRows: rows, edges: [] });
        const t0 = 2.8, t1 = o.seconds - 2, pos = (t: number) => clamp((t - t0) / (t1 - t0)) * (n - 1.001), blend = new Float32Array(C * R);
        return mapFilm({
          ...o, stage, scene, top: 99, pitch: 0.8, labels: 0, frame: pos, places: [],
          kick: `Moisture return · Next ${span / 24} days`, source: `NOAA ${model.name} dew points, ${model.run.toLocaleString("en-US", { weekday: "short", hour: "numeric" })} run${severe.length ? " · SPC outlook" : ""}`,
          over(c, t, at) {
            const { g, u, font } = c, p = pos(t), i = Math.min(n - 2, Math.floor(p)), k = p - i, ms = msAt(p), A = grids[i], B = grids[i + 1], inn = smooth((t - 1.6) / 1.4), S = layout.stage;
            g.save();
            g.beginPath();
            g.rect(0, 0, 1080 * u, (S.y + S.h + 14) * u);
            g.clip();
            for (let q = 0; q < blend.length; q++) blend[q] = A[q] + (B[q] - A[q]) * k;
            // Air streaming inland, bright where it is humid.
            if (flows.length) {
              let j = 0;
              while (j < flows.length - 1 && flows[j + 1].at <= p) j++;
              const next = flows[j + 1], w = next ? smooth((p - flows[j].at) / (next.at - flows[j].at)) : 0;
              g.save();
              g.lineCap = "round";
              g.globalCompositeOperation = "lighter";
              for (const [fl, a] of [[flows[j], 1 - w], [next, w]] as const) {
                if (!fl || a < 0.02) continue;
                const bits = [new Path2D(), new Path2D(), new Path2D()];
                for (const s of fl.list) { const tail = 11, run = s.n + tail, head = (t * 13 + s.phase * run) % run, from = Math.max(0, Math.floor(head - tail)), to = Math.min(s.n - 1, Math.floor(head)); let px = 0, py = 0; for (let q = from; q <= to; q++) { const [x, y] = at(s.pts[q * 2], s.pts[q * 2 + 1]); if (q > from) { const b = bits[Math.min(2, Math.max(0, Math.floor(((q - (head - tail)) / tail) * 3)))]; b.moveTo(px, py); b.lineTo(x, y); } px = x; py = y; } }
                bits.forEach((b, q) => { g.strokeStyle = `rgba(225,255,246,${[0.14, 0.34, 0.66][q] * a * inn})`; g.lineWidth = (1.6 + q * 0.9) * u; g.stroke(b); });
              }
              g.restore();
            }
            // The leading line.
            g.save();
            g.lineJoin = g.lineCap = "round";
            const front = new Path2D();
            for (const l of contour(blend, C, R, 1, 0, line)) { if (l.length < 8) continue; l.forEach(([x, y], q) => { const [X, Y] = at(x / C, y / R); if (q) front.lineTo(X, Y); else front.moveTo(X, Y); }); }
            const beat = 0.5 + 0.5 * Math.sin(t * 3), lit = mix(tone(line + 4), "#ffffff", 0.45);
            for (const [wd, col, bl] of [[13, "rgba(3,8,14,0.6)", 0], [6.5, lit, 24 + 14 * beat], [2.4, "#ffffff", 0]] as const) { g.lineWidth = wd * u; g.strokeStyle = wd > 10 ? col : alpha(col, inn); g.shadowColor = lit; g.shadowBlur = bl * u; g.globalAlpha = inn; g.stroke(front); }
            g.restore();
            // The Storm Prediction Center's risk for the day the clock is in.
            const day = severe.find((x) => ms >= x.from && ms < x.from + 86_400_000);
            if (day) {
              const a = Math.min(smooth((ms - day.from) / 7.2e6 + (ms - model.hours[0].ms < 3.6e6 ? 1 : 0)), smooth((day.from + 86_400_000 - ms) / 7.2e6)) * inn;
              for (const r of day.areas) for (const ring of r.rings) {
                const path = new Path2D();
                ring.forEach(([x, y], q) => { const [X, Y] = at(x, y); if (q) path.lineTo(X, Y); else path.moveTo(X, Y); });
                path.closePath();
                g.save();
                g.globalAlpha = a;
                g.fillStyle = alpha(r.color, 0.16 + 0.05 * beat);
                g.fill(path);
                g.strokeStyle = "rgba(3,6,14,0.75)"; g.lineWidth = 8 * u; g.stroke(path);
                g.strokeStyle = r.color; g.shadowColor = r.color; g.shadowBlur = 18 * u; g.lineWidth = 4 * u; g.stroke(path);
                g.restore();
              }
              const top = day.areas[day.areas.length - 1], ring = top.rings.reduce((m, r) => (r.length > m.length ? r : m)), [x, y] = at(ring.reduce((s, q) => s + q[0], 0) / ring.length, ring.reduce((s, q) => s + q[1], 0) / ring.length);
              g.save();
              g.globalAlpha = a;
              halo(c, `${RISKS[top.level].toUpperCase()} RISK`, x, y, { font: `800 ${36 * u}px ${font.display}`, color: "#fff", glow: top.color, width: 9 });
              g.restore();
            }
            towns.forEach((x, q) => {
              const a = ease((t - 2 - q * 0.06) / 0.5), v = x.run[i] + (x.run[i + 1] - x.run[i]) * k, wet = v >= line, [X, Y] = at(x.u, x.v), when = arrive[q], burst = when ? clamp(1 - (p - when) / ((n - 1) * 0.07)) * (p >= when ? 1 : 0) : 0;
              if (a <= 0) return;
              g.save();
              g.globalAlpha = a * (wet ? 1 : 0.86);
              if (burst > 0) { g.beginPath(); g.ellipse(X, Y, (20 + (1 - burst) * 110) * u, (12 + (1 - burst) * 66) * u, 0, 0, 7); g.strokeStyle = `rgba(255,255,255,${burst})`; g.lineWidth = 6 * u * burst; g.stroke(); }
              g.beginPath(); g.arc(X, Y, (wet ? 7 : 5) * u, 0, 7); g.fillStyle = wet ? "#fff" : "#b9c4dc"; g.shadowColor = tone(v); g.shadowBlur = wet ? 18 * u : 0; g.fill(); g.shadowBlur = 0; g.lineWidth = 2.6 * u; g.strokeStyle = "#07101c"; g.stroke();
              halo(c, `${Math.round(v)}°`, X, Y - 14 * u, { font: `800 ${(wet ? 42 : 31) * (1 + 0.35 * burst) * u}px ${font.display}`, color: wet ? "#fff" : "#d5dcec", glow: wet ? tone(v) : undefined, width: 8 });
              halo(c, x.name.toUpperCase(), X, Y + 26 * u, { font: `700 ${16 * u}px ${font.mono}`, color: wet ? mix(tone(v), "#ffffff", 0.6) : "#b9c4dc", width: 6 });
              g.restore();
            });
            g.restore();
          },
          panel(c, b, t) {
            const { g, u, font } = c, p = pos(t), i = Math.min(n - 2, Math.floor(p)), ms = msAt(p), now = new Date(Math.round(ms / 3_600_000) * 3_600_000), bar = 66 * u, gap = 12 * u, a = ease((t - 0.5) / 0.8);
            g.save();
            g.globalAlpha = a;
            glass(c, b.x, b.y, b.w, bar, GOLD);
            const x = b.x + 262 * u, w = b.w - 262 * u - 40 * u, y = b.y + 17 * u, ramp = g.createLinearGradient(x, 0, x + w, 0), hi = FROM + STEP * (colors.length - 1);
            colors.forEach((q, j) => ramp.addColorStop(j / (colors.length - 1), q));
            g.font = `700 ${17 * u}px ${font.mono}`;
            g.textAlign = "left";
            g.fillStyle = GOLD;
            g.fillText("DEW POINT", b.x + 24 * u, b.y + 40 * u);
            g.beginPath(); g.roundRect(x, y, w, 14 * u, 7 * u); g.fillStyle = ramp; g.fill();
            g.textAlign = "center";
            for (let v = FROM; v <= hi; v += STEP) { const X = x + ((v - FROM) / (hi - FROM)) * w; g.font = `800 ${(v === line ? 25 : 20) * u}px ${font.display}`; g.fillStyle = v === line ? "#fff" : "#aab6d2"; g.fillText(`${v}°`, X, b.y + 54 * u); }
            const lx = x + ((line - FROM) / (hi - FROM)) * w; g.fillStyle = "#fff"; g.shadowColor = "#fff"; g.shadowBlur = 12 * u; g.fillRect(lx - 2 * u, y - 5 * u, 4 * u, 24 * u);
            g.restore();
            const ty = b.y + bar + gap, th = b.h - bar - gap, tw = (b.w - gap * 2) / 3, far = towns.filter((q, j) => arrive[j] !== null && arrive[j]! <= p).reduce<(typeof towns)[number] | null>((m, q) => (!m || q.lat > m.lat ? q : m), null), best = towns.reduce((m, q) => (q.run[i] > m.run[i] ? q : m));
            tile(c, b.x, ty, tw, th, t - 0.7, { k: now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }), v: now.toLocaleTimeString("en-US", { hour: "numeric" }), sub: "Forecast time", color: GOLD }, 72);
            tile(c, b.x + tw + gap, ty, tw, th, t - 0.82, { k: `${line}° line has reached`, v: far?.name ?? "The coast", sub: far ? "farthest north on this map" : "not inland yet", color: tone(line + 5) }, 60);
            tile(c, b.x + (tw + gap) * 2, ty, tw, th, t - 0.94, { k: "Most humid now", v: `${Math.round(best.run[i])}°`, sub: best.name, color: tone(Math.max(...best.run)) }, 72);
            g.save();
            g.globalAlpha = a;
            g.fillStyle = alpha(GOLD, 0.25); g.fillRect(b.x + 20 * u, b.y + b.h - 11 * u, tw - 40 * u, 4 * u);
            g.fillStyle = GOLD; g.fillRect(b.x + 20 * u, b.y + b.h - 11 * u, ((tw - 40 * u) * p) / (n - 1), 4 * u);
            g.restore();
          },
        });
      },
    };
  },
};
