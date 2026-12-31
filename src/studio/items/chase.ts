/**
 * Storm Chase Replay (video) and Storm Chase Replay 3D (video): one of the owner's own chases as a film.
 * The whole drive first, then a close-up at each tornado, on that radar's own scans. In 3D the storms
 * stand over the map as tall as the radar measured them.
 */
import { backdrop, shade } from "../backdrop";
import { GOLD, TEXT, clamp, ease, halo, panel as glass, pulse, smooth, titleBlock, alpha, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { toBox } from "../geo";
import { stepsOf } from "../maps/palettes";
import { onStage } from "../maps/build";
import { DrapeScene, type Frame } from "../maps/scene";
import { foot, tile } from "../painted";
import { radarPast } from "../radar";
import { loadScans, milesApart, scanFrames, type Scan } from "../scans";
import type { Rect } from "../scene3d";
import { loadStage, mapLayout, type Stage } from "../stage";
import { twister } from "../twister";
import type { Choice, Studio } from "./types";

type Fix = [sec: number, lat: number, lon: number];
type Torn = { name: string; ef: string; start: number; end: number; coords: [number, number][]; widthYd?: number; maxwind?: number };
type Meet = { name: string; ef: string; at: number; mi: number; lat: number; lon: number };
type Chase = { title: string; day: string; tz: string; T0: number; miles: number; tornadoes: number; strongest: string | null; track: Fix[]; torn: Torn[]; meets: Meet[] };
type Warn = { kind: string; from: number; to: number; rings: [number, number][][] };
const EF = ["EFU", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];

const chases = () => getJson<{ chases: { day: string; title: string; miles: number }[] }>("/api/chases?day=list", "The chase log", 10).then((r): Choice[] => r.chases.map((c) => ({ value: c.day, label: `${nice(c.title)}, ${new Date(`${c.day}T12:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}` })));
const nice = (t: string) => t.replace(/\s+-\s+/g, " to ").replace(/\s+EF[0-5U]\+?$/i, "").replace(/\s*'\d+$/, "");

/** Where the car was at a moment, and the miles on the road by then. */
function driver(track: Fix[], total: number) {
  const run = [0];
  for (let i = 1; i < track.length; i++) run.push(run[i - 1] + milesApart(track[i - 1][1], track[i - 1][2], track[i][1], track[i][2]));
  const cut = Math.max(0, total - run[run.length - 1]) / 2;
  return (sec: number) => {
    let a = 0, b = track.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (track[m][0] <= sec) a = m; else b = m; }
    const k = clamp((sec - track[a][0]) / Math.max(1, track[b][0] - track[a][0])), mix = (i: 1 | 2) => track[a][i] + (track[b][i] - track[a][i]) * k;
    return { i: a, lat: mix(1), lon: mix(2), miles: cut + run[a] + (run[b] - run[a]) * k };
  };
}
/** Where a tornado was along its surveyed path. */
function spot(t: Torn, sec: number): [number, number] {
  const p = clamp((sec - t.start) / Math.max(60, t.end - t.start)) * (t.coords.length - 1), i = Math.min(t.coords.length - 1, Math.floor(p)), j = Math.min(t.coords.length - 1, i + 1), k = p - i;
  return [t.coords[i][0] + (t.coords[j][0] - t.coords[i][0]) * k, t.coords[i][1] + (t.coords[j][1] - t.coords[i][1]) * k];
}

type Part = { stage: Stage; frames: Frame[]; frameAt: (ms: number) => number; cols: number; rows: number; from: number; to: number; near: Meet | null; close: boolean };

const make = (tall: boolean): Studio => ({
  area: "none",
  seconds: { choices: [20, 30, 45], value: 30 },
  options: [
    { key: "day", label: "Which chase", kind: "choice", choices: [{ value: "latest", label: "Latest chase" }], value: "latest", load: chases },
    { key: "parts", label: "Tornado close-ups", kind: "range", min: 1, max: 3, step: 1, value: 2, hint: "The closest encounters of the day, each on its own sharp map." },
    { key: "tour", label: "Show the whole drive first", kind: "toggle", value: true },
    { key: "funnels", label: "Tornadoes", kind: "choice", choices: [{ value: "funnel", label: "Standing funnels" }, { value: "path", label: "Paths only" }], value: "funnel" },
    { key: "warn", label: "Warnings in effect", kind: "toggle", value: true },
    { key: "lift", label: tall ? "Storm height" : "Radar height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    progress("Opening the chase log", 0.02);
    const day = String(ask.values.day), { chase } = await getJson<{ chase: Chase | null }>(`/api/chases${day === "latest" ? "" : `?day=${day}`}`, "The chase log", 60);
    if (!chase || chase.track.length < 10) throw new Error("That chase has no drive saved in the Chase Log. Pick another one.");
    const { track, torn, T0 } = chase, drive = driver(track, chase.miles), layout = mapLayout(ask.ratio, 262), start = track[0][0], end = track[track.length - 1][0];
    // Encounters close together in time and place share one close-up; the nearest ones win.
    const picked: Meet[] = [], ranked = [...chase.meets].sort((a, b) => a.mi - EF.indexOf(a.ef) * 1.5 - (b.mi - EF.indexOf(b.ef) * 1.5));
    for (const m of ranked) if (picked.length < Number(ask.values.parts) && !picked.some((p) => Math.abs(p.at - m.at) < 2700)) picked.push(m);
    picked.sort((a, b) => a.at - b.at);
    const spots: { at: number; near: Meet | null }[] = picked.length ? picked.map((m) => ({ at: m.at, near: m })) : [{ at: start + (end - start) * 0.62, near: null }];
    const notes: string[] = picked.length ? [] : ["No tornado was within 25 miles that day, so the close-up follows the drive itself."], parts: Part[] = [], share = 0.9 / (spots.length + (ask.values.tour ? 1 : 0));
    const zone = (label: string, p: number) => progress(label, Math.min(0.97, 0.05 + share * (parts.length + p)));

    if (ask.values.tour) {
      const to = Math.max(start + 1800, spots[0].at - 1500), pts = track.filter((f) => f[0] <= to + 5400), lats = [...pts.map((f) => f[1]), ...picked.map((m) => m.lat)], lons = [...pts.map((f) => f[2]), ...picked.map((m) => m.lon)], min = (a: number[]) => a.reduce((x, y) => Math.min(x, y)), max = (a: number[]) => a.reduce((x, y) => Math.max(x, y));
      const lat = (min(lats) + max(lats)) / 2, lon = (min(lons) + max(lons)) / 2, reach = Math.max(milesApart(min(lats), lon, max(lats), lon), milesApart(lat, min(lons), lat, max(lons))) / 2;
      const stage = await loadStage({ selection: { kind: "spot", spot: { name: "The drive", lat, lon }, miles: Math.round(Math.max(40, reach * 1.12)) }, style: ask.style, layout, detail: ask.detail }, zone), from = Math.max(start, to - 9 * 3600), n = Math.min(16, Math.max(5, Math.round((to - from) / 1500)));
      const scans = (await Promise.all(Array.from({ length: n }, async (_, i) => { const ms = (T0 + from + ((to - from) * i) / (n - 1)) * 1000; return { ms, echo: await radarPast(stage.box, stage.depth, ms, 900), tops: null as Scan["tops"] }; }))).filter((s): s is Scan => !!s.echo);
      if (scans.length >= 2) { const cols = 240, rows = Math.round(cols * stage.depth); parts.push({ stage, ...scanFrames(stage.box, scans, cols, rows, ask.colors, { width: 900, still: true }), cols, rows, from, to, near: null, close: false }); }
      else notes.push("The radar archive had nothing for the drive in, so the film starts at the storm.");
    }
    for (const s of spots) {
      const here = drive(s.at), target = s.near ?? { lat: here.lat, lon: here.lon, mi: 0 }, lat = (here.lat + target.lat) / 2, lon = (here.lon + target.lon) / 2, from = Math.max(start, s.at - 2100), to = Math.min(end, s.at + 1100);
      const stage = await loadStage({ selection: { kind: "spot", spot: { name: s.near?.name ?? "The storm", lat, lon }, miles: Math.round(Math.max(17, target.mi * 0.9 + 9)) }, style: ask.style, layout, detail: ask.detail }, zone);
      const sweeps = await loadScans(stage.box, stage.depth, lat, lon, (T0 + from - 240) * 1000, (T0 + to + 240) * 1000, 18, { tops: tall, width: 760, tell: (d, n) => zone(`Reading the radar's scans, ${d} of ${n}`, 0.6 + (0.4 * d) / n) });
      let scans = sweeps?.scans ?? null;
      if (!scans) {
        const n = 11;
        scans = (await Promise.all(Array.from({ length: n }, async (_, i) => { const ms = (T0 + from + ((to - from) * i) / (n - 1)) * 1000; return { ms: Math.round(ms / 300_000) * 300_000, echo: await radarPast(stage.box, stage.depth, ms), tops: null as Scan["tops"] }; }))).filter((x): x is Scan => !!x.echo);
        notes.push(scans.length < 2 ? "No radar is saved for one of the close-ups, so it was left out." : "This chase is older than the sharp radar archive, so it uses the national radar picture.");
        if (scans.length < 2) continue;
      }
      const cols = tall ? 420 : 300, rows = Math.round(cols * stage.depth);
      parts.push({ stage, ...scanFrames(stage.box, scans, cols, rows, ask.colors, { tall, width: 1100 }), cols, rows, from, to, near: s.near, close: true });
    }
    if (!parts.length) throw new Error("No radar is saved for that chase. Pick another one.");
    const warns = ask.values.warn ? await warnings(chase, parts) : [];
    if (!warns) notes.push("The warning archive didn't answer, so the warnings aren't drawn.");
    const colors = stepsOf("ef", ask.colors).map((s) => s.color), colorOf = (ef: string) => colors[Math.max(0, EF.indexOf(ef))], date = new Date(`${chase.day}T12:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    const clockOf = (sec: number) => new Date((T0 + sec) * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: chase.tz });
    return {
      title: nice(chase.title),
      sub: `${chase.miles.toLocaleString("en-US")} miles driven, ${chase.tornadoes || "no"} tornado${chase.tornadoes === 1 ? "" : "es"} that day${chase.strongest ? `, strongest ${chase.strongest}` : ""}`,
      notes,
      film(o) {
        const { width: W, height: H, seconds } = o, k = W / 1080, font = parts[0].stage.fonts, L = layout, S = L.stage;
        const scenes = parts.map((p) => { const scene = new DrapeScene({ ...onStage(p.stage, ask.values), mask: new Uint8Array(p.stage.cols * p.stage.rows).fill(255), solid: tall && p.close ? 0.85 : 0, lift: (tall ? (p.close ? 1.7 : 0.3) : 0.26) * Number(ask.values.lift), frames: p.frames, heightCols: p.cols, heightRows: p.rows, edges: [] }); scene.resize(W, H); return scene; });
        // Screen time: a quick run across the drive, then the close-ups share the rest.
        const lead = parts[0].close ? 0 : seconds * 0.24, each = (seconds - lead) / parts.filter((p) => p.close).length, begins = parts.map((_, i) => (parts[0].close ? i * each : i ? lead + (i - 1) * each : 0)), ends = parts.map((_, i) => begins[i + 1] ?? seconds);
        const secAt = (p: Part, i: number, t: number) => {
          const q = clamp((t - begins[i] - 0.3) / (ends[i] - begins[i] - 0.5));
          if (!p.close || !p.near) return p.from + (p.to - p.from) * q;
          // Time slows as the car and the tornado come closest.
          const c = (p.near.at - p.from) / (p.to - p.from), e = q < 0.6 ? c * (1 - (1 - q / 0.6) ** 1.6) : c + (1 - c) * ((q - 0.6) / 0.4) ** 1.6;
          return p.from + (p.to - p.from) * e;
        };
        const place = (p: Part, lon: number, lat: number) => toBox(p.stage.box, lon, lat);
        // Camera paths, smoothed so the frame glides however the road turns.
        const paths = parts.map((p, i) => {
          const raw = Array.from({ length: 41 }, (_, j) => {
            const sec = secAt(p, i, begins[i] + ((ends[i] - begins[i]) * j) / 40), car = drive(sec), [cu, cv] = place(p, car.lon, car.lat), f = p.stage.focus, fw = (f[2] - f[0]) / 2, fh = (f[3] - f[1]) / 2;
            if (!p.close) { const z = 1 - 0.5 * smooth((j / 40 - 0.45) / 0.55), mx = (f[0] + f[2]) / 2, my = (f[1] + f[3]) / 2; return [mx + (cu - mx) * (1 - z) * 1.5, my + (cv - my) * (1 - z) * 1.5, fw * z, fh * z]; }
            const target = p.near ? torn.find((x) => x.name === p.near!.name && x.ef === p.near!.ef) : null, [tu, tv] = target ? place(p, ...spot(target, sec)) : [cu, cv], gap = Math.max(Math.abs(tu - cu) / fw, Math.abs(tv - cv) / fh), z = Math.min(1.25, Math.max(0.5, gap * 0.72 + 0.26));
            return [(cu + tu) / 2, (cv + tv) / 2 - fh * z * (tall ? 0.46 : 0.12), fw * z, fh * z];
          });
          return raw.map((_, j) => [0, 1, 2, 3].map((n) => { let s = 0, w = 0; for (let d = -6; d <= 6; d++) { const q = raw[Math.min(40, Math.max(0, j + d))], g = Math.exp(-(d * d) / 14); s += q[n] * g; w += g; } return s / w; }));
        });
        const lens = (i: number, t: number): Rect => { const q = clamp((t - begins[i]) / (ends[i] - begins[i])) * 40, a = Math.min(39, Math.floor(q)), f = q - a, m = paths[i][a].map((v, n) => v + (paths[i][a + 1][n] - v) * f); return [m[0] - m[2], m[1] - m[3], m[0] + m[2], m[1] + m[3]]; };
        const view = (i: number, t: number) => { const p = parts[i], q = clamp((t - begins[i]) / (ends[i] - begins[i])), into = i || p.close ? 1 : ease(t / 2); return { fit: lens(i, t), frame: p.frameAt((T0 + secAt(p, i, t)) * 1000), time: t, top: 99, sweep: i ? 1 : smooth((t - 0.2) / 1.2), rise: into, pitch: p.close ? (tall ? 0.98 : 0.62) : 0.5 * into, bearing: (p.close ? (tall ? 0.42 : 0.2) : 0.06) * (i % 2 ? -1 : 1) * (0.5 - q) * 2, zoom: 1 }; };
        let veil: HTMLCanvasElement | null = null;

        function ground(c: Ctx, i: number, t: number) {
          const { g, u } = c, p = parts[i], scene = scenes[i], sec = secAt(p, i, t), at = (lon: number, lat: number) => { const [a, b] = place(p, lon, lat); return scene.project(a, b, 0.006); }, car = drive(sec);
          const line = (pts: [number, number][], color: string, w: number, dash?: number[]) => { g.beginPath(); pts.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokeStyle = color; g.lineWidth = w * u; g.setLineDash((dash ?? []).map((v) => v * u)); g.stroke(); g.setLineDash([]); };
          g.save();
          g.lineJoin = "round";
          g.lineCap = "round";
          for (const w of warns ?? []) {
            const a = smooth((sec - w.from) / 90) * (1 - smooth((sec - w.to) / 90));
            if (a <= 0) continue;
            const col = w.kind === "TO" ? "#ff3b4e" : "#ffd23f";
            for (const r of w.rings) { const pts = r.map(([x, y]) => at(x, y)); g.globalAlpha = a * (w.kind === "TO" ? 0.9 : 0.65); g.shadowColor = col; g.shadowBlur = 12 * u; line(pts, "rgba(4,8,18,0.7)", p.close ? 7 : 4); line(pts, col, p.close ? 3.4 : 2); g.shadowBlur = 0; if (w.kind === "TO") { g.globalAlpha = a * (0.1 + 0.05 * Math.sin(t * 4)); g.fillStyle = col; g.fill(); } }
          }
          // The road: all of it faint, the driven part lit.
          const step = Math.max(1, Math.floor(track.length / 700)), seen = track.filter((f, n) => n % step === 0 && (!p.close || Math.abs(f[0] - sec) < 9000)), way = seen.filter((f) => f[0] <= sec).map((f) => at(f[2], f[1]));
          way.push(at(car.lon, car.lat));
          g.globalAlpha = 1;
          line(seen.map((f) => at(f[2], f[1])), "rgba(255,255,255,0.26)", 3, [2, 12]);
          line(way, "rgba(4,8,18,0.8)", 11);
          g.shadowColor = GOLD;
          g.shadowBlur = 22 * u;
          line(way, GOLD, 5.5);
          g.shadowBlur = 0;
          line(way.slice(-14), "#fff6dd", 2.4);
          g.restore();

          let near: { d: number; x: Torn; at: [number, number] } | null = null;
          const tags: { x: number; y: number; w: number; text: string; col: string; rank: number }[] = [];
          for (const x of torn) {
            if (sec < x.start - 60) continue;
            const col = colorOf(x.ef), now = spot(x, sec), n = Math.max(1, Math.ceil(clamp((sec - x.start) / Math.max(60, x.end - x.start)) * (x.coords.length - 1))), pts: [number, number][] = [...x.coords.slice(0, n), now].map(([a, b]) => at(a, b)), up = smooth((sec - x.start + 60) / 90) * (1 - smooth((sec - x.end) / 150)), d = milesApart(car.lat, car.lon, now[1], now[0]);
            const [X, Y] = at(...now);
            if (X < -300 || X > W + 300 || Y < -300 || Y > H + 300) continue;
            g.save();
            g.lineCap = g.lineJoin = "round";
            line(pts, "rgba(4,8,18,0.85)", p.close ? 15 : 8);
            g.shadowColor = col;
            g.shadowBlur = 20 * u;
            line(pts, col, p.close ? 8 : 4);
            g.restore();
            if (up > 0 && (!near || d < near.d)) near = { d, x, at: [X, Y] };
            if (p.close) {
              if (ask.values.funnels === "funnel") twister(c, X, Y, (tall ? 260 : 215) * u, t, up, { color: col, width: 0.95 + Math.max(0, EF.indexOf(x.ef)) * 0.14 });
              else if (up > 0) pulse(c, X, Y, t, 0, up);
              g.font = `800 ${27 * u}px ${font.display}`;
              const text = `${x.ef === "EFU" ? "TORNADO" : x.ef} ${x.name.replace(/\s+-\s+/g, " to ").toUpperCase()}`, w = g.measureText(text).width + 20 * u;
              tags.push({ x: Math.min(W - w / 2 - 14 * u, Math.max(w / 2 + 14 * u, X)), y: Y + 36 * u, w, text, col, rank: up * 40 + EF.indexOf(x.ef) * 6 - d });
            } else pulse(c, X, Y, t, 0, up);
          }
          // Names, the ones that matter most first; one that would sit on another waits its turn.
          const [cx, cy] = at(car.lon, car.lat), put: typeof tags = [], top = (S.y + 40) * u, held = [{ x: cx, y: cy, w: 60 * u }, ...(near ? [{ x: (cx + (near as { at: number[] }).at[0]) / 2, y: (cy + (near as { at: number[] }).at[1]) / 2 - 16 * u, w: 110 * u }] : [])];
          for (const q of tags.sort((m, n) => n.rank - m.rank)) {
            if (put.length > 4 || q.y < top || held.some((o) => Math.abs(o.x - q.x) < (o.w + q.w) / 2 && Math.abs(o.y - 8 * u - q.y) < 42 * u) || put.some((o) => Math.abs(o.x - q.x) < (o.w + q.w) / 2 && Math.abs(o.y - q.y) < 34 * u)) continue;
            put.push(q);
            g.save();
            g.globalAlpha = ease((t - begins[i] - 0.4) / 0.6);
            halo(c, q.text, q.x, q.y, { font: `800 ${27 * u}px ${font.display}`, color: "#fff", glow: q.col, width: 7 });
            g.restore();
          }
          // The car, with the straight line to the nearest tornado on the ground.
          const [x, y] = at(car.lon, car.lat);
          if (near && p.close && near.d < 40) {
            g.save();
            g.lineCap = "round";
            line([[x, y], near.at], "rgba(4,8,18,0.7)", 6, [4, 12]);
            line([[x, y], near.at], "#ffffff", 3, [4, 12]);
            halo(c, `${near.d < 9.95 ? near.d.toFixed(1) : Math.round(near.d)} MI`, (x + near.at[0]) / 2, (y + near.at[1]) / 2 - 8 * u, { font: `800 ${34 * u}px ${font.display}`, color: "#fff", glow: GOLD, width: 8 });
            g.restore();
          }
          const ahead = drive(Math.min(end, sec + 90)), [x2, y2] = at(ahead.lon, ahead.lat), turn = Math.hypot(x2 - x, y2 - y) > 1 ? Math.atan2(y2 - y, x2 - x) : -Math.PI / 2, r = (p.close ? 21 : 16) * u;
          pulse(c, x, y, t, 0, 1);
          g.save();
          g.translate(x, y);
          g.shadowColor = GOLD;
          g.shadowBlur = 24 * u;
          g.fillStyle = "#0a1020";
          g.strokeStyle = GOLD;
          g.lineWidth = 3.4 * u;
          g.beginPath();
          g.arc(0, 0, r, 0, 7);
          g.fill();
          g.stroke();
          g.shadowBlur = 0;
          g.rotate(turn);
          g.fillStyle = "#fff6dd";
          g.beginPath();
          g.moveTo(r * 0.62, 0); g.lineTo(-r * 0.42, r * 0.46); g.lineTo(-r * 0.18, 0); g.lineTo(-r * 0.42, -r * 0.46);
          g.fill();
          g.restore();
          return { sec, car, near };
        }

        return {
          seconds,
          seek() {},
          draw(g, t) {
            const c: Ctx = { g, u: k, font }, { u } = c;
            let i = 0;
            while (i < parts.length - 1 && t >= begins[i + 1]) i++;
            backdrop(g, W, H);
            scenes[i].render(view(i, t));
            g.drawImage(scenes[i].canvas, 0, 0);
            g.save();
            g.beginPath();
            g.rect(0, 0, W, (S.y + S.h + 14) * k);
            g.clip();
            const now = ground(c, i, t);
            // A flash of light carries the cut from one map to the next.
            const cut = i ? t - begins[i] : 9;
            if (cut < 0.5) { g.fillStyle = `rgba(255,240,206,${0.9 * (1 - ease(cut / 0.5))})`; g.fillRect(0, 0, W, H); }
            g.restore();
            g.drawImage((veil ??= shade(W, H, S.y, L.panel)), 0, 0);
            titleBlock(c, L.title * k, t, { kick: `Storm chase · ${date}`, title: o.title, sub: o.sub, width: W });

            const x = 40 * u, y = L.panel * u, w = 1000 * u, bar = 66 * u, gap = 12 * u, a = ease((t - 0.5) / 0.8);
            g.save();
            g.globalAlpha = a;
            glass(c, x, y, w, bar, GOLD);
            const lo = parts[0].from, hi = parts[parts.length - 1].to, on = (sec: number) => x + 128 * u + clamp((sec - lo) / (hi - lo)) * (w - 256 * u), my = y + bar / 2;
            g.textBaseline = "middle";
            g.font = `700 ${17 * u}px ${font.mono}`;
            g.fillStyle = alpha(TEXT, 0.8);
            g.textAlign = "left";
            g.fillText(clockOf(lo), x + 20 * u, my);
            g.textAlign = "right";
            g.fillText(clockOf(hi), x + w - 20 * u, my);
            g.lineCap = "round";
            for (const [to, col, wd] of [[hi, "rgba(255,255,255,0.18)", 6], [now.sec, GOLD, 6]] as const) { g.beginPath(); g.moveTo(on(lo), my); g.lineTo(on(to), my); g.strokeStyle = col; g.lineWidth = wd * u; g.stroke(); }
            for (const m of chase.meets) { if (m.at < lo || m.at > hi) continue; const lit = now.sec >= m.at, col = colorOf(m.ef); g.beginPath(); g.arc(on(m.at), my, (lit ? 11 : 8) * u, 0, 7); g.fillStyle = lit ? col : "#1a2338"; g.shadowColor = col; g.shadowBlur = lit ? 18 * u : 0; g.fill(); g.shadowBlur = 0; g.strokeStyle = col; g.lineWidth = 2.5 * u; g.stroke(); }
            g.beginPath();
            g.arc(on(now.sec), my, 9 * u, 0, 7);
            g.fillStyle = "#fff";
            g.shadowColor = GOLD;
            g.shadowBlur = 20 * u;
            g.fill();
            g.restore();
            const ty = y + bar + gap, th = L.panelH * u - bar - gap, tw = (w - gap * 2) / 3, near = now.near;
            tile(c, x, ty, tw, th, t - 0.7, { k: "Local time", v: clockOf(now.sec), sub: parts[i].close ? "Radar moving in real scans" : "The drive to the storms", color: GOLD }, 66);
            tile(c, x + tw + gap, ty, tw, th, t - 0.82, { k: "On the road", v: Math.round(now.car.miles).toLocaleString("en-US"), sub: "miles driven", color: "#7cc4ff" }, 66);
            tile(c, x + (tw + gap) * 2, ty, tw, th, t - 0.94, near ? { k: "Nearest tornado", v: `${near.d < 9.95 ? near.d.toFixed(1) : Math.round(near.d)} mi`, sub: `${near.x.ef === "EFU" ? "" : `${near.x.ef} `}${near.x.name.replace(/\s+-\s+/g, " to ")}, on the ground`, color: colorOf(near.x.ef) } : { k: "Tornadoes so far", v: String(torn.filter((q) => q.start <= now.sec).length), sub: "None on the ground now", color: "#a9c1ff" }, 66);
            foot(c, W, H, t, `Chase log GPS, NEXRAD radar, NWS damage surveys · ${date}`, parts[i].stage.credit, parts[i].stage.logo);
          },
          dispose: () => scenes.forEach((s) => s.dispose()),
        };
      },
    };
  },
});

/** Tornado and severe thunderstorm warnings of the day around the close-ups; null when the archive doesn't answer. */
async function warnings(chase: Chase, parts: Part[]): Promise<Warn[] | null> {
  const iso = (sec: number) => `${new Date((chase.T0 + sec) * 1000).toISOString().slice(0, 16)}Z`, lo = Math.min(...parts.map((p) => p.from)), hi = Math.max(...parts.map((p) => p.to));
  type Row = { properties: { phenomena: string; utc_polygon_begin: string; utc_polygon_end: string }; geometry: { coordinates: [number, number][][][] } };
  const got = await getJson<{ features: Row[] }>(`https://iem.weather.im/api/1/vtec/sbw_interval.geojson?begints=${iso(lo - 3600)}&endts=${iso(hi)}`, "The warning archive", 1440).catch(() => null);
  if (!got) return null;
  const boxes = parts.map((p) => p.stage.box);
  return got.features.filter((f) => ["TO", "SV"].includes(f.properties.phenomena) && f.geometry).map((f) => ({ kind: f.properties.phenomena, from: Date.parse(f.properties.utc_polygon_begin) / 1000 - chase.T0, to: Date.parse(f.properties.utc_polygon_end) / 1000 - chase.T0, rings: f.geometry.coordinates.map((p) => p[0]) })).filter((w) => boxes.some((b) => w.rings[0].some(([x, y]) => { const [u, v] = toBox(b, x, y); return u > 0 && u < 1 && v > 0 && v < 1; }))).sort((a) => (a.kind === "TO" ? 1 : -1));
}

export const chaseReplay = make(false);
export const chase3d = make(true);
