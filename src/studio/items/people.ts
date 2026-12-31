/** People Under Warnings (video): the shapes light up, the count climbs, then each kind of warning and the biggest cities inside. The look is the Weather Center's; any exact warnings can be ticked. */
import { GOLD, TEXT, ease, halo, panel as glass, pulse, smooth, alpha } from "../broadcast";
import { toBox } from "../geo";
import { levelGrid, levelAt, paintAreas, vivid } from "../maps/areas";
import { onStage } from "../maps/build";
import { closeUp, mapFilm, townsOver, SWEEP } from "../maps/film";
import { DrapeScene } from "../maps/scene";
import { insidePeople, loadPeople, within } from "../people";
import { loadCities } from "../places";
import { milesApart } from "../scans";
import { alertAreas, loadAlerts, type AlertType } from "../severe";
import { loadStage, mapLayout } from "../stage";
import { loadWarned } from "../warned";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

const FAMILY: Record<string, { word: string; test: RegExp }> = {
  severe: { word: "Severe", test: /^(Tornado|Severe Thunderstorm|Flash Flood|Extreme Wind) Warning$/ }, tor: { word: "Tornado", test: /^Tornado Warning$/ }, svr: { word: "Storm", test: /^Severe Thunderstorm Warning$/ }, ff: { word: "Flash Flood", test: /^Flash Flood Warning$/ },
  winter: { word: "Winter", test: /^(Winter Storm|Blizzard|Ice Storm|Lake Effect Snow) Warning$/ }, cold: { word: "Cold", test: /^(Extreme Cold|Freeze) Warning$/ }, flood: { word: "Flood", test: /Flood Warning$/ }, wind: { word: "Wind", test: /^(High Wind|Extreme Wind|Dust Storm) Warning$/ }, heat: { word: "Heat", test: /Heat Warning$/ }, fire: { word: "Fire", test: /^Red Flag Warning$/ },
};
const live = async () => (await loadWarned()).slice(0, 150).map((w) => ({ value: w.id, label: `${w.event}: ${w.area.split(";").slice(0, 2).join(";")}`.slice(0, 74) }));
const big = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "")} million` : n.toLocaleString("en-US"));
/** A count of people is only as sharp as the Census pieces it is made of. */
const fair = (n: number) => (n < 1000 ? n : n < 100_000 ? Math.round(n / 100) * 100 : Math.round(n / 1000) * 1000);

export const people: Studio = {
  area: "none",
  seconds: { choices: [12, 16, 22], value: 16 },
  options: [
    { key: "which", label: "Count the people under", kind: "choice", choices: [{ value: "auto", label: "Best for right now" }, { value: "every", label: "Every warning" }, { value: "severe", label: "Severe storms" }, { value: "tor", label: "Tornado" }, { value: "svr", label: "Thunderstorm" }, { value: "ff", label: "Flash flood" }, { value: "winter", label: "Winter" }, { value: "cold", label: "Cold" }, { value: "flood", label: "Flood" }, { value: "wind", label: "Wind" }, { value: "heat", label: "Heat" }, { value: "fire", label: "Fire" }, { value: "pick", label: "Let me pick" }], value: "auto" },
    { key: "picked", label: "Tap the warnings to count", kind: "many", choices: [], value: [], load: live, when: (v) => v.which === "pick" },
    { key: "view", label: "Map", kind: "choice", choices: [{ value: "fit", label: "Close on the warnings" }, { value: "us", label: "Whole country" }], value: "fit" },
    { key: "lights", label: "Lights where people live", kind: "toggle", value: false },
    { key: "lift", label: "Warning height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    progress("Reading the warnings", 0.03);
    const [alerts, census, cities] = await Promise.all([loadAlerts(["warnings"], ask.colors), loadPeople(), loadCities()]), notes: string[] = [], picked = ask.values.picked as string[];
    let which = String(ask.values.which);
    if (which === "auto") which = alerts.types.some((t) => FAMILY.severe.test.test(t.event)) ? "severe" : "every";
    if (which === "pick" && !picked.length) throw new Error("Tap at least one warning to count.");
    const fam = FAMILY[which], types: AlertType[] = alerts.types.filter((t) => !fam || fam.test.test(t.event)).map((t) => { const l = which === "pick" ? t.alerts.filter((a) => picked.includes(a.id)) : t.alerts; return { ...t, alerts: l, count: l.length }; }).filter((t) => t.count);
    if (which === "pick") { const gone = picked.length - types.reduce((a, t) => a + t.count, 0); if (!types.length) throw new Error("The warnings you picked have ended. Pick again."); if (gone > 0) notes.push(`${gone} of the warnings you picked ${gone === 1 ? "has" : "have"} ended and ${gone === 1 ? "isn't" : "aren't"} counted.`); }
    progress("Counting the people inside", 0.12);
    const hit = new Uint32Array(census.n), per = types.map((t, k) => { let sum = 0; for (const a of t.alerts) for (const p of a.polygons) insidePeople(census, p, (i) => { if (!(hit[i] & (1 << k))) { hit[i] |= 1 << k; sum += census.count[i]; } }); return sum; });
    let total = 0, alaska = 0;
    for (let i = 0; i < census.n; i++) if (hit[i]) { total += census.count[i]; if (census.lat[i] > 50 || census.lon[i] < -130) alaska += census.count[i]; }
    const rows = types.map((t, i) => ({ event: t.event.replace(/ Warning$/, ""), people: per[i], count: t.count, color: vivid(t.color, 0.5) })).sort((a, b) => b.people - a.people), warnings = types.reduce((a, t) => a + t.count, 0);
    const seen = new Set<string>(), inside = cities.filter((c) => c[1].length === 2 && c[1] !== "MX").flatMap((c) => { const t = types.find((x) => x.alerts.some((a) => a.polygons.some((p) => within(p, c[2], c[3])))), k = c[0] + c[1]; return t && !seen.has(k) && seen.add(k) ? [{ name: c[0], st: c[1], color: vivid(t.color, 0.5) }] : []; }).slice(0, 5);
    // The lower 48 set the view; warnings only in Alaska or Hawaii get their own.
    const pts = types.flatMap((t) => t.alerts.flatMap((a) => a.polygons.flatMap((p) => p[0]))), home = pts.filter(([x, y]) => x > -128 && y > 23 && y < 50), use = home.length ? home : pts;
    if (home.length && alaska > 0) notes.push("Alaska and Hawaii are in the count but not on this map.");
    let w = 999, e = -999, s = 999, n = -999;
    for (const [x, y] of use) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    const lat = (s + n) / 2, lon = (w + e) / 2, reach = use.length ? Math.max(milesApart(s, lon, n, lon), milesApart(lat, w, lat, e)) / 2 : 9999, near = use.length > 0 && reach < 620 && (ask.values.view === "fit" || !home.length), layout = mapLayout(ask.ratio, rows.length > 1 ? 338 : 226);
    const stage = await loadStage({ selection: near ? { kind: "spot", spot: { name: "Warnings", lat, lon }, miles: Math.round(Math.max(60, reach * 1.15)) } : LOWER_48, style: ask.style, layout, detail: ask.detail }, (l, p) => progress(l, 0.2 + p * 0.75));
    const areas = alertAreas(stage, types), painted = paintAreas(stage, areas), grid = levelGrid(stage, areas), storm = types.filter((t) => FAMILY.severe.test.test(t.event)).flatMap((t) => t.alerts.map((a) => { const r = a.polygons[0]?.[0] ?? []; return { at: toBox(stage.box, r.reduce((m, p) => m + p[0], 0) / r.length, r.reduce((m, p) => m + p[1], 0) / r.length), tor: /Tornado/.test(t.event) }; })).filter((x) => x.at[0] > 0 && x.at[0] < 1 && x.at[1] > 0 && x.at[1] < 1).slice(0, 60);
    const lamps: { u: number; v: number; r: number; at: number }[] = [];
    if (ask.values.lights) for (let i = 0, k = 0; i < census.n; i++) if (hit[i]) { if (k++ % Math.max(1, Math.ceil(total / 1500 / 2600)) > 0) continue; const [u, v] = toBox(stage.box, census.lon[i], census.lat[i]); if (u > 0 && u < 1 && v > 0 && v < 1) lamps.push({ u, v, r: 0.7 + census.count[i] / 2600, at: ((i * 7919) % 1000) / 1000 }); }
    const word = fam ? `${fam.word} ${warnings === 1 ? "Warning" : "Warnings"}` : warnings === 1 ? `a ${rows[0]?.event ?? ""} Warning` : "Warnings", lead = types[0] ? vivid(types[0].color, 0.5) : GOLD, shown = fair(total), stamp = new Date(alerts.filed).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    const odds = total ? 331_449_281 / total : 0;
    return {
      title: `People Under ${word}`,
      sub: warnings ? `${warnings} ${warnings === 1 ? "warning" : "warnings"} from the National Weather Service in effect at ${stamp}` : `None are in effect at ${stamp}`,
      notes: [...notes, ...(warnings ? [] : ["No warnings of this kind are in effect, and the video says so."])],
      film: (o) => mapFilm({
        ...o, stage, top: areas.length - 1, scene: new DrapeScene({ ...onStage(stage, ask.values), mask: new Uint8Array(stage.cols * stage.rows).fill(255), lift: 0.3 * Number(ask.values.lift), frames: [painted.frame], heightCols: painted.heightCols, heightRows: painted.heightRows, edges: painted.edges }),
        kick: "Live · National Weather Service", source: "2020 Census population inside active NWS warnings", labels: 8,
        close: near || ask.values.view === "us" ? null : closeUp(stage, (i) => grid[i] >= 0),
        places: townsOver(stage, (u, v) => Math.min(1, levelAt(stage, grid, u, v)), () => "#ffffff"),
        over(c, t, at) {
          const { g, u } = c;
          storm.forEach((x, i) => { const a = smooth((t - SWEEP.from - x.at[0] * 2) / 0.6); if (a > 0) { const [px, py] = at(...x.at); pulse(c, px, py, t, i * 0.13, a * (x.tor ? 0.9 : 0.5)); } });
          if (!lamps.length) return;
          g.save();
          g.globalCompositeOperation = "lighter";
          for (const l of lamps) { const a = smooth((t - 2.6 - l.at * 2.4) / 0.4); if (a <= 0) continue; const [x, y] = at(l.u, l.v), r = l.r * 1.25 * u, tw = 0.75 + 0.25 * Math.sin(t * 3 + l.at * 40); g.fillStyle = `rgba(255,214,140,${0.13 * a * tw})`; g.beginPath(); g.arc(x, y, r * 3.2, 0, 7); g.fill(); g.fillStyle = `rgba(255,246,220,${a * tw})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
          g.restore();
        },
        panel(c, b, t) {
          const { g, u, font } = c, x = b.x, y = b.y, split = rows.length > 1, lw = split || inside.length ? b.w * (split ? 0.5 : 0.56) : b.w, top = 224 * u;
          glass(c, x, y, b.w, b.h, lead);
          g.textBaseline = "alphabetic";
          const climb = smooth((t - 1.2) / 3), text = fair(Math.round(shown * climb)).toLocaleString("en-US"), full = shown.toLocaleString("en-US");
          let size = 132; do g.font = `800 ${size * u}px ${font.display}`; while (g.measureText(full).width > lw - 60 * u && size-- > 50);
          halo(c, warnings ? text : "0", x + 30 * u, y + 132 * u, { align: "left", font: g.font, color: "#fff", glow: lead, width: 5 });
          g.textAlign = "left";
          g.font = `600 ${27 * u}px ${font.body}`; g.fillStyle = TEXT; g.fillText(warnings === 1 ? "people are inside it right now" : "people are inside one right now", x + 30 * u, y + 172 * u, lw - 50 * u);
          if (odds >= 1.5) { g.globalAlpha *= ease((t - 4) / 0.6); g.font = `700 ${19 * u}px ${font.mono}`; g.fillStyle = GOLD; g.fillText(`1 IN EVERY ${Math.round(odds).toLocaleString("en-US")} AMERICANS`, x + 30 * u, y + 202 * u); g.globalAlpha = 1; }
          if (split) {
            const list = rows.slice(0, 4), hh = (top - 24 * u) / list.length, rx = x + lw + 14 * u, rw = b.w - lw - 42 * u, max = Math.max(1, rows[0].people);
            list.forEach((r, i) => {
              const a = ease((t - 3 - i * 0.35) / 0.55);
              if (a <= 0) return;
              const yy = y + 20 * u + i * hh, bw = rw * (r.people / max) * smooth((t - 3.1 - i * 0.35) / 1.4), mid = yy + hh * 0.52;
              g.save();
              g.globalAlpha = a;
              g.translate((1 - a) * 40 * u, 0);
              g.textAlign = "right"; g.font = `800 ${31 * u}px ${font.display}`; g.fillStyle = "#fff"; const val = big(fair(Math.round(r.people * smooth((t - 3.1 - i * 0.35) / 1.4)))); g.fillText(val, rx + rw, mid); const vw = g.measureText(big(fair(r.people))).width;
              g.textAlign = "left"; g.font = `700 ${24 * u}px ${font.body}`; g.fillStyle = r.color; const room = rw - vw - 20 * u, note = `  ${r.count}`; g.fillText(r.event, rx, mid, room - 46 * u); const ew = Math.min(g.measureText(r.event).width, room - 46 * u); g.font = `700 ${17 * u}px ${font.mono}`; g.fillStyle = "#c3cbe0"; g.fillText(note, rx + ew, mid);
              g.fillStyle = alpha(r.color, 0.18); g.beginPath(); g.roundRect(rx, mid + 10 * u, rw, 7 * u, 4 * u); g.fill();
              g.fillStyle = r.color; g.shadowColor = r.color; g.shadowBlur = 14 * u; g.beginPath(); g.roundRect(rx, mid + 10 * u, Math.max(5 * u, bw), 7 * u, 4 * u); g.fill();
              g.restore();
            });
          }
          if (inside.length && !split) {
            const rx = x + lw + 10 * u, rw = b.w - lw - 40 * u, hh = (b.h - 70 * u) / 5;
            g.save(); g.globalAlpha = ease((t - 4.2) / 0.5); g.textAlign = "left"; g.font = `700 ${17 * u}px ${font.mono}`; g.fillStyle = GOLD; g.fillText("BIGGEST CITIES INSIDE", rx, y + 42 * u); g.restore();
            inside.forEach((r, i) => { const k = ease((t - 4.4 - i * 0.22) / 0.5), yy = y + 54 * u + hh * (i + 0.72); if (k <= 0) return; g.save(); g.globalAlpha = k; g.translate((1 - k) * 34 * u, 0); g.fillStyle = r.color; g.shadowColor = r.color; g.shadowBlur = 12 * u; g.beginPath(); g.arc(rx + 7 * u, yy - 9 * u, 6 * u, 0, 7); g.fill(); g.shadowBlur = 0; g.textAlign = "left"; g.font = `800 ${28 * u}px ${font.display}`; g.fillStyle = "#fff"; g.fillText(`${r.name}, ${r.st}`, rx + 26 * u, yy, rw - 26 * u); g.restore(); });
          } else if (inside.length) {
            const yy = y + top + 22 * u, a = ease((t - 5) / 0.5), gap = 10 * u, bw = (b.w - 56 * u - gap * (inside.length - 1)) / inside.length;
            g.save();
            g.globalAlpha = a;
            g.textAlign = "left"; g.font = `700 ${17 * u}px ${font.mono}`; g.fillStyle = GOLD; g.fillText("BIGGEST CITIES INSIDE", x + 30 * u, yy);
            g.restore();
            inside.forEach((r, i) => {
              const k = ease((t - 5.2 - i * 0.22) / 0.5), bx = x + 28 * u + i * (bw + gap), by = yy + 14 * u + (1 - k) * 22 * u, h = 58 * u;
              if (k <= 0) return;
              g.save();
              g.globalAlpha = k;
              g.fillStyle = "rgba(10,16,34,0.7)"; g.beginPath(); g.roundRect(bx, by, bw, h, 12 * u); g.fill(); g.strokeStyle = alpha(r.color, 0.7); g.lineWidth = 2 * u; g.stroke();
              g.fillStyle = r.color; g.beginPath(); g.arc(bx + 20 * u, by + h / 2, 6 * u, 0, 7); g.fill();
              const label = inside.length > 3 ? r.name : `${r.name}, ${r.st}`; let q = 27; do g.font = `800 ${q * u}px ${font.display}`; while (g.measureText(label).width > bw - 48 * u && q-- > 14);
              g.fillStyle = "#fff"; g.textAlign = "left"; g.fillText(label, bx + 36 * u, by + h / 2 + q * 0.35 * u);
              g.restore();
            });
          }
        },
      }),
    };
  },
};
