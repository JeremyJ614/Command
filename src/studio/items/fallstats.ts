/** Fall by the numbers, over a painted valley in full color: two designs from the season's own reports. */
import { TEXT, ease, panel as glass, type Ctx } from "../broadcast";
import { DAY, date, drift, leaf, loadFall, median, weeksOf, type Site } from "../fall";
import { stepsOf } from "../maps/palettes";
import { heading, ranks, type Rank } from "../maps/board";
import { loadKit, plateFilm } from "../painted";
import { loadStates } from "../places";
import { mapLayout } from "../stage";
import { Layers, glow, lay, puff, ridge, roll, sky, sun, tree } from "../sky/art";
import { alpha, mix, rng, type HudCtx } from "../sky/kit";
import { LOWER_48 } from "./spc";
import type { Studio } from "./types";

type Tile = { k: string; v: string; sub: string; color: string };
const miles = (a: number, b: number, c: number, d: number) => {
  const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r;
  return Math.hypot(x, y) * 3959;
};
const n = (v: number) => v.toLocaleString("en-US");

export const fallStats: Studio = {
  area: LOWER_48,
  mapless: true,
  seconds: { choices: [8, 12, 20], value: 12 },
  options: [
    { key: "look", label: "Design", kind: "choice", choices: [{ value: "tiles", label: "The numbers" }, { value: "regions", label: "North to south" }], value: "tiles" },
    { key: "leaves", label: "Falling leaves", kind: "toggle", value: true },
  ],
  async gather(ask, progress) {
    progress("Counting the leaves", 0.4);
    const [kit, r, states] = await Promise.all([loadKit(), loadFall(), loadStates()]), colors = stepsOf("fall", ask.colors).map((s) => s.color), area = ask.selection;
    const code = (s: Site) => r.states?.[s[5] ?? -1] ?? "", full = (id: string) => states.find((x) => x.id === id)?.name ?? id, everywhere = area.kind === "states" && area.states.length > 40;
    const sites = r.sites.filter((s) => (area.kind === "states" ? everywhere || area.states.includes(code(s)) : miles(area.spot.lat, area.spot.lon, s[1], s[0]) <= area.miles)).sort((a, b) => a[2] - b[2]);
    if (sites.length < 3) throw new Error("Too few fall color reports in this area for a graphic. Pick a bigger area.");
    const start = Date.parse(`${r.start}T00:00:00Z`), end = Date.parse(`${r.end}T00:00:00Z`), weeks = weeksOf(sites, start, end), most = Math.max(...weeks), peak = start + weeks.indexOf(most) * 7 * DAY;
    const species = (s: Site) => r.species[s[3]] ?? "Unidentified", typical = (xs: Site[]) => median(xs.map((s) => s[2])), tone = (t: number) => leaf(colors, ((t - start) / DAY) * 0.46);
    const group = (key: (s: Site) => string) => {
      const m = new Map<string, Site[]>();
      for (const s of sites) if (key(s)) m.set(key(s), [...(m.get(key(s)) ?? []), s]);
      return [...m].filter(([, v]) => v.length >= 3).map(([name, v]) => ({ name, n: v.length, onset: typical(v) }));
    };
    const row = (x: { name: string; n: number; onset: number }, note = `${n(x.n)} reports`): Rank => ({ label: x.name, note, value: x.n, text: date(x.onset), color: tone(x.onset) });
    const bands = ([["North", 42, 90, "42°N and up"], ["Middle", 36, 42, "36° to 42°N"], ["South", 0, 36, "below 36°N"]] as const).map(([name, a, b, note]) => ({ name, note, v: sites.filter((s) => s[1] >= a && s[1] < b) })).filter((b) => b.v.length > 0).map((b) => row({ name: b.name, n: b.v.length, onset: typical(b.v) }, `${b.note} · ${n(b.v.length)} reports`));
    const early = group((s) => full(code(s))).sort((a, b) => a.onset - b.onset).slice(0, 6).map((x) => row(x));
    const kinds = group(species).filter((x) => x.name !== "Unidentified").sort((a, b) => b.n - a.n).slice(0, 6).map((x): Rank => ({ label: x.name[0].toUpperCase() + x.name.slice(1), value: x.n, text: n(x.n), color: colors[1] }));
    const height = (k: string, sub: string, color: string, pick: (e: number) => boolean): Tile => {
      const v = sites.filter((s) => (s[7] ?? -1) >= 0 && pick(s[7]!));
      return { k, v: v.length >= 3 ? date(typical(v)) : "Too few", sub: `${sub} · ${n(v.length)} reports`, color };
    };
    const hills = [height("Mountains", "Above 3,280 ft", colors[2], (e) => e >= 1000), height("Lowlands", "Below 980 ft", colors[0], (e) => e < 300)];
    const ended = sites.filter((s) => (s[6] ?? 0) > s[2]).map((s) => (s[6]! - s[2]) / DAY), recent = sites.filter((s) => end - s[2] <= 14 * DAY).length, first = sites[0];
    const tiles: Tile[] = [
      { k: "Reports", v: n(sites.length), sub: "plants with first color", color: colors[0] },
      { k: "Last 2 weeks", v: n(recent), sub: "new reports", color: colors[1] },
      { k: "Busiest week", v: date(peak), sub: `${n(most)} reports`, color: colors[2] },
      { k: "First report", v: date(first[2]), sub: [species(first), full(code(first))].filter(Boolean).join(", "), color: colors[0] },
      { k: "Color lasts", v: ended.length >= 3 ? `${Math.round(median(ended))} days` : "Too few", sub: "typical, where seen ending", color: colors[1] },
      { k: "Kinds of plants", v: n(new Set(sites.map((s) => s[3])).size), sub: "trees and shrubs", color: colors[2] },
    ];
    const layout = mapLayout(ask.ratio, 0), where = area.kind === "spot" ? `Within ${area.miles} miles of ${area.spot.name}` : everywhere ? "Across the country" : area.states.length <= 3 ? area.states.map(full).join(", ") : `${area.states.length} states`, old = (Date.now() - end) / DAY;
    return {
      title: ask.values.look === "regions" ? "Fall Color North to South" : `Fall ${r.season} by the Numbers`,
      sub: `${where} · First-color reports, ${date(start)} to ${date(end)}`,
      notes: [r.current && old > 9 ? `The newest reports in this file are from ${date(end)}.` : "", "These count volunteer reports, so places with more watchers show more."].filter(Boolean),
      film(o) {
        const L = new Layers();
        return plateFilm({
          ...o, kit, layout, kick: "Fall color", source: `USA National Phenology Network · Through ${date(end)}`, credit: "Volunteer and scientist observations, Nature's Notebook",
          paint(c, h, t) {
            valley(h, L, colors);
            if (ask.values.leaves) drift(h.g, h.w, h.h, t, colors, 22);
            const u = h.u, x = 40 * u, y = layout.stage.y * u, w = 1000 * u, gap = 14 * u;
            const block = (i: number, bx: number, by: number, bw: number, bh: number, edge: string, head: string, right: string, inside: (t: number) => void) => {
              const k = ease((t - 0.8 - i * 0.18) / 0.7);
              h.g.save();
              h.g.globalAlpha = k;
              h.g.translate(0, (1 - k) * 36 * u);
              glass(c, bx, by, bw, bh, edge);
              heading(c, { x: bx, y: by, w: bw, h: bh }, head, right);
              inside(t - 1.1 - i * 0.18);
              h.g.restore();
            };
            const bars = (i: number, bx: number, by: number, bw: number, bh: number, edge: string, head: string, right: string, rows: Rank[]) => block(i, bx, by, bw, bh, edge, head, right, (s) => ranks(c, { x: bx + 24 * u, y: by + 46 * u, w: bw - 48 * u, h: bh - 56 * u }, s, rows));
            if (ask.values.look === "regions") {
              const half = (w - gap) / 2;
              bars(0, x, y, w, 220 * u, colors[1], "The color front", "TYPICAL FIRST COLOR", bands);
              hills.forEach((tile, i) => stat(c, x + i * (half + gap), y + 220 * u + gap, half, 136 * u, t - 1.1 - i * 0.1, tile));
              const by = y + 356 * u + gap * 2, bh = 390 * u;
              bars(3, x, by, half, bh, colors[0], "Earliest states", "", early);
              bars(4, x + half + gap, by, half, bh, colors[2], "Most reported", "", kinds);
              return;
            }
            const tw = (w - gap * 2) / 3, th = 142 * u;
            tiles.forEach((tile, i) => stat(c, x + (i % 3) * (tw + gap), y + Math.floor(i / 3) * (th + gap), tw, th, t - 0.8 - i * 0.1, tile));
            const cy = y + (th + gap) * 2;
            block(3, x, cy, w, 250 * u, colors[1], "Reports each week", `SINCE ${date(start).toUpperCase()}`, (s) => {
              const g = c.g, px = x + 24 * u, pw = w - 48 * u, bw = pw / weeks.length, base = cy + 212 * u, tall = 150 * u;
              weeks.forEach((v, i) => {
                const at = start + i * 7 * DAY, k = ease((s - i * 0.05) / 0.7), col = tone(at), bar = Math.max(3 * u, (v / most) * tall * k), bx = px + i * bw + bw * 0.12, grad = g.createLinearGradient(0, base - bar, 0, base);
                grad.addColorStop(0, col);
                grad.addColorStop(1, alpha(col, 0.35));
                g.fillStyle = grad;
                g.shadowColor = col;
                g.shadowBlur = 12 * u;
                g.beginPath();
                g.roundRect(bx, base - bar, bw * 0.76, bar, 5 * u);
                g.fill();
                g.shadowBlur = 0;
                if (!i || new Date(at).getUTCMonth() !== new Date(at - 7 * DAY).getUTCMonth()) {
                  g.font = `700 ${15 * u}px ${c.font.mono}`;
                  g.textAlign = "left";
                  g.fillStyle = alpha(TEXT, 0.75);
                  g.fillText(date(at).slice(0, 3).toUpperCase(), bx, base + 23 * u);
                }
              });
            });
            bars(5, x, cy + 250 * u + gap, w, 200 * u, colors[2], "Where color showed first", "TYPICAL FIRST COLOR", bands);
          },
        });
      },
    };
  },
};

function stat(c: Ctx, x: number, y: number, w: number, h: number, t: number, o: Tile) {
  const { g, u, font } = c, k = ease(t / 0.6);
  if (k <= 0) return;
  g.save();
  g.globalAlpha = k;
  g.translate(0, (1 - k) * 36 * u);
  glass(c, x, y, w, h, o.color);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = `700 ${16 * u}px ${font.mono}`;
  g.fillStyle = mix(o.color, "#ffffff", 0.25);
  g.fillText(o.k.toUpperCase(), x + 20 * u, y + 32 * u);
  // Whole numbers count up; dates and words just arrive.
  const whole = /^[\d,]+$/.test(o.v) ? Number(o.v.replace(/,/g, "")) : null;
  g.font = `800 ${58 * u}px ${font.display}`;
  g.fillStyle = "#fff";
  g.shadowColor = alpha(o.color, 0.8);
  g.shadowBlur = 22 * u;
  g.fillText(whole === null ? o.v : Math.round(whole * ease(t / 1.4)).toLocaleString("en-US"), x + 20 * u, y + 90 * u, w - 40 * u);
  g.shadowBlur = 0;
  g.font = `500 ${18 * u}px ${font.body}`;
  g.fillStyle = alpha(TEXT, 0.8);
  g.fillText(o.sub, x + 20 * u, y + 120 * u, w - 40 * u);
  g.restore();
}

/** A valley at golden hour, its hillsides covered in turning trees; the nearer hills slide by faster. */
function valley(h: HudCtx, L: Layers, colors: string[]) {
  const { g, w, h: H, u, sec } = h, alt = 3.2;
  sky(g, { x: 0, y: 0, w, h: H * 0.42 }, alt);
  g.save();
  g.globalCompositeOperation = "lighter";
  glow(g, w * 0.74, H * 0.26, w * 0.9, "#ff9a4a", 0.55, 0.5);
  g.restore();
  sun(h, w * 0.74, H * 0.215, 34 * u, { color: "#ffc65a" });
  const pad = 60 * u, W2 = w + pad * 2;
  // Rows of crowns from the far ridge to the foreground: each row bigger, richer and quicker to slide than the last.
  const rows = H / w > 1.5 ? 17 : 11, first = H * 0.27;
  for (let i = 0; i < rows; i++) {
    const near = i / (rows - 1), size = (20 + 118 * near ** 1.5) * u, y = first + (H * 0.94 - first) * near ** 1.25;
    const c = L.part(h, `row${i}`, colors.join(), { x: 0, y: 0, w: W2, h: H }, (q) => {
      const r = rng(i * 131 + 7), top = (x: number) => y + 70 * u * (1 - near * 0.5) * (1 - roll(x / W2, i * 2.3 + 1));
      ridge(q, { x: 0, y: y + size * 0.3, w: W2, h: H }, 70 * u * (1 - near * 0.5), mix("#5a3340", "#140b12", near), i * 2.3 + 1, H);
      const step = size * 0.62;
      for (let x = -step; x < W2 + step; x += step * (0.7 + 0.5 * r())) {
        const pine = r() < 0.09, base = pine ? "#24452e" : leaf(colors, r() * 42), tall = size * (0.8 + 0.5 * r()), cy = top(x) + size * (r() - 0.5) * 0.35;
        const haze = (v: string) => mix(v, "#c7805e", (1 - near) * 0.55), dark = haze(mix(base, "#1b0a14", 0.62)), body = haze(base), lit = haze(mix(base, "#ffe9a8", 0.5));
        if (pine) { tree(q, x, cy + tall * 0.9, tall * 1.75, haze("#16301f"), true); continue; }
        // Shade first, then the body, then the side facing the sun.
        for (let k = 0; k < 9; k++) puff(q, x + (r() - 0.5) * tall * 0.9, cy + (r() - 0.1) * tall * 0.7, tall * (0.26 + 0.16 * r()), dark, 0.95);
        for (let k = 0; k < 16; k++) puff(q, x + (r() - 0.5) * tall * 0.85, cy - tall * 0.08 + (r() - 0.45) * tall * 0.62, tall * (0.13 + 0.13 * r()), body, 0.85);
        for (let k = 0; k < 14; k++) puff(q, x + (r() - 0.25) * tall * 0.62, cy - tall * (0.12 + 0.28 * r()), tall * (0.05 + 0.07 * r()), lit, 0.6);
      }
    });
    lay(h, c, { x: -pad + pad * 0.9 * near * Math.sin(sec * 0.13), y: 0, w: W2, h: H });
    if (i < rows - 1) {
      const mist = g.createLinearGradient(0, y, 0, y + 190 * u);
      mist.addColorStop(0, "rgba(255,176,110,0)");
      mist.addColorStop(1, `rgba(255,150,90,${0.13 * (1 - near)})`);
      g.fillStyle = mist;
      g.fillRect(0, y, w, 190 * u);
    }
  }
  // Slow shafts of light from the sun, across the whole valley.
  g.save();
  g.globalCompositeOperation = "lighter";
  g.translate(w * 0.74, H * 0.22);
  for (let i = 0; i < 7; i++) {
    g.save();
    g.rotate(0.15 + i * 0.27 + 0.03 * Math.sin(sec * 0.3 + i));
    const beam = g.createLinearGradient(0, 0, 0, H * 0.85);
    beam.addColorStop(0, `rgba(255,205,130,${0.13 + 0.05 * Math.sin(sec * 0.5 + i * 2)})`);
    beam.addColorStop(1, "rgba(255,190,110,0)");
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(-6 * u, 0);
    g.lineTo(6 * u, 0);
    g.lineTo(70 * u, H * 0.85);
    g.lineTo(-70 * u, H * 0.85);
    g.fill();
    g.restore();
  }
  g.restore();
  const veil = g.createLinearGradient(0, 0, 0, H);
  veil.addColorStop(0, "rgba(6,8,18,0.55)");
  veil.addColorStop(0.22, "rgba(6,8,18,0.12)");
  veil.addColorStop(0.88, "rgba(6,8,18,0.10)");
  veil.addColorStop(1, "rgba(3,4,10,0.86)");
  g.fillStyle = veil;
  g.fillRect(0, 0, w, H);
}
