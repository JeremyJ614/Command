/** The warning counters (videos): every warning flashes on in its own true shape, cools into the land and lifts it, while the counts, the days and the states race below. */
import { backdrop, shade } from "../backdrop";
import { GOLD, TEXT, clamp, ease, halo, panel as glass, smooth, titleBlock, alpha, type Ctx } from "../broadcast";
import { toBox } from "../geo";
import { vivid } from "../maps/areas";
import { onStage } from "../maps/build";
import { DrapeScene, type Frame } from "../maps/scene";
import { foot } from "../painted";
import { within } from "../people";
import { EVENTS, onMask } from "../severe";
import { mix } from "../sky/kit";
import { loadStage, mapLayout } from "../stage";
import { FIRST_YEAR, loadIssued, type Issued, type WarnKind } from "../warnlog";
import { pick } from "@/lib/colors/pick";
import { LOWER_48 } from "./spc";
import type { Studio, Values } from "./types";

const HOUR = 3_600_000, DAY = 24 * HOUR, INTRO = 1.4, HOLD = 4.4;
const KIND: Record<WarnKind, { event: string; word: string; plural: string; mid: string; top: string; tags: [string, string] }> = {
  TO: { event: "Tornado Warning", word: "Tornado", plural: "Tornado Warnings", mid: "particularly dangerous", top: "tornado emergency", tags: ["PARTICULARLY DANGEROUS", "TORNADO EMERGENCY"] },
  SV: { event: "Severe Thunderstorm Warning", word: "Thunderstorm", plural: "Thunderstorm Warnings", mid: "destructive", top: "", tags: ["DESTRUCTIVE STORM", "DESTRUCTIVE STORM"] },
  FF: { event: "Flash Flood Warning", word: "Flash Flood", plural: "Flash Flood Warnings", mid: "catastrophic", top: "flash flood emergency", tags: ["CATASTROPHIC FLOODING", "FLASH FLOOD EMERGENCY"] },
};
const SPAN = [["1", "24 hours"], ["2", "2 days"], ["3", "3 days"], ["5", "5 days"], ["7", "7 days"], ["10", "10 days"], ["14", "14 days"], ["30", "30 days"], ["60", "60 days"], ["90", "90 days"], ["180", "6 months"], ["365", "1 year"], ["730", "2 years"]].map(([value, label]) => ({ value, label }));
const SPEED: Record<string, number> = { crawl: 6, slow: 3, normal: 1.5, fast: 0.75, rapid: 0.35 };
const thisYear = new Date().getFullYear(), MONTHS = "January February March April May June July August September October November December".split(" ");

/** The clock where most of the map is. */
const zoneAt = (lon: number) => (lon > -87 ? "America/New_York" : lon > -102 ? "America/Chicago" : lon > -114 ? "America/Denver" : lon > -128 ? "America/Los_Angeles" : lon > -150 ? "America/Anchorage" : "Pacific/Honolulu");
const local = (ms: number, tz: string) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric" }).formatToParts(ms).map((x) => [x.type, +x.value])); return { y: p.year, m: p.month - 1, d: p.day, h: p.hour }; };
/** Midnight of a local day, daylight time and all. */
const midnight = (y: number, m: number, d: number, tz: string) => { const guess = Date.UTC(y, m, d, 12), l = local(guess, tz), off = Date.UTC(l.y, l.m, l.d, l.h) - guess, a = Date.UTC(y, m, d) - off, back = local(a, tz); return back.h === 0 ? a : a - (back.h > 12 ? back.h - 24 : back.h) * HOUR; };
const typed = (v: unknown) => { const m = /^\s*(\d{1,2})[/-](\d{1,2})[/-](\d{4})\s*$/.exec(String(v ?? "")) ?? /^\s*(\d{4})()-(\d{1,2})-(\d{1,2})\s*$/.exec(String(v ?? "")); if (!m) return null; const [y, mo, d] = m[2] === "" ? [+m[1], +m[3], +m[4]] : [+m[3], +m[1], +m[2]]; return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= FIRST_YEAR ? { y, m: mo - 1, d } : null; };
function windowOf(v: Values, tz: string): { from: number; to: number; words: string } | null {
  const now = Math.floor(Date.now() / HOUR) * HOUR, l = local(now, tz);
  if (v.when === "month" || v.when === "year") {
    const y = Number(v.year), m = v.when === "month" ? Number(v.month) : 0, from = midnight(y, m, 1, tz), end = v.when === "month" ? midnight(y, m + 1, 1, tz) : midnight(y + 1, 0, 1, tz), to = Math.min(now, end);
    return to > from ? { from, to, words: v.when === "month" ? `in ${MONTHS[m]} ${y}` : to < end ? `so far in ${y}` : `in ${y}` } : null;
  }
  if (v.when === "days") {
    const a = typed(v.from), b = typed(v.to) ?? a;
    if (!a || !b) return null;
    const from = midnight(a.y, a.m, a.d, tz), to = Math.min(now, midnight(b.y, b.m, b.d + 1, tz)), say = (q: typeof a) => `${MONTHS[q.m]} ${q.d}`;
    return to > from && to - from < 740 * DAY ? { from, to, words: String(v.to).trim() && (a.d !== b.d || a.m !== b.m || a.y !== b.y) ? `from ${say(a)}${a.y !== b.y ? `, ${a.y}` : ""} to ${say(b)}, ${b.y}` : `on ${say(a)}, ${a.y}` } : null;
  }
  const n = Number(v.span) || 7;
  // Whole local days when there are several, so every bar is a fair day.
  return { from: n <= 2 ? now - n * DAY : midnight(l.y, l.m, l.d - n + 1, tz), to: now, words: n === 1 ? "in the last 24 hours" : n < 100 ? `in the last ${n} days` : `in the last ${SPAN.find((s) => s.value === String(n))!.label.replace("1 year", "year")}` };
}
const timing = (v: Values) => { const w = windowOf(v, "America/Chicago"), days = w ? (w.to - w.from) / DAY : 7, s = String(v.speed), fit = /^fit(\d+)$/.exec(s), run = fit ? +fit[1] : days * (SPEED[s] ?? 3); return Math.round((INTRO + HOLD + Math.min(54, Math.max(8, run))) * 10) / 10; };

type Bin = { from: number; to: number; label: string; full: string };
/** Three hours, a day, a week or a month to a bar, so there are never too many to read. */
function binsOf(from: number, to: number, tz: string): Bin[] {
  const days = (to - from) / DAY, starts: number[] = [], say = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleString("en-US", { timeZone: tz, ...o });
  if (days <= 2.1) { starts.push(from); for (let t = from + HOUR; t < to; t += HOUR) if (local(t, tz).h % 3 === 0) starts.push(t); }
  else { const l = local(from, tz), step = days <= 32 ? 1 : days <= 150 ? 7 : 0; starts.push(from); for (let i = 1; ; i++) { const t = step ? midnight(l.y, l.m, l.d + i * step, tz) : midnight(l.y, l.m + i, 1, tz); if (t >= to) break; starts.push(t); } }
  const n = starts.length;
  return starts.map((a, i): Bin => {
    const p = { from: a, to: starts[i + 1] ?? to };
    if (days <= 2.1) return { ...p, label: say(a, { hour: "numeric" }).replace(/ ([AP])M/, "$1"), full: `${say(a, { weekday: "short", hour: "numeric" })}` };
    if (days <= 32) return { ...p, label: n <= 8 ? say(a, { weekday: "short" }).toUpperCase() : say(a, { day: "numeric" }), full: say(a, { month: "short", day: "numeric" }) };
    if (days <= 150) return { ...p, label: n > 13 && i % 2 ? "" : say(a, { month: "numeric", day: "numeric" }), full: `Week of ${say(a, { month: "short", day: "numeric" })}` };
    return { ...p, label: n > 13 ? say(a, { month: "narrow" }) : say(a, { month: "short" }).toUpperCase(), full: say(a, { month: "short", year: "numeric" }) };
  });
}
/** How many of an oldest-first list came before `at`. */
const before = (list: number[], at: number) => { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m] <= at) a = m + 1; else b = m; } return a; };

const counter = (only: WarnKind | null): Studio => ({
  area: LOWER_48,
  seconds: { choices: [27], value: 27 },
  timing,
  options: [
    ...(only ? [] : [{ key: "kinds", label: "Warnings to count", kind: "many" as const, choices: (["TO", "SV", "FF"] as const).map((value) => ({ value, label: KIND[value].plural })), value: ["TO", "SV", "FF"] }]),
    { key: "when", label: "Which days", kind: "choice", choices: [{ value: "last", label: "The last…" }, { value: "month", label: "A month" }, { value: "year", label: "A year" }, { value: "days", label: "Exact days" }], value: "last" },
    { key: "span", label: "How far back", kind: "choice", choices: SPAN, value: "7", when: (v) => v.when === "last" },
    { key: "month", label: "Month", kind: "choice", choices: MONTHS.map((label, i) => ({ value: String(i), label })), value: "3", when: (v) => v.when === "month" },
    { key: "year", label: "Year", kind: "choice", choices: Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => String(thisYear - i)).map((y) => ({ value: y, label: y })), value: String(thisYear), when: (v) => v.when === "month" || v.when === "year" },
    { key: "from", label: "First day (4/27/2011)", kind: "text", max: 10, value: "", when: (v) => v.when === "days" },
    { key: "to", label: "Last day (blank for one day)", kind: "text", max: 10, value: "", when: (v) => v.when === "days" },
    { key: "speed", label: "Speed", kind: "choice", choices: [{ value: "crawl", label: "Very slow (6 seconds a day)" }, { value: "slow", label: "Slow (3 seconds a day)" }, { value: "normal", label: "Medium (1.5 seconds a day)" }, { value: "fast", label: "Fast (0.75 seconds a day)" }, { value: "rapid", label: "Very fast (0.35 seconds a day)" }, { value: "fit15", label: "All of it in 15 seconds" }, { value: "fit20", label: "All of it in 20 seconds" }, { value: "fit30", label: "All of it in 30 seconds" }, { value: "fit45", label: "All of it in 45 seconds" }], value: "slow" },
    { key: "calls", label: "Call out the most dangerous", kind: "toggle", value: true },
    { key: "lift", label: "How high the land rises", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const kinds = only ? [only] : (["TO", "SV", "FF"] as WarnKind[]).filter((k) => (ask.values.kinds as string[]).includes(k));
    if (!kinds.length) throw new Error("Tick at least one kind of warning to count.");
    const layout = mapLayout(ask.ratio, 372), stage = await loadStage({ selection: ask.selection, style: ask.style, layout, detail: ask.detail }, (l, p) => progress(l, p * 0.5));
    const midLon = ((stage.box.x0 + (stage.box.x1 - stage.box.x0) * ((stage.focus[0] + stage.focus[2]) / 2)) * 360) - 180, tz = zoneAt(midLon), span = windowOf(ask.values, tz);
    if (!span) throw new Error(ask.values.when === "days" ? "Type the first day like 4/27/2011. The archive starts in 2008 and a video covers up to two years." : "That stretch hasn't started yet. Pick an earlier one.");
    const { from, to } = span, raw = await loadIssued(from, to, (d, n) => progress(n > 1 ? `Reading the warning archive, ${d} of ${n}` : "Reading the warning archive", 0.5 + (0.4 * d) / n));
    progress("Placing every warning", 0.94);
    const sel = ask.selection, near = stage.states.map((s) => { let w = 999, e = -999, a = 999, n = -999; for (const r of s.rings) for (const [x, y] of r) { if (x > 0) continue; w = Math.min(w, x); e = Math.max(e, x); a = Math.min(a, y); n = Math.max(n, y); } return { id: s.id, name: s.name, rings: s.rings, w, e, s: a, n }; });
    const stateOf = (lon: number, lat: number) => near.find((s) => lon >= s.w && lon <= s.e && lat >= s.s && lat <= s.n && s.rings.some((r) => within([r], lon, lat)))?.id ?? "";
    type Shown = Issued & { st: string; u: number; v: number; uv: [number, number][]; wide: number };
    const list: Shown[] = raw.filter((w) => kinds.includes(w.kind)).flatMap((w) => {
      const st = stateOf(w.lon, w.lat);
      if (sel.kind === "states" ? !(sel.states.includes(st) || (!st && onMask(stage, w.lon, w.lat, 20))) : !onMask(stage, w.lon, w.lat, 20)) return [];
      const [u, v] = toBox(stage.box, w.lon, w.lat), uv = w.ring.map(([x, y]) => toBox(stage.box, x, y) as [number, number]), xs = uv.map((q) => q[0]);
      return [{ ...w, st, u, v, uv, wide: Math.max(...xs) - Math.min(...xs) }];
    });
    const tone = Object.fromEntries(kinds.map((k) => { const e = EVENTS.find((x) => x.event === KIND[k].event)!; return [k, vivid(pick(ask.colors, e.key, e.color), 0.6)]; })) as Record<WarnKind, string>;
    const times = Object.fromEntries(kinds.map((k) => [k, list.filter((w) => w.kind === k).map((w) => w.at)])) as Record<WarnKind, number[]>, bins = binsOf(from, to, tz), binned = bins.map((b) => kinds.map((k) => before(times[k], b.to - 1) - before(times[k], b.from - 1))), sums = binned.map((b) => b.reduce((a, n) => a + n, 0)), tallest = Math.max(1, ...sums), best = sums.indexOf(Math.max(...sums));
    const names = Object.fromEntries(stage.states.map((s) => [s.id, s.name])), by = new Map<string, number[]>();
    for (const w of list) if (w.st) by.set(w.st, [...(by.get(w.st) ?? []), w.at]);
    const states = [...by].map(([id, t]) => ({ name: names[id] ?? id, t })), race = states.length > 1, total = list.length, days = (to - from) / DAY;
    // Settled heights: how often each spot was warned, against the most-warned one.
    const hc = 640, hr = Math.round(hc * stage.depth), cw = 1500, ch = Math.round(cw * stage.depth), pile = (g: OffscreenCanvasRenderingContext2D, w: Shown) => { g.beginPath(); w.uv.forEach(([x, y], i) => (i ? g.lineTo(x * hc, y * hr) : g.moveTo(x * hc, y * hr))); g.fill(); };
    const sheet = () => { const g = new OffscreenCanvas(hc, hr).getContext("2d", { willReadFrequently: true })!; g.fillStyle = "#000"; g.fillRect(0, 0, hc, hr); g.globalCompositeOperation = "lighter"; g.fillStyle = "rgb(1,1,1)"; return g; };
    const test = sheet();
    for (const w of list) pile(test, w);
    const px = test.getImageData(0, 0, hc, hr).data;
    let most = 1;
    for (let i = 0; i < px.length; i += 4) most = Math.max(most, px[i]);
    const stain = Math.min(0.5, Math.max(0.05, 1 - 0.05 ** (1 / Math.max(2.5, most * 0.36)))), scope = sel.kind === "states" ? (sel.states.length > 40 ? "nationwide" : sel.states.length === 1 ? `in ${names[sel.states[0]]}` : "") : `within ${sel.miles} miles of ${sel.spot.name}`;
    return {
      title: only ? KIND[only].plural : kinds.length === 3 ? "Every Storm Warning" : kinds.map((k) => KIND[k].word).join(" and ") + " Warnings",
      sub: `Every one issued${scope ? ` ${scope}` : ""} ${span.words}`,
      notes: total ? [] : ["None were issued on this map in that stretch, and the video says so."],
      film(o) {
        const { width: W, height: H, seconds } = o, k0 = W / 1080, S = layout.stage, font = stage.fonts, run = Math.max(1, seconds - INTRO - HOLD);
        const color = document.createElement("canvas"), ink = color.getContext("2d")!, height = new Uint8Array(hc * hr), frame: Frame = { color, height };
        color.width = cw;
        color.height = ch;
        const scene = new DrapeScene({ ...onStage(stage, ask.values), lift: 0.62 * Number(ask.values.lift), frames: [frame], heightCols: hc, heightRows: hr, edges: [] });
        scene.resize(W, H);
        let up = sheet(), painted = 0, veil: HTMLCanvasElement | null = null;
        const at = list.map((w) => w.at), clock = (t: number) => from + (to - from) * clamp((t - INTRO) / run), secondOf = (ms: number) => INTRO + ((ms - from) / (to - from)) * run;
        /** Brings the painted land to exactly `n` warnings, whichever way the video is scrubbed. */
        const settle = (n: number) => {
          if (n === painted) return;
          if (n < painted) { ink.clearRect(0, 0, cw, ch); height.fill(0); up = sheet(); painted = 0; }
          ink.lineJoin = "round";
          ink.lineWidth = 1.6;
          for (; painted < n; painted++) { const w = list[painted]; pile(up, w); ink.beginPath(); w.uv.forEach(([x, y], i) => (i ? ink.lineTo(x * cw, y * ch) : ink.moveTo(x * cw, y * ch))); ink.fillStyle = alpha(tone[w.kind], stain); ink.fill(); ink.strokeStyle = alpha(mix(tone[w.kind], "#ffffff", 0.2), Math.min(0.6, stain * 1.6)); ink.stroke(); }
          const q = up.getImageData(0, 0, hc, hr).data;
          for (let i = 0; i < height.length; i++) height[i] = q[i * 4] ? 255 * (q[i * 4] / most) ** 0.72 : 0;
          scene.refresh();
        };
        // The loudest calls, kept far enough apart in time to be read.
        const calls: { w: Shown; t: number }[] = [];
        if (ask.values.calls) for (const tier of [2, 1]) for (const w of list) { const t = secondOf(w.at); if (w.tier === tier && calls.length < 9 && t < seconds - HOLD + 0.2 && calls.every((x) => Math.abs(x.t - t) > 2.1)) calls.push({ w, t }); }
        const rankAt = (ms: number) => states.map((s, i) => ({ i, n: before(s.t, ms) })).sort((a, b) => b.n - a.n || a.i - b.i);
        return {
          seconds,
          seek() {},
          draw(g, t) {
            const c: Ctx = { g, u: k0, font }, { u } = c, ms = clock(t), n = t < INTRO ? 0 : before(at, ms), done = t - INTRO - run;
            settle(n);
            backdrop(g, W, H);
            const slow = smooth(t / seconds);
            scene.render({ fit: stage.focus, frame: 0, time: t, top: 99, sweep: 1, rise: ease(t / 1.4), pitch: 0.12 + 0.5 * smooth(t / 3) + 0.08 * smooth(done / 2), bearing: -0.12 + 0.24 * slow, zoom: 1.02 + 0.03 * slow });
            g.drawImage(scene.canvas, 0, 0);
            g.save();
            g.beginPath();
            g.rect(0, 0, W, (S.y + S.h + 14) * u);
            g.clip();
            // Fresh warnings: white-hot, then their own color, then part of the land.
            g.lineJoin = "round";
            // On a wild day the rings shrink and only the newest keep one, so the shapes stay clear.
            const busy = before(at, ms) - before(at, clock(t - 1)), room = Math.min(1, 9 / Math.max(1, busy / 3));
            for (let i = n - 1; i >= Math.max(0, n - 320); i--) {
              const w = list[i], age = t - secondOf(w.at), life = w.tier === 2 ? 2.4 : 1.15;
              if (age > 2.5) break;
              if (age > life) continue;
              const k = 1 - age / life, col = mix(tone[w.kind], "#ffffff", 0.75 * k * k), path = new Path2D();
              w.uv.forEach(([x, y], j) => { const [X, Y] = scene.project(x, y, 0.006); if (j) path.lineTo(X, Y); else path.moveTo(X, Y); });
              path.closePath();
              g.fillStyle = alpha(col, (0.3 + 0.32 * room) * k); g.fill(path);
              g.strokeStyle = alpha(tone[w.kind], 0.24 * k); g.lineWidth = 9 * u; g.stroke(path);
              g.strokeStyle = alpha(col, Math.min(1, 1.4 * k)); g.lineWidth = (1.3 + 1.1 * room) * u; g.stroke(path);
              if (w.tier === 2 || (n - i <= 36 && (w.wide * 1080 < 60 || w.tier))) { const [X, Y] = scene.project(w.u, w.v, 0.006), r = (8 + (w.tier === 2 ? 96 : (w.tier ? 48 : 30) * (0.4 + 0.6 * room)) * ease(1 - k)) * u; g.beginPath(); g.ellipse(X, Y, r, r * 0.86, 0, 0, 7); g.strokeStyle = alpha(col, 0.85 * k); g.lineWidth = (w.tier ? 4.5 : 2.4) * u; g.stroke(); }
            }
            for (const { w, t: at0 } of calls) {
              const a = ease((t - at0) / 0.3) * (1 - smooth((t - at0 - 1.7) / 0.35));
              if (a <= 0) continue;
              const [X, Y] = scene.project(w.u, w.v, 0.006), text = KIND[w.kind].tags[w.tier === 2 ? 1 : 0], tw = 300 * u, x = Math.min(W - tw * 0.62, Math.max(tw * 0.62, X)), y = Math.max((S.y + 70) * u, Y - 62 * u);
              g.save();
              g.globalAlpha = a;
              g.strokeStyle = "#fff"; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(X, Y); g.lineTo(x, y + 26 * u); g.stroke();
              halo(c, text, x, y, { font: `800 ${34 * u}px ${font.display}`, color: "#fff", glow: tone[w.kind], width: 9 });
              halo(c, `${names[w.st] ?? ""} ${new Date(w.at).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`.trim().toUpperCase(), x, y + 24 * u, { font: `700 ${17 * u}px ${font.mono}`, color: mix(tone[w.kind], "#ffffff", 0.55), width: 6 });
              g.restore();
            }
            g.restore();
            g.drawImage((veil ??= shade(W, H, S.y, layout.panel)), 0, 0);
            titleBlock(c, layout.title * u, t, { kick: "National Weather Service · Warning counter", title: o.title, sub: o.sub, width: W });
            board(c, t, ms, n, done);
            foot(c, W, H, t, "National Weather Service warnings, Iowa Environmental Mesonet archive", stage.credit, stage.logo);
          },
          dispose: () => scene.dispose(),
        };
        function board(c: Ctx, t: number, ms: number, n: number, done: number) {
          const { g, u } = c, x = 40 * u, y = layout.panel * u, w = 1000 * u, h = 372 * u, a = ease((t - 0.5) / 0.8), L = x + 28 * u, R = x + w - 28 * u, end = smooth((done - 0.35) / 0.5), left = race ? w * 0.6 : w - 56 * u;
          const nums = kinds.map((k) => (t < INTRO ? 0 : before(times[k], ms)));
          g.save();
          g.globalAlpha = a;
          g.translate(0, (1 - a) * 40 * u);
          glass(c, x, y, w, h, only ? tone[only] : GOLD);
          g.textBaseline = "alphabetic";
          // The date, then the busiest stretch once everything is counted.
          const d = Math.min(ms, to - 1), say = (o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleString("en-US", { timeZone: tz, ...o }), day = days <= 32 ? [say({ month: "short", day: "numeric" }), `${say({ weekday: "long" })} ${say({ hour: "numeric" })}`] : [say({ month: "short", day: "numeric" }), say({ year: "numeric" })];
          for (const [q, one, two] of [[1 - end, day[0], day[1]], [end, total ? bins[best].full : "", total ? `Busiest: ${sums[best].toLocaleString("en-US")} warnings` : ""]] as const) {
            if (q <= 0.01) continue;
            g.save();
            g.globalAlpha = a * q;
            let s = 62; do g.font = `800 ${s * u}px ${font.display}`; while (g.measureText(one).width > w * 0.31 && s-- > 24);
            halo(c, one.toUpperCase(), R, y + 78 * u, { align: "right", font: `800 ${s * u}px ${font.display}`, color: "#fff", glow: GOLD, width: 4 });
            g.textAlign = "right"; g.font = `700 ${19 * u}px ${font.mono}`; g.fillStyle = GOLD; g.fillText(two.toUpperCase(), R, y + 112 * u, w * 0.34);
            g.restore();
          }
          if (kinds.length === 1) {
            const k = kinds[0], text = nums[0].toLocaleString("en-US"), tiers = [1, 2].map((q) => list.slice(0, n).filter((e) => e.tier === q).length), last = n ? t - secondOf(list[n - 1].at) : 9, kickUp = 1 + 0.035 * Math.max(0, 1 - last / 0.25);
            g.save();
            g.translate(L, y + 122 * u);
            g.scale(kickUp, kickUp);
            halo(c, text, 0, 0, { align: "left", font: `800 ${128 * u}px ${font.display}`, color: "#fff", glow: tone[k], width: 5 });
            g.font = `800 ${128 * u}px ${font.display}`;
            const tw = g.measureText(text).width;
            g.restore();
            g.textAlign = "left";
            const lx = L + tw + 22 * u, bits = [tiers[1] && KIND[k].top ? `${tiers[1]} ${KIND[k].top.replace(/y$/, tiers[1] === 1 ? "y" : "ies")}` : "", (KIND[k].top ? tiers[0] : tiers[0] + tiers[1]) ? `${KIND[k].top ? tiers[0] : tiers[0] + tiers[1]} ${KIND[k].mid}` : ""].filter(Boolean);
            g.font = `700 ${24 * u}px ${font.body}`; g.fillStyle = tone[k]; g.fillText(nums[0] === 1 ? "warning" : "warnings", lx, y + (bits.length > 1 ? 66 : 88) * u);
            g.font = `600 ${21 * u}px ${font.body}`; g.fillStyle = TEXT; bits.forEach((b, i) => g.fillText(b, lx, y + (bits.length > 1 ? 94 + i * 27 : 118) * u, x + w * 0.66 - lx));
          } else kinds.forEach((k, i) => {
            const cw0 = (w * 0.64) / kinds.length, cx = L + cw0 * i, text = nums[i].toLocaleString("en-US"); let s = 78; do g.font = `800 ${s * u}px ${font.display}`; while (g.measureText(times[k].length.toLocaleString("en-US")).width > cw0 - 18 * u && s-- > 30);
            halo(c, text, cx, y + 86 * u, { align: "left", font: `800 ${s * u}px ${font.display}`, color: "#fff", glow: tone[k], width: 4 });
            g.textAlign = "left"; g.fillStyle = tone[k]; g.font = `700 ${21 * u}px ${font.body}`; g.fillText(KIND[k].word, cx, y + 118 * u, cw0 - 14 * u);
          });
          // Bars: every day (or week, or month), filling as its warnings come in.
          const top = y + 158 * u, bh = 150 * u, base = top + bh, gap = Math.min(8 * u, (left / bins.length) * 0.22), bw = (left - gap * (bins.length - 1)) / bins.length;
          g.fillStyle = "rgba(255,255,255,0.14)"; g.fillRect(L, base, left, 1.5 * u);
          bins.forEach((b, i) => {
            const bx = L + i * (bw + gap), live = t >= INTRO && ms >= b.from, now = live && ms < b.to && done < 0, top0 = i === best && end > 0;
            let yy = base;
            g.fillStyle = "rgba(255,255,255,0.045)"; g.beginPath(); g.roundRect(bx, top, bw, bh, Math.min(6 * u, bw / 3)); g.fill();
            if (live) kinds.forEach((k, j) => {
              const v = before(times[k], Math.min(ms, b.to - 1)) - before(times[k], b.from - 1), hh = (v / tallest) * (bh - 26 * u);
              if (!v || !binned[i][j]) return;
              g.fillStyle = tone[k]; g.globalAlpha = a * (end > 0 && !top0 ? 1 - 0.45 * end : 1);
              if (now || top0) { g.shadowColor = tone[k]; g.shadowBlur = 16 * u; }
              g.beginPath(); g.roundRect(bx, yy - hh, bw, hh, j === kinds.length - 1 || kinds.length === 1 ? [Math.min(5 * u, bw / 3), Math.min(5 * u, bw / 3), 0, 0] : 0); g.fill();
              g.shadowBlur = 0; g.globalAlpha = a;
              yy -= hh;
            });
            const sum = live ? nums.length && kinds.reduce((q, k) => q + before(times[k], Math.min(ms, b.to - 1)) - before(times[k], b.from - 1), 0) : 0;
            g.textAlign = "center";
            if (sum && bw > 24 * u) { g.font = `800 ${Math.min(23, (bw / u) * 0.5 + 6) * u}px ${font.display}`; g.fillStyle = now || top0 ? "#fff" : "#d5dcf0"; g.fillText(sum.toLocaleString("en-US"), bx + bw / 2, yy - 7 * u, bw + gap); }
            if (b.label && (bins.length <= 16 || i % 2 === 0 || days > 32)) { g.font = `700 ${15 * u}px ${font.mono}`; g.fillStyle = now ? GOLD : "#aeb9d6"; g.fillText(b.label, bx + bw / 2, base + 24 * u, Math.max(bw + gap, 30 * u)); }
          });
          if (!total) { g.textAlign = "center"; g.font = `600 ${26 * u}px ${font.body}`; g.fillStyle = TEXT; g.fillText("None were issued here in this stretch.", L + left / 2, top + bh / 2); }
          // The states trade places as their storms come through.
          if (race) {
            const rx = L + left + 36 * u, rw = R - rx, rows = Math.min(5, states.length), hh = (h - 176 * u) / rows, mixAt = [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((b) => rankAt(clock(t - b))), pos = new Map<number, number>(), latest = mixAt[0], lead = Math.max(1, latest[0].n);
            mixAt.forEach((l) => l.forEach((s, r) => pos.set(s.i, (pos.get(s.i) ?? 0) + Math.min(r, rows + 0.6) / mixAt.length)));
            g.textAlign = "left"; g.font = `700 ${16 * u}px ${font.mono}`; g.fillStyle = GOLD; g.fillText("MOST WARNINGS", rx, y + 160 * u);
            g.save();
            g.beginPath(); g.rect(rx - 20 * u, y + 164 * u, rw + 40 * u, h - 170 * u); g.clip();
            for (const s of latest) {
              const p = pos.get(s.i)!;
              if (!s.n || p > rows) continue;
              const yy = y + 168 * u + p * hh, col = only ? tone[only] : GOLD;
              g.globalAlpha = a * clamp((rows - p) * 1.6);
              g.fillStyle = alpha(col, 0.2); g.beginPath(); g.roundRect(rx, yy + 2 * u, rw, hh - 5 * u, 6 * u); g.fill();
              const f = g.createLinearGradient(rx, 0, rx + rw, 0); f.addColorStop(0, alpha(col, 0.35)); f.addColorStop(1, alpha(col, 0.95)); g.fillStyle = f; g.beginPath(); g.roundRect(rx, yy + 2 * u, Math.max(8 * u, (rw * s.n) / lead), hh - 5 * u, 6 * u); g.fill();
              const line = yy + hh / 2 + 7 * u;
              g.font = `800 ${23 * u}px ${font.display}`; g.lineWidth = 5 * u; g.lineJoin = "round"; g.strokeStyle = "rgba(5,9,20,0.8)"; g.fillStyle = "#fff";
              g.textAlign = "left"; g.strokeText(states[s.i].name, rx + 10 * u, line, rw * 0.72); g.fillText(states[s.i].name, rx + 10 * u, line, rw * 0.72);
              g.textAlign = "right"; g.strokeText(s.n.toLocaleString("en-US"), rx + rw - 10 * u, line); g.fillText(s.n.toLocaleString("en-US"), rx + rw - 10 * u, line);
            }
            g.restore();
          }
          g.restore();
        }
      },
    };
  },
});
export const tornadoCount = counter("TO"), stormCount = counter("SV"), floodCount = counter("FF"), warningCount = counter(null);
