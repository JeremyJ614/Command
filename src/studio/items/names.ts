/** Hurricane Name Tracker (poster): the season's name list as glass plates before a turning hurricane, each used name drawing its storm's real path. */
import { GOLD, TEXT, ease, smooth, type Ctx } from "../broadcast";
import { loadKit, plateFilm } from "../painted";
import { Layers, glow, lay } from "../sky/art";
import { cyclone } from "../sky/cyclone";
import { alpha, mix, rng, type HudCtx } from "../sky/kit";
import { mapLayout } from "../stage";
import { loadSeason, inBasin, seasonNames, strengthColors, strengthName, tierOf, windMph, type Basin, type NameRow } from "../storms";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

type State = "active" | "used" | "retired" | "waiting";
type Row = NameRow & { state: State };
const HOUR = 3_600_000;

export const names: Studio = {
  area: LOWER_48,
  mapless: true,
  seconds: { choices: [12, 18, 25], value: 18 },
  options: [
    { key: "basin", label: "Ocean", kind: "choice", choices: [{ value: "al", label: "Atlantic" }, { value: "ep", label: "Eastern Pacific" }], value: "al" },
    { key: "season", label: "Season", kind: "choice", choices: [{ value: "0", label: "Latest season" }, { value: "-1", label: "The one before" }, { value: "-2", label: "Two before" }, { value: "1", label: "Next season's names" }], value: "0" },
    { key: "paths", label: "Draw each storm's path", kind: "toggle", value: true },
  ],
  async gather(ask, progress) {
    progress("Opening the season's name list", 0.4);
    const d = new Date(), basin = ask.values.basin as Basin, open = basin === "al" ? 5 : 4;
    // Until a season opens, the latest one is last year's.
    const latest = d.getUTCFullYear() - (d.getUTCMonth() < open ? 1 : 0), year = latest + Number(ask.values.season), ahead = year > latest;
    const [kit, all] = await Promise.all([loadKit(), ahead ? Promise.resolve([]) : loadSeason(year)]);
    const now = Date.now(), over = year < d.getUTCFullYear() || d.getUTCMonth() === 11;
    const rows: Row[] = seasonNames(basin, year, inBasin(all, basin)).map((r) => ({ ...r, state: !r.storm ? "waiting" : r.retired ? "retired" : now - r.storm.last * HOUR < 18 * HOUR ? "active" : "used" }));
    const used = rows.filter((r) => r.storm), canes = used.filter((r) => r.storm!.peak >= 64).length, gone = rows.filter((r) => r.retired), live = rows.filter((r) => r.state === "active"), next = rows.find((r) => !r.storm), ocean = basin === "al" ? "Atlantic" : "Eastern Pacific";
    const strongest = [...used].sort((a, b) => b.storm!.peak - a.storm!.peak)[0], tint = strengthColors(ask.colors), list = (r: Row[]) => r.map((x) => x.name).join(" and ");
    return {
      title: ahead ? `The ${year} Names` : `${used.length} ${used.length === 1 ? "Name" : "Names"} Used`,
      sub: ahead ? `${rows[0].name} is first in the ${ocean}. Retired names never return.` : [`${canes} ${canes === 1 ? "became a hurricane" : "became hurricanes"}`, live.length ? `${list(live)} active now` : gone.length ? `${gone.map((r) => r.name).join(", ").replace(/, ([^,]+)$/, " and $1")} retired` : over ? `${rows.length - used.length} never needed` : next ? `${next.name} is next` : "The list ran out"].join(" · "),
      notes: over || ahead ? [] : ["The list refreshes four times a day from the National Hurricane Center."],
      film(o) {
        const L = new Layers(), layout = mapLayout(ask.ratio, 0), tall = o.height / o.width > 1.5;
        return plateFilm({
          ...o, kit, layout, kick: `${year} ${ocean} hurricane season`, source: "National Hurricane Center best tracks and name lists", credit: "NOAA National Hurricane Center",
          paint(c, h, t) {
            const main = strongest ? tint[tierOf(strongest.storm!.peak)] : "#5fa8ff";
            backdrop(h, L, t, main, tall);
            const top = (layout.stage.y + 22) * c.u, bottom = (tall ? 1720 : 1258) * c.u;
            plates(c, h, L, t, rows, { x: 40 * c.u, y: top, w: 1000 * c.u, h: bottom - top }, tint, !!ask.values.paths, strongest ?? null);
          },
        });
      },
    };
  },
};

function backdrop(h: HudCtx, L: Layers, t: number, tint: string, tall: boolean) {
  const { g, w, h: H } = h, cx = w * 0.79, cy = H * (tall ? 0.115 : 0.108), R = H * (tall ? 0.62 : 0.74);
  lay(h, L.full(h, "sea", tint, (q) => {
    const sea = q.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, "#071225");
    sea.addColorStop(0.55, "#06203a");
    sea.addColorStop(1, "#02060f");
    q.fillStyle = sea;
    q.fillRect(0, 0, w, H);
    glow(q, cx, cy, R * 1.05, tint, 0.3);
    glow(q, cx, cy, R * 0.7, "#2e7bd0", 0.4);
  }));
  const s = R * 2, eye = cyclone(1500, tint);
  g.save();
  g.globalAlpha = 0.95 * smooth(t / 1.1);
  g.translate(cx, cy);
  // The northern hemisphere's storms turn counterclockwise.
  g.rotate(-t * 0.085);
  const k = 1.14 - 0.14 * ease(t / 2.2);
  g.drawImage(eye, (-s / 2) * k, (-s / 2) * k, s * k, s * k);
  g.restore();
  // Lightning flickers in the eyewall.
  const beat = t * 0.62, z = rng(Math.floor(beat) + 7), a = z() * 6.28, f = beat % 1, flash = f < 0.05 ? 1 : f > 0.09 && f < 0.14 ? 0.7 : 0;
  if (flash) glow(g, cx + Math.cos(a) * R * 0.1, cy + Math.sin(a) * R * 0.1, R * 0.12, "#dfe9ff", 0.6 * flash);
  lay(h, L.full(h, "veil", "", (q) => {
    const v = q.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, "rgba(3,6,14,0.12)");
    v.addColorStop(0.3, "rgba(3,6,14,0.3)");
    v.addColorStop(1, "rgba(3,6,14,0.86)");
    q.fillStyle = v;
    q.fillRect(0, 0, w, H);
    // The title side goes dark so the words read over the cloud.
    const side = q.createRadialGradient(w * 0.16, H * 0.09, 0, w * 0.16, H * 0.09, w * 0.62);
    side.addColorStop(0, "rgba(3,6,14,0.94)");
    side.addColorStop(0.55, "rgba(3,6,14,0.72)");
    side.addColorStop(1, "rgba(3,6,14,0)");
    q.fillStyle = side;
    q.fillRect(0, 0, w, H);
  }));
}

type Win = { x: number; y: number; w: number; h: number };
function plates(c: Ctx, h: HudCtx, L: Layers, t: number, rows: Row[], area: Win, tint: string[], paths: boolean, strongest: Row | null) {
  const { g, u, font } = c, lines = Math.ceil(rows.length / 3), gap = 13 * u, w = (area.w - gap * 2) / 3, ph = Math.min(168 * u, (area.h - gap * (lines - 1)) / lines), y0 = area.y + (area.h - ph * lines - gap * (lines - 1)) / 2, r = 16 * u;
  const sweep = ((t - 5) % 6) / 1.5;
  rows.forEach((row, i) => {
    const e = ease((t - 0.5 - i * 0.05) / 0.5);
    if (e <= 0) return;
    const x = area.x + (i % 3) * (w + gap), y = y0 + Math.floor(i / 3) * (ph + gap) + (1 - e) * 40 * u, s = row.storm, col = row.state === "retired" ? GOLD : s ? tint[tierOf(s.peak)] : "#8ea6d6", on = s ? ease((t - 1.4 - i * 0.13) / 0.6) : 0, beat = row.state === "active" ? 0.6 + 0.4 * Math.sin(t * 3.4) : 1;
    g.save();
    g.globalAlpha = e;
    if (on > 0) { g.save(); g.globalCompositeOperation = "lighter"; glow(g, x + w / 2, y + ph / 2, w * 0.72, col, 0.34 * on * beat, 0.55); g.restore(); }
    lay(h, L.part(h, `glass${row.state === "waiting" ? 0 : 1}`, `${w}${ph}`, { x: 0, y: 0, w: w + 40 * u, h: ph + 40 * u }, (q) => {
      q.translate(20 * u, 14 * u);
      q.shadowColor = "rgba(0,0,0,0.7)";
      q.shadowBlur = 16 * u;
      q.shadowOffsetY = 7 * u;
      const f = q.createLinearGradient(0, 0, w * 0.3, ph);
      f.addColorStop(0, row.state === "waiting" ? "rgba(18,27,50,0.6)" : "rgba(14,22,42,0.8)");
      f.addColorStop(1, row.state === "waiting" ? "rgba(8,13,27,0.7)" : "rgba(4,7,16,0.84)");
      q.fillStyle = f;
      q.beginPath();
      q.roundRect(0, 0, w, ph, r);
      q.fill();
      q.shadowColor = "transparent";
      const shine = q.createLinearGradient(0, 0, 0, ph * 0.5);
      shine.addColorStop(0, "rgba(255,255,255,0.13)");
      shine.addColorStop(1, "rgba(255,255,255,0)");
      q.fillStyle = shine;
      q.fill();
    }), { x: x - 20 * u, y: y - 14 * u, w: w + 40 * u, h: ph + 40 * u });
    g.beginPath();
    g.roundRect(x, y, w, ph, r);
    g.save();
    g.clip();
    if (on > 0) {
      const wash = g.createLinearGradient(x, 0, x + w, 0);
      wash.addColorStop(0, alpha(col, 0.3 * on * beat));
      wash.addColorStop(1, alpha(col, 0.03));
      g.fillStyle = wash;
      g.fillRect(x, y, w, ph);
      if (paths && s) path(c, s.track, { x: x + w * 0.62, y: y + 12 * u, w: w * 0.35, h: ph - 24 * u }, ease((t - 1.7 - i * 0.13) / 1.8), tint, t);
      if (t > 5 && sweep < 1) {
        const sx = area.x - 160 * u + (area.w + 320 * u) * sweep, ray = g.createLinearGradient(sx - 80 * u, 0, sx + 80 * u, 40 * u);
        ray.addColorStop(0, "rgba(255,255,255,0)");
        ray.addColorStop(0.5, "rgba(255,255,255,0.22)");
        ray.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = ray;
        g.fillRect(x, y, w, ph);
      }
    }
    g.restore();
    g.lineWidth = (on > 0 ? 2.6 : 1.4) * u;
    g.strokeStyle = on > 0 ? alpha(mix(col, "#ffffff", 0.18), 0.45 + 0.55 * on * beat) : "rgba(150,176,226,0.3)";
    g.beginPath();
    g.roundRect(x, y, w, ph, r);
    g.stroke();
    const room = w - 40 * u - (paths && s ? w * 0.3 : 0), two = s && on > 0, label = row.name.toUpperCase();
    let size = Math.min(ph * 0.42, 58 * u);
    g.font = `800 ${size}px ${font.display}`;
    size *= Math.min(1, room / g.measureText(label).width);
    g.font = `800 ${size}px ${font.display}`;
    g.textAlign = "left";
    g.textBaseline = "middle";
    if (two) { g.shadowColor = alpha(col, 0.9 * on); g.shadowBlur = 16 * u; }
    g.fillStyle = two ? "#ffffff" : alpha(TEXT, 0.58);
    g.fillText(label, x + 20 * u, y + ph * (0.52 - 0.14 * on));
    g.shadowBlur = 0;
    if (two) {
      g.globalAlpha = e * on;
      g.font = `800 ${Math.min(25 * u, ph * 0.2)}px ${font.display}`;
      g.fillStyle = mix(col, "#ffffff", 0.3);
      g.fillText(row.state === "retired" ? `RETIRED · ${s.peak >= 64 ? `CAT ${tierOf(s.peak) - 1}` : "STORM"}` : row.state === "active" ? "ACTIVE NOW" : strengthName(s.peak).toUpperCase(), x + 20 * u, y + ph * 0.66, room);
      g.font = `600 ${Math.min(19 * u, ph * 0.16)}px ${font.body}`;
      g.fillStyle = alpha(TEXT, 0.88);
      g.fillText(`${row === strongest ? "Strongest, " : ""}${windMph(s.peak)} mph`, x + 20 * u, y + ph * 0.86, room);
    }
    g.restore();
  });
}

/** The storm's own best track, north up, colored by its strength as it goes. */
function path(c: Ctx, track: NonNullable<Row["storm"]>["track"], b: Win, k: number, tint: string[], t: number) {
  const { g, u } = c;
  if (k <= 0 || track.length < 2) return;
  const lat = track.map((p) => p[1]), lon = track.map((p) => (p[2] > 100 ? p[2] - 360 : p[2])), mid = Math.cos((((Math.min(...lat) + Math.max(...lat)) / 2) * Math.PI) / 180), x0 = Math.min(...lon), x1 = Math.max(...lon), y0 = Math.min(...lat), y1 = Math.max(...lat);
  const z = Math.min((b.w - 16 * u) / Math.max(4, (x1 - x0) * mid), (b.h - 16 * u) / Math.max(4, y1 - y0)), at = (i: number): [number, number] => [b.x + b.w / 2 + (lon[i] - (x0 + x1) / 2) * mid * z, b.y + b.h / 2 - (lat[i] - (y0 + y1) / 2) * z];
  const end = (track.length - 1) * k, n = Math.floor(end), f = end - n;
  g.save();
  g.lineCap = "round";
  for (const [lw, a] of [[8, 0.22], [3.4, 1]] as const) for (let i = 0; i < Math.min(track.length - 1, n + (f > 0 ? 1 : 0)); i++) {
    const p = at(i), q = at(i + 1), m = i === n ? f : 1;
    g.lineWidth = lw * u;
    g.strokeStyle = alpha(tint[tierOf(track[i + 1][3])], a * (track[i + 1][5] ? 1 : 0.5));
    g.beginPath();
    g.moveTo(...p);
    g.lineTo(p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m);
    g.stroke();
  }
  const a = at(Math.min(n, track.length - 1)), q = at(Math.min(n + 1, track.length - 1)), hx = a[0] + (q[0] - a[0]) * f, hy = a[1] + (q[1] - a[1]) * f, col = tint[tierOf(track[Math.min(n, track.length - 1)][3])];
  glow(g, hx, hy, 20 * u, col, 0.7 + 0.3 * Math.sin(t * 3));
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(hx, hy, 4 * u, 0, 7);
  g.fill();
  g.restore();
}
