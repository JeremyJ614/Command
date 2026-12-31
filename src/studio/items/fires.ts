/** Five Biggest Fires: The Flyover (video): the country's embers first, then a countdown of flights around each fire's official edge, burning. */
import { backdrop, shade } from "../backdrop";
import { GOLD, clamp, ease, halo, panel as glass, pulse, smooth, titleBlock, alpha, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { flames, smoke, sparksOn } from "../fire";
import { toBox } from "../geo";
import { polygonsOf, type Geometry } from "../maps/areas";
import { onStage } from "../maps/build";
import { DrapeScene, type Frame } from "../maps/scene";
import { foot } from "../painted";
import { milesApart } from "../scans";
import { rng } from "../sky/kit";
import { loadStage, mapLayout, tracePath, type Stage } from "../stage";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

const HOST = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/", WHAT = "The interagency fire center";
type Props = { poly_IncidentName?: string; poly_GISAcres?: number; attr_IncidentSize?: number; attr_POOState?: string; attr_PercentContained?: number | null; attr_FireDiscoveryDateTime?: number | null; attr_IrwinID?: string; attr_FireCause?: string | null; OBJECTID: number };
type Fire = { name: string; acres: number; state: string; contained: number | null; since: number | null; cause: string; rings: [number, number][][]; lon: number; lat: number; miles: number };
const PLACES: [string, number][] = [["Manhattan", 22.7], ["Washington, D.C.", 61], ["Seattle", 84], ["Atlanta", 135], ["Chicago", 228], ["New York City", 300], ["Dallas", 340], ["Los Angeles", 469], ["Houston", 640], ["Rhode Island", 1034], ["Delaware", 1949]];
/** How big that is, against a place people can picture. */
export function sizeOf(acres: number) {
  const mi = acres / 640, [name, a] = PLACES.reduce((m, p) => (Math.abs(Math.log(mi / p[1])) < Math.abs(Math.log(mi / m[1])) ? p : m)), r = mi / a;
  return r > 1.7 ? `About ${Math.round(r)} times the size of ${name}` : r > 1.12 ? `Bigger than ${name}` : r > 0.88 ? `About the size of ${name}` : r > 0.4 ? `${r > 0.62 ? "Three quarters" : "Half"} the size of ${name}` : `${Math.round(mi)} square miles`;
}
const nice = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])\w/g, (m) => m.toUpperCase()) : s).trim();

async function biggest(now: boolean, most: number): Promise<Fire[]> {
  const layer = `${HOST}WFIGS_Interagency_Perimeters_${now ? "Current" : "YearToDate"}/FeatureServer/0/query?`, fields = "OBJECTID,poly_IncidentName,poly_GISAcres,attr_IncidentSize,attr_POOState,attr_PercentContained,attr_FireDiscoveryDateTime,attr_IrwinID,attr_FireCause";
  const where = `poly_GISAcres>${now ? 200 : 5000} AND attr_IncidentTypeCategory='WF' AND attr_POOState NOT IN ('US-AK','US-HI')${now ? " AND (attr_PercentContained<100 OR attr_PercentContained IS NULL)" : ""}`;
  const list = await getJson<{ features?: { attributes: Props }[] }>(layer + new URLSearchParams({ where, outFields: fields, orderByFields: "poly_GISAcres DESC", resultRecordCount: "24", returnGeometry: "false", f: "json" }), WHAT, 30);
  if (!list.features) throw new Error("The interagency fire center didn't answer. Try again in a minute.");
  const seen = new Set<string>(), top = list.features.map((f) => f.attributes).filter((a) => { const k = a.attr_IrwinID || `${a.poly_IncidentName}${a.attr_POOState}`; return seen.has(k) ? false : !!seen.add(k); }).slice(0, most);
  if (!top.length) return [];
  const shapes = await getJson<{ features?: { properties: Props; geometry: Geometry }[] }>(layer + new URLSearchParams({ where: `OBJECTID IN (${top.map((a) => a.OBJECTID).join(",")})`, outFields: "OBJECTID", maxAllowableOffset: "0.0012", geometryPrecision: "4", f: "geojson" }), WHAT, 30);
  return top.flatMap((a): Fire[] => {
    const all = polygonsOf(shapes.features?.find((f) => f.properties.OBJECTID === a.OBJECTID)?.geometry as Geometry).map((p) => p[0] as [number, number][]), span = (r: [number, number][]) => { const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]); return [xs.reduce((m, v) => Math.min(m, v)), ys.reduce((m, v) => Math.min(m, v)), xs.reduce((m, v) => Math.max(m, v)), ys.reduce((m, v) => Math.max(m, v))]; };
    if (!all.length) return [];
    // Tiny outlying burns would only blur the edge from the air.
    const area = (r: [number, number][]) => { const [w, s, e, n] = span(r); return (e - w) * (n - s); }, big = Math.max(...all.map(area)), rings = all.filter((r) => area(r) > big * 0.002).sort((p, q) => area(q) - area(p)).slice(0, 40), [w, s, e, n] = span(rings.flat()), lon = (w + e) / 2, lat = (s + n) / 2;
    return [{ name: nice(a.poly_IncidentName ?? "Unnamed"), acres: Math.round(a.poly_GISAcres || a.attr_IncidentSize || 0), state: (a.attr_POOState ?? "").replace("US-", ""), contained: a.attr_PercentContained ?? null, since: a.attr_FireDiscoveryDateTime ?? null, cause: a.attr_FireCause ?? "", rings, lon, lat, miles: Math.max(milesApart(s, lon, n, lon), milesApart(lat, w, lat, e)) / 2 }];
  });
}

/** The burned ground: black at the heart, veined with embers, hottest at the edge. */
function scar(stage: Stage, rings: [number, number][][], cols: number, rows: number): Frame {
  const W = 1200, H = Math.round(W * stage.depth), color = document.createElement("canvas"), g = color.getContext("2d")!, path = new Path2D(), r = rng(9);
  color.width = W;
  color.height = H;
  for (const ring of rings) tracePath(path, stage.box, ring, W, H);
  g.save();
  g.clip(path);
  g.fillStyle = "rgba(16,7,5,0.9)";
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "lighter";
  const f = stage.focus, fx = f[0] * W, fw = (f[2] - f[0]) * W, fy = f[1] * H, fh = (f[3] - f[1]) * H;
  for (let i = 0; i < 520; i++) { const x = fx + r() * fw, y = fy + r() * fh, s = 5 + r() * r() * 60, q = g.createRadialGradient(x, y, 0, x, y, s), a = 0.05 + r() * 0.13; q.addColorStop(0, `rgba(255,${70 + r() * 70},16,${a})`); q.addColorStop(1, "rgba(120,20,0,0)"); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); }
  for (const [w, col] of [[64, "rgba(255,70,8,0.10)"], [34, "rgba(255,92,14,0.2)"], [15, "rgba(255,150,40,0.42)"]] as const) { g.lineWidth = w; g.strokeStyle = col; g.lineJoin = "round"; g.stroke(path); }
  g.restore();
  return { color, height: new Uint8Array(cols * rows) };
}

export const fires: Studio = {
  area: "none",
  seconds: { choices: [25, 35, 50], value: 35 },
  options: [
    { key: "when", label: "Which fires", kind: "choice", choices: [{ value: "year", label: "Biggest this year" }, { value: "now", label: "Burning right now" }], value: "year" },
    { key: "count", label: "How many", kind: "range", min: 1, max: 5, step: 1, value: 5 },
    { key: "smoke", label: "Smoke", kind: "toggle", value: true },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1.3 },
  ],
  async gather(ask, progress) {
    progress("Reading the official fire maps", 0.03);
    const now = ask.values.when === "now", top = await biggest(now, Number(ask.values.count)), layout = mapLayout(ask.ratio, 292);
    if (!top.length) throw new Error(now ? "No large fire with an official map is burning in the lower 48 right now. Choose Biggest this year." : "No large fires are on the official map yet this year.");
    const wide = await loadStage({ selection: LOWER_48, style: ask.style, layout, detail: ask.detail }, (l, p) => progress(l, 0.05 + 0.2 * p)), parts: { fire: Fire; rank: number; stage: Stage }[] = [];
    for (let i = top.length - 1; i >= 0; i--) { const x = top[i]; parts.push({ fire: x, rank: i + 1, stage: await loadStage({ selection: { kind: "spot", spot: { name: x.name, lat: x.lat, lon: x.lon }, miles: Math.round(Math.max(3, x.miles * 1.12)) }, style: ask.style, layout, detail: ask.detail && top.length < 3 }, (l, p) => progress(`${l}: ${x.name}`, 0.25 + (0.72 * (parts.length + p)) / top.length)) }); }
    const names = Object.fromEntries(wide.states.map((s) => [s.id, s.name])), total = top.reduce((a, x) => a + x.acres, 0), year = new Date(top[0].since ?? Date.now()).getFullYear(), n = top.length, count = ["", "The Biggest Fire", "Two Biggest Fires", "Three Biggest Fires", "Four Biggest Fires", "Five Biggest Fires"][n];
    return {
      title: count.replace("The B", "B"),
      sub: `${now ? "Burning now" : `The lower 48 in ${year}`}: ${total.toLocaleString("en-US")} acres between ${n === 1 ? "its edges" : "them"}, led by ${top[0].name} in ${names[top[0].state] ?? top[0].state}`,
      notes: ["Alaska and Hawaii are left out, so every fire is on the same map."],
      film(o) {
        const { width: W, height: H, seconds } = o, k0 = W / 1080, S = layout.stage, font = wide.fonts, cols = 60, open = 3.4, each = (seconds - open) / n;
        const plain = (s: Stage): Frame => { const c = document.createElement("canvas"); c.width = c.height = 2; return { color: c, height: new Uint8Array(cols * Math.round(cols * s.depth)) }; };
        const build = (s: Stage, f: Frame) => { const sc = new DrapeScene({ ...onStage(s, ask.values), mask: new Uint8Array(s.cols * s.rows).fill(255), lift: 0, frames: [f], heightCols: cols, heightRows: Math.round(cols * s.depth), edges: [] }); sc.resize(W, H); return sc; };
        // One 3D map lives at a time: six at once is more than a phone should hold.
        let held: { i: number; scene: DrapeScene } | null = null;
        const sceneOf = (i: number) => { if (held?.i !== i) { held?.scene.dispose(); const p = parts[i]; held = { i, scene: i < 0 ? build(wide, plain(wide)) : build(p.stage, scar(p.stage, p.fire.rings, cols, Math.round(cols * p.stage.depth))) }; } return held!.scene; };
        const shapes = parts.map((p) => p.fire.rings.map((r) => r.map(([x, y]) => toBox(p.stage.box, x, y) as [number, number]))), burns = shapes.map((r, i) => sparksOn(r, 520, 5 + i)), spots = parts.map((p) => toBox(wide.box, p.fire.lon, p.fire.lat));
        let veil: HTMLCanvasElement | null = null;
        return {
          seconds,
          seek() {},
          draw(g, t) {
            const c: Ctx = { g, u: k0, font }, { u } = c, i = t < open ? -1 : Math.min(n - 1, Math.floor((t - open) / each)), q = i < 0 ? 0 : t - open - i * each, p = parts[Math.max(0, i)];
            backdrop(g, W, H);
            const scene = sceneOf(i);
            if (i < 0) { const z = smooth((t - 2.3) / 1.1), f = wide.focus, [tx, ty] = spots[0], half = [(f[2] - f[0]) / 2, (f[3] - f[1]) / 2], s = 0.13 ** z, cx = (f[0] + f[2]) / 2 + (tx - (f[0] + f[2]) / 2) * smooth(z * 1.6), cy = (f[1] + f[3]) / 2 + (ty - (f[1] + f[3]) / 2) * smooth(z * 1.6); scene.render({ fit: [cx - half[0] * s, cy - half[1] * s, cx + half[0] * s, cy + half[1] * s], frame: 0, time: t, top: 99, sweep: 1, rise: ease(t / 1.4), pitch: 0.4 * ease(t / 1.6) + 0.3 * z, bearing: 0, zoom: 1.02 }); }
            else { const e = clamp(q / each), dirn = i % 2 ? -1 : 1, near = 1 - ease(q / 1.6); scene.render({ fit: p.stage.focus, frame: 0, time: t, top: 99, sweep: smooth((q - 0.1) / 1.1), rise: 1, pitch: 0.5 + 0.55 * ease(q / 1.8), bearing: dirn * (0.62 - 1.05 * smooth(e * 0.5 + e * e * 0.5)), zoom: 1.2 + 0.12 * e - 0.6 * near }); }
            g.drawImage(scene.canvas, 0, 0);
            g.save();
            g.beginPath();
            g.rect(0, 0, W, (S.y + S.h + 14) * u);
            g.clip();
            const at = (x: number, y: number, h?: number) => scene.project(x, y, h ?? 0.003);
            if (i < 0) parts.forEach((x, j) => {
              const a = ease((t - 0.7 - j * 0.16) / 0.5) * (j === 0 ? 1 : 1 - smooth((t - 2.3) / 0.5)), [X, Y] = at(...spots[j]);
              if (a <= 0) return;
              pulse(c, X, Y, t, j * 0.2, a);
              flames(c, () => [X, Y], burns[j].slice(0, 11), t, 30, a * 0.55);
              g.save();
              g.globalAlpha = a * (1 - smooth((t - 2.3) / 0.5));
              halo(c, `${x.rank}`, X, Y - 58 * u, { font: `800 ${50 * u}px ${font.display}`, color: "#fff", glow: "#ff7a2a", width: 9 });
              g.restore();
            });
            else {
              const lit = smooth((q - 0.5) / 1.3), edge = new Path2D();
              for (const r of shapes[i]) { r.forEach(([x, y], j) => { const [X, Y] = at(x, y); if (j) edge.lineTo(X, Y); else edge.moveTo(X, Y); }); edge.closePath(); }
              if (ask.values.smoke) smoke(c, at, burns[i], t, 34, lit);
              g.save();
              g.lineJoin = "round";
              g.globalCompositeOperation = "lighter";
              const flick = 0.8 + 0.2 * Math.sin(t * 9) * Math.sin(t * 5.3);
              for (const [w, col, b] of [[9, "rgba(255,72,10,0.42)", 30], [4, "rgba(255,140,40,0.9)", 16], [1.6, "rgba(255,240,190,0.95)", 0]] as const) { g.globalAlpha = lit * flick; g.strokeStyle = col; g.lineWidth = w * u; g.shadowColor = "#ff5a14"; g.shadowBlur = b * u; g.stroke(edge); }
              g.restore();
              flames(c, at, burns[i], t, 25, lit);
              // The rank stands over the land for a moment, then makes room.
              const big = ease((q - 0.25) / 0.45) * (1 - smooth((q - 1.6) / 0.5));
              if (big > 0) { g.save(); g.globalAlpha = big; const s = 1.5 - 0.5 * ease((q - 0.25) / 0.45); g.translate(540 * u, (S.y + S.h * 0.48) * u); g.scale(s, s); halo(c, `#${p.rank}`, 0, 0, { font: `800 ${230 * u}px ${font.display}`, color: "#fff", glow: "#ff6a1a", width: 18 }); g.restore(); }
              if (q < 0.5) { g.fillStyle = `rgba(255,150,60,${0.85 * (1 - ease(q / 0.5))})`; g.fillRect(0, 0, W, H); }
            }
            g.restore();
            g.drawImage((veil ??= shade(W, H, S.y, layout.panel)), 0, 0);
            titleBlock(c, layout.title * u, t, { kick: now ? "Wildfires · Burning now" : `Wildfires · ${year}`, title: o.title, sub: o.sub, width: W });
            board(c, t, i, q);
            foot(c, W, H, t, "National Interagency Fire Center, official fire perimeters", (i < 0 ? wide : p.stage).credit, wide.logo);
          },
          dispose() { held?.scene.dispose(); held = null; },
        };
        function board(c: Ctx, t: number, i: number, q: number) {
          const { g, u } = c, x = 40 * u, y = layout.panel * u, w = 1000 * u, h = 194 * u, a = ease((t - 0.8) / 0.7), p = parts[Math.max(0, i)], f = p.fire, hot = "#ff7a2a", inn = i < 0 ? 0 : ease((q - 0.35) / 0.6);
          g.save();
          g.globalAlpha = a;
          glass(c, x, y, w, h, hot);
          g.textBaseline = "alphabetic";
          if (i < 0) {
            g.textAlign = "left";
            g.font = `700 ${19 * u}px ${font.mono}`; g.fillStyle = GOLD; g.fillText("ACRES BURNED BY THESE FIRES", x + 28 * u, y + 46 * u);
            halo(c, Math.round(total * smooth((t - 0.8) / 1.5)).toLocaleString("en-US"), x + 28 * u, y + 142 * u, { align: "left", font: `800 ${104 * u}px ${font.display}`, color: "#fff", glow: hot, width: 4 });
          } else {
            g.globalAlpha = a * inn;
            g.translate((1 - inn) * 60 * u, 0);
            const cx = x + w - 100 * u, cy = y + h / 2 - 8 * u, R = 58 * u, right = f.contained === null ? 24 * u : 210 * u;
            g.textAlign = "left";
            g.font = `700 ${18 * u}px ${font.mono}`; g.fillStyle = GOLD;
            g.fillText(`${names[f.state] ?? f.state}${f.since ? ` · Started ${new Date(f.since).toLocaleDateString("en-US", { month: "long", day: "numeric" })}` : ""}`.toUpperCase(), x + 28 * u, y + 40 * u);
            let s = 62; do g.font = `800 ${s * u}px ${font.display}`; while (g.measureText(`${f.name} Fire`).width > w * 0.45 && s-- > 28);
            g.fillStyle = "#fff"; g.fillText(`${f.name} Fire`, x + 28 * u, y + 106 * u);
            g.font = `500 ${24 * u}px ${font.body}`; g.fillStyle = "#e7ddd6"; g.fillText(sizeOf(f.acres), x + 28 * u, y + 158 * u, w * 0.5);
            g.textAlign = "right";
            halo(c, Math.round(f.acres * smooth((q - 0.4) / 1.5)).toLocaleString("en-US"), x + w - right, y + 112 * u, { align: "right", font: `800 ${84 * u}px ${font.display}`, color: "#fff", glow: hot, width: 4 });
            g.font = `700 ${18 * u}px ${font.mono}`; g.fillStyle = "#ffb27a"; g.textAlign = "right"; g.fillText("ACRES BURNED", x + w - right, y + 150 * u);
            if (f.contained !== null) {
              g.lineCap = "round"; g.lineWidth = 12 * u;
              g.beginPath(); g.arc(cx, cy, R, 0, 7); g.strokeStyle = "rgba(255,122,42,0.35)"; g.stroke();
              if (f.contained > 0) { g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * f.contained * smooth((q - 0.6) / 1.2)) / 100); g.strokeStyle = "#4fd38a"; g.shadowColor = "#4fd38a"; g.shadowBlur = 16 * u; g.stroke(); g.shadowBlur = 0; }
              g.textAlign = "center"; g.font = `800 ${38 * u}px ${font.display}`; g.fillStyle = "#fff"; g.fillText(`${Math.round(f.contained)}%`, cx + 2 * u, cy + 13 * u);
              g.font = `700 ${14 * u}px ${font.mono}`; g.fillStyle = "#bfe8cf"; g.fillText("CONTAINED", cx, cy + R + 32 * u);
            }
          }
          g.restore();
          // All of them side by side, the one below the camera lit.
          const yy = y + h + 14 * u, hh = 84 * u, gap = 10 * u, bw = (w - gap * (n - 1)) / n;
          parts.forEach((r, j) => {
            const e = ease((t - 1 - j * 0.1) / 0.5), on = j === i, bx = x + j * (bw + gap), done = j < i;
            if (e <= 0) return;
            g.save();
            g.globalAlpha = e * (on || i < 0 ? 1 : done ? 0.85 : 0.55);
            glass(c, bx, yy, bw, hh, on ? hot : "#5a4a48");
            g.save(); g.beginPath(); g.roundRect(bx, yy, bw, hh, 14 * u); g.clip(); const fl = g.createLinearGradient(bx, 0, bx + bw, 0); fl.addColorStop(0, alpha("#ff3a10", on ? 0.75 : 0.35)); fl.addColorStop(1, alpha("#ffb13a", on ? 0.75 : 0.35)); g.fillStyle = fl; g.fillRect(bx, yy + hh - 9 * u, (bw * r.fire.acres) / top[0].acres, 9 * u); g.restore();
            g.textAlign = "left"; g.font = `800 ${25 * u}px ${font.display}`; g.fillStyle = "#fff"; g.fillText(`${r.rank}  ${r.fire.name}`, bx + 14 * u, yy + 35 * u, bw - 24 * u);
            g.font = `700 ${16 * u}px ${font.mono}`; g.fillStyle = "#ffb27a"; g.fillText(`${r.fire.state} ${r.fire.acres >= 1e6 ? `${(r.fire.acres / 1e6).toFixed(1)}M` : `${Math.round(r.fire.acres / 1000)}K`} ac`, bx + 14 * u, yy + 61 * u, bw - 24 * u);
            g.restore();
          });
        }
      },
    };
  },
};
