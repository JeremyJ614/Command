/** Storm Report Heat Grid (poster): a glass column over every honeycomb cell with reports, standing on the 3D map. */
import { GOLD, TEXT, alpha, clamp, ease, halo, panel as glass, smooth, type Ctx } from "../broadcast";
import { toBox } from "../geo";
import { paintAreas, vivid } from "../maps/areas";
import { heading, ranks } from "../maps/board";
import { drapeAreas } from "../maps/build";
import { mapFilm, townsOver } from "../maps/film";
import { tile } from "../painted";
import { REPORTS, loadReports, onMask, reportColor, type Report, type ReportKind } from "../severe";
import { mix } from "../sky/kit";
import { loadStage, mapLayout, type Stage } from "../stage";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

/** Bottom to top in a column: what does the most harm sits on top, where it's seen. */
const ORDER: ReportKind[] = ["snow", "flood", "wind", "hail", "funnel", "tornado"];
const share = (v: number) => (v > 0 && v < 0.01 ? "Under 1%" : `${Math.round(v * 100)}%`);
type Cell = { u: number; v: number; n: number; by: Map<ReportKind, number>; where: string; at: Map<string, number> };

/** Reports gathered into honeycomb cells sized to the map, so a state gets a finer comb than the country. */
function comb(stage: Stage, reports: Report[], r: number): Cell[] {
  const w = r * Math.sqrt(3), h = r * 1.5, cells = new Map<string, Cell>();
  for (const x of reports) {
    const [u, v0] = toBox(stage.box, x.lon, x.lat), v = v0 * stage.depth, row = Math.round(v / h);
    let best = "", near = Infinity, cu = 0, cv = 0;
    for (const j of [row - 1, row, row + 1]) {
      const off = j & 1 ? w / 2 : 0, i = Math.round((u - off) / w), a = i * w + off, b = j * h, d = (a - u) ** 2 + (b - v) ** 2;
      if (d < near) { near = d; best = `${i},${j}`; cu = a; cv = b; }
    }
    const c = cells.get(best) ?? { u: cu, v: cv / stage.depth, n: 0, by: new Map(), where: "", at: new Map() };
    cells.set(best, c);
    c.n++;
    c.by.set(x.kind, (c.by.get(x.kind) ?? 0) + 1);
    // "3 NNE Dayton" is a report near Dayton.
    const town = x.city.replace(/^\d+(\.\d+)? [NSEW]{1,3} /i, ""), key = stage.states.some((s) => s.id === x.st) ? `${town}, ${x.st}` : `Off ${town}`;
    c.at.set(key, (c.at.get(key) ?? 0) + 1);
  }
  return [...cells.values()].map((c) => ({ ...c, where: [...c.at].sort((a, b) => b[1] - a[1])[0][0] }));
}

export const heatGrid: Studio = {
  area: LOWER_48,
  seconds: { choices: [10, 15, 20], value: 15 },
  options: [
    { key: "hours", label: "Reports from the last", kind: "choice", choices: [{ value: "12", label: "12 hours" }, { value: "24", label: "24 hours" }, { value: "48", label: "2 days" }, { value: "168", label: "7 days" }], value: "24" },
    { key: "kinds", label: "Reports to count", kind: "many", choices: (Object.keys(REPORTS) as ReportKind[]).map((value) => ({ value, label: REPORTS[value].label })), value: ["tornado", "hail", "wind"] },
    { key: "tall", label: "Column height", kind: "range", min: 0.4, max: 1.8, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const hours = Number(ask.values.hours), kinds = ask.values.kinds as ReportKind[];
    if (!kinds.length) throw new Error("Tick at least one kind of report to count.");
    const loading = loadReports(hours);
    loading.catch(() => {});
    const layout = mapLayout(ask.ratio, 250), stage = await loadStage({ selection: ask.selection, style: ask.style, layout, detail: ask.detail }, progress);
    progress("Counting the reports", 0.92);
    const reports = (await loading).filter((r) => kinds.includes(r.kind) && onMask(stage, r.lon, r.lat, 20));
    const span = stage.focus[2] - stage.focus[0], R = span / (hours > 48 ? 96 : 74), cells = comb(stage, reports, R), most = Math.max(1, ...cells.map((c) => c.n));
    const shown = ORDER.filter((k) => kinds.includes(k)).reverse(), color = Object.fromEntries(ORDER.map((k) => [k, reportColor(k, ask.colors)])) as Record<ReportKind, string>, count = (k: ReportKind) => reports.filter((r) => r.kind === k).length;
    const byState = new Map<string, number>();
    // Marine zones ("AT", "GM") are offshore, not states.
    for (const r of reports) if (stage.states.some((s) => s.id === r.st)) byState.set(r.st, (byState.get(r.st) ?? 0) + 1);
    const lead = [...byState].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ name: stage.states.find((s) => s.id === id)?.name ?? id, n }));
    const when = hours > 48 ? "the last 7 days" : hours === 48 ? "the last 2 days" : `the last ${hours} hours`, painted = paintAreas(stage, []);
    return {
      title: reports.length ? `${reports.length.toLocaleString("en-US")} Storm ${reports.length === 1 ? "Report" : "Reports"}` : "No Storm Reports",
      sub: lead.length ? `${lead[0].name} leads with ${lead[0].n.toLocaleString("en-US")} in ${when}` : `Nothing reported here in ${when}`,
      notes: [reports.length ? "" : "No reports of these kinds, and the graphic says so. Try more days or more kinds.", stage.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film(o) {
        const grown = (c: Cell, t: number) => (o.page ? 1 : ease((t - 1.5 - ((c.u - stage.focus[0]) / span) * 1.9) / 0.95));
        return mapFilm({
          ...o, stage, scene: drapeAreas(stage, painted, ask.values), top: 0, pitch: 0.8, labels: reports.length ? 0 : 8,
          kick: `Storm reports · Last ${hours > 24 ? `${hours / 24} days` : `${hours} hours`}`, source: `NWS storm reports via Iowa State Mesonet · ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`,
          places: townsOver(stage, () => -1, () => "#ffffff"),
          over: (c, t, at) => columns(c, t, at, { stage, cells, R, most, color, grown, tall: Number(ask.values.tall) * (o.height / o.width > 1.5 ? 1.25 : 1) }),
          panel(c, b, t) {
            const { u } = c, gap = 12 * u, few = shown.slice(0, 6), cols = few.length > 3 ? 3 : few.length, lw = b.w * 0.56, rows = Math.ceil(few.length / cols), tw = (lw - gap * (cols - 1)) / cols, th = (b.h - gap * (rows - 1)) / rows;
            few.forEach((k, i) => tile(c, b.x + (i % cols) * (tw + gap), b.y + Math.floor(i / cols) * (th + gap), tw, th, t - 1 - i * 0.12, { k: REPORTS[k].label, v: count(k).toLocaleString("en-US"), sub: reports.length ? `${share(count(k) / reports.length)} of reports` : "None", color: color[k] }, rows > 1 ? 46 : 84));
            const x = b.x + lw + gap, w = b.w - lw - gap;
            glass(c, x, b.y, w, b.h, GOLD);
            heading(c, { x, y: b.y, w, h: b.h }, "Most reports", "BY STATE");
            if (lead.length) ranks(c, { x: x + 24 * u, y: b.y + 52 * u, w: w - 48 * u, h: b.h - 66 * u }, t - 1.2, lead.slice(0, 5).map((l, i) => ({ label: l.name, value: l.n, text: l.n.toLocaleString("en-US"), color: mix(GOLD, "#ff7a3d", i * 0.18) })));
            else {
              c.g.font = `500 ${22 * u}px ${c.font.body}`;
              c.g.fillStyle = alpha(TEXT, 0.8);
              c.g.textAlign = "left";
              c.g.fillText("No state has any yet.", x + 24 * u, b.y + 92 * u);
            }
          },
        });
      },
    };
  },
};

type Grid = { stage: Stage; cells: Cell[]; R: number; most: number; color: Record<ReportKind, string>; grown: (c: Cell, t: number) => number; tall: number };
function columns(c: Ctx, t: number, at: (u: number, v: number) => [number, number], o: Grid) {
  const { g, u, font } = c, { stage, R } = o, S = stage.layout.stage, up = S.h * 0.36 * u * o.tall;
  const list = o.cells.map((x) => ({ x, k: o.grown(x, t), p: at(x.u, x.v) })).filter((q) => q.k > 0).sort((a, b) => a.p[1] - b.p[1]);
  const tops: { x: Cell; px: number; py: number; k: number }[] = [];
  for (const { x, k, p } of list) {
    // The six corners are placed on the ground by the camera, so columns turn and shrink with the land.
    const pts = Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 3) * i + Math.PI / 6; return at(x.u + Math.cos(a) * R * 0.86, x.v + (Math.sin(a) * R * 0.86) / stage.depth); });
    const wide = Math.abs(pts[0][0] - pts[3][0]), full = (10 * u + up * Math.pow(x.n / o.most, 0.62)) * k, lit = ORDER.filter((q) => x.by.has(q)), main = o.color[lit[lit.length - 1]];
    g.save();
    g.globalCompositeOperation = "lighter";
    const pool = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], wide * 2.6);
    pool.addColorStop(0, alpha(main, 0.42 * k));
    pool.addColorStop(1, alpha(main, 0));
    g.fillStyle = pool;
    g.fillRect(p[0] - wide * 2.6, p[1] - wide * 2.6, wide * 5.2, wide * 5.2);
    g.restore();
    let low = 0;
    for (const kind of lit) {
      const h = full * (x.by.get(kind)! / x.n), col = vivid(o.color[kind], 0.36);
      pts.forEach((a, i) => {
        const b = pts[(i + 1) % 6], mx = (a[0] + b[0]) / 2 - p[0], my = (a[1] + b[1]) / 2 - p[1];
        if (my <= 0.01) return; // a wall on the far side
        const side = clamp(0.5 + mx / wide), wall = g.createLinearGradient(0, p[1] - low - h, 0, p[1] - low);
        wall.addColorStop(0, alpha(mix(col, "#ffffff", 0.22 - side * 0.22), 0.94));
        wall.addColorStop(1, alpha(mix(col, "#02040a", 0.42 + side * 0.34), 0.92));
        g.fillStyle = wall;
        g.beginPath();
        g.moveTo(a[0], a[1] - low);
        g.lineTo(b[0], b[1] - low);
        g.lineTo(b[0], b[1] - low - h);
        g.lineTo(a[0], a[1] - low - h);
        g.fill();
      });
      low += h;
    }
    g.beginPath();
    pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1] - low) : g.moveTo(q[0], q[1] - low)));
    g.closePath();
    g.fillStyle = mix(vivid(main, 0.5), "#ffffff", 0.34 + 0.14 * Math.sin(t * 2 + x.u * 40));
    g.fill();
    g.lineWidth = 1.3 * u;
    g.strokeStyle = "rgba(255,255,255,0.88)";
    g.stroke();
    // A glint climbs the tall ones as they land.
    const glint = smooth((k - 0.7) / 0.3) * (1 - smooth((t - 4.6) / 1));
    if (glint > 0 && x.n > o.most * 0.3) {
      g.save();
      g.globalCompositeOperation = "lighter";
      const ray = g.createLinearGradient(0, p[1] - low - 90 * u, 0, p[1] - low);
      ray.addColorStop(0, alpha(main, 0));
      ray.addColorStop(1, alpha(main, 0.6 * glint));
      g.fillStyle = ray;
      g.fillRect(p[0] - wide / 2, p[1] - low - 90 * u, wide, 90 * u);
      g.restore();
    }
    tops.push({ x, px: p[0], py: p[1] - low, k });
  }
  // The busiest places are named, and names keep clear of each other.
  const taken: number[][] = [], seen = new Set<string>();
  g.textAlign = "center";
  for (const q of [...tops].sort((a, b) => b.x.n - a.x.n)) {
    if (taken.length >= 5) break;
    if (seen.has(q.x.where) || q.k < 0.98) continue;
    seen.add(q.x.where);
    const name = q.x.where.toUpperCase();
    g.font = `700 ${19 * u}px ${font.mono}`;
    const w = Math.max(g.measureText(name).width, 80 * u) + 16 * u, x = Math.min(1064 * u - w / 2, Math.max(16 * u + w / 2, q.px)), y = q.py - 16 * u;
    if (y - 72 * u < S.y * u || taken.some(([a, b, ww]) => Math.abs(a - x) < (ww + w) / 2 && Math.abs(b - y) < 84 * u)) continue;
    taken.push([x, y, w]);
    const pop = ease((t - 4 - taken.length * 0.14) / 0.5);
    if (pop <= 0) continue;
    g.save();
    g.globalAlpha = pop;
    halo(c, String(q.x.n), x, y - 22 * u, { font: `800 ${46 * u}px ${font.display}`, color: "#ffffff", glow: GOLD, width: 8 });
    halo(c, name, x, y, { font: `700 ${19 * u}px ${font.mono}`, color: TEXT, width: 6 });
    g.restore();
  }
}
