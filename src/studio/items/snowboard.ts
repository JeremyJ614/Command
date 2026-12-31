/** Snow Leaderboard (poster): the season's snow in climate cities as cores cut from the snowpack, one band for each day it fell. */
import { GOLD, TEXT, ease, smooth, type Ctx } from "../broadcast";
import { getJson } from "../fetch";
import { stepsOf } from "../maps/palettes";
import { loadKit, plateFilm } from "../painted";
import { mapLayout } from "../stage";
import { Layers, clamp, glow, lay, moonOrb, pill, stars, type Win } from "../sky/art";
import { alpha, mix, rng, type HudCtx } from "../sky/kit";
import { loadMoon } from "../sky/moon";
import type { Studio } from "./types";
import { LOWER_48 } from "./spc";

/** Cities with a long "threaded" climate record. */
const SIDS = "BUF SYR ROC ERI BOS ORH BTV PWM CAR ALB BGM NYC PHL BWI DCA IAD PIT CON BDL PVD AVP MDT ABE CXY IPT EWR ACY ILG RIC ROA LYH ORF GSO RDU CLT AVL CRW HTS BKW EKN LEX SDF CVG PAH TYS BNA CHA TRI MEM ATL MSP DLH MKE ORD DTW FNT LAN GRR MKG HTL APN CLE CAK YNG TOL MFD DAY CMH IND FWA SBN EVV GRB MSN LSE RFD MLI PIA SPI STL COU SGF MCI DSM DBQ ALO SUX CID OMA LNK GRI OFK LBF BFF FSD RAP PIR ABR HON MQT ANJ INL STC RST FAR BIS GFK ISN TOP ICT DDC GLD CNK OKC TUL AMA LBB DEN COS PUB GJT SLC BIL GTF MSO HLN FCA GGW HVR BOI PIH LWS GEG YKM SEA PDX FLG CYS CPR LND SHR RNO ELY WMC EKO ABQ ANC FAI JNU OME BRW".split(" ");
type Row = { meta: { sids: string[]; name?: string; state?: string }; data: string[][] };
type City = { id: string; name: string; st: string; total: number; normal: number | null; bands: { day: number; from: number; to: number }[] };
const DAY = 86_400_000, iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const label = (from: string, i: number) => new Date(Date.parse(`${from}T12:00:00Z`) + i * DAY).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** This winter, or last winter while this one has barely begun. */
function winter(pick: string, now: number) {
  const d = new Date(now), y = d.getUTCFullYear(), m = d.getUTCMonth(), early = m >= 6 && (m < 9 || (m === 9 && d.getUTCDate() < 20));
  const start = (m >= 6 ? y : y - 1) - (pick === "last" || (pick !== "now" && early) ? 1 : 0), last = Date.UTC(start + 1, 5, 30), end = Math.min(now - 30 * 3_600_000, last);
  return { start, from: `${start}-07-01`, to: iso(end), done: end === last };
}

export const snowBoard: Studio = {
  area: LOWER_48,
  mapless: true,
  seconds: { choices: [12, 18, 25], value: 18 },
  options: [
    { key: "season", label: "Winter", kind: "choice", choices: [{ value: "auto", label: "This winter" }, { value: "last", label: "Last winter" }], value: "auto" },
    { key: "rank", label: "Rank by", kind: "choice", choices: [{ value: "snow", label: "Most snow" }, { value: "over", label: "Furthest above normal" }], value: "snow" },
    { key: "max", label: "Cities", kind: "range", min: 3, max: 8, step: 1, value: 6 },
  ],
  async gather(ask, progress) {
    progress("Reading the snow records", 0.3);
    const w = winter(String(ask.values.season), Date.now()), sids = SIDS.map((x) => `${x}thr`).join(","), what = "The national climate records";
    const url = (o: object) => `https://data.rcc-acis.org/MultiStnData?params=${encodeURIComponent(JSON.stringify({ sids, ...o }))}`;
    const [kit, days, norms] = await Promise.all([
      loadKit(),
      getJson<{ data: Row[] }>(url({ sdate: w.from, edate: w.to, meta: "sids,name,state", elems: [{ name: "snow" }] }), what, 60),
      getJson<{ data: Row[] }>(url({ sdate: w.to, edate: w.to, meta: "sids", elems: [{ name: "snow", interval: "dly", duration: "std", season_start: "07-01", reduce: "sum", normal: "1" }] }), what, 60).catch(() => null),
      loadMoon(),
    ]);
    const id = (r: Row) => r.meta.sids.find((s) => s.includes("thr"))?.slice(0, 3) ?? "", normal = new Map((norms?.data ?? []).map((r) => [id(r), parseFloat(String(r.data[0]))]));
    const over = (c: City) => (c.normal === null ? -999 : c.total - c.normal), states = ask.selection.kind === "states" ? ask.selection.states : null;
    let short = 0;
    const all = days.data.flatMap((r): City[] => {
      if (states && !states.includes(r.meta.state ?? "")) return [];
      let sum = 0, gone = 0;
      const bands: City["bands"] = [];
      r.data.forEach(([v], day) => {
        if (v === "M") gone++;
        const n = parseFloat(v);
        if (!(n > 0)) return;
        bands.push({ day, from: sum, to: sum + n });
        sum += n;
      });
      // A record with weeks missing can't be ranked fairly.
      if (gone > 14) { short++; return []; }
      const n = normal.get(id(r));
      return [{ id: id(r), name: (r.meta.name ?? id(r)).replace(/ (County )?Area$/, "").replace("-St Paul", "–St. Paul").replace(/^St /, "St. "), st: r.meta.state ?? "", total: Math.round(sum * 10) / 10, normal: n !== undefined && Number.isFinite(n) ? n : null, bands }];
    }).filter((c) => c.total >= 0.1).sort((a, b) => (ask.values.rank === "over" ? over(b) - over(a) : b.total - a.total));
    if (!all.length) throw new Error("No city with a long snow record has measured snow here yet. Pick a wider area, or last winter.");
    const top = all.slice(0, Number(ask.values.max)), lastDay = Math.round((Date.parse(w.to) - Date.parse(w.from)) / DAY), first = Math.max(0, Math.min(lastDay - 1, ...top.map((c) => c.bands[0]?.day ?? lastDay)) - 2);
    const [snow, shade, above, below] = stepsOf("snowcore", ask.colors).map((s) => s.color), lead = top[0], diff = over(lead), layout = mapLayout(ask.ratio, 0);
    return {
      title: ask.values.rank === "over" ? "Furthest Ahead on Snow" : "Snowiest Cities",
      sub: `${lead.name} leads with ${lead.total.toFixed(1)} inches${lead.normal === null ? "" : `, ${Math.abs(diff).toFixed(1)} ${diff >= 0 ? "above" : "below"} normal`}`,
      notes: [norms ? "" : "The normals didn't answer, so the gold lines are left out.", short ? `${short} ${short === 1 ? "city is" : "cities are"} left out because more than two weeks of records are missing.` : ""].filter(Boolean),
      film(o) {
        const L = new Layers(), tall = o.height / o.width > 1.5, moonAt = Date.now();
        return plateFilm({
          ...o, kit, layout, kick: `${w.start}–${String(w.start + 1).slice(2)} season snow${w.done ? "" : ` · Through ${label(w.from, lastDay)}`}`, source: `NOAA climate records through ${label(w.from, lastDay)}`, credit: "Applied Climate Information System, Regional Climate Centers. Normals: 1991 to 2020",
          paint(c, h, t) {
            const run = o.page ? 1 : smooth((t - 1) / Math.min(8, o.seconds * 0.5)), day = first + (lastDay + 1 - first) * run;
            scene(c, h, L, t, { top, day, snow, shade, above, below, base: (tall ? 1720 : 1268) - 142, roof: layout.stage.y + 128, moonAt, date: label(w.from, Math.min(lastDay, Math.floor(day))), dashes: !!norms });
          },
        });
      },
    };
  },
};

type Look = { top: City[]; day: number; snow: string; shade: string; above: string; below: string; base: number; roof: number; moonAt: number; date: string; dashes: boolean };
function scene(c: Ctx, h: HudCtx, L: Layers, t: number, o: Look) {
  const { g, w, h: H, u } = h, { font } = c, base = o.base * u, roof = o.roof * u;
  lay(h, L.full(h, "night", "", (q) => {
    const sky = q.createLinearGradient(0, 0, 0, base);
    sky.addColorStop(0, "#060b1d");
    sky.addColorStop(0.5, "#122348");
    sky.addColorStop(1, "#2c4c80");
    q.fillStyle = sky;
    q.fillRect(0, 0, w, H);
    // A faint aurora behind the pines.
    q.save();
    q.globalCompositeOperation = "lighter";
    for (let i = 0; i < 46; i++) { const x = (i / 45) * w, k = 0.5 + 0.5 * Math.sin(i * 0.55); glow(q, x, base * (0.42 + 0.06 * Math.sin(i * 0.3)), (90 + 70 * k) * u, i % 9 < 5 ? "#2fd6a4" : "#7a6bff", 0.06 + 0.05 * k, 2.4); }
    q.restore();
  }));
  stars(h, { x: 0, y: 0, w, h: base * 0.7 }, 0.9, { n: 260, seed: 5 });
  moonOrb(h, w - 128 * u, (o.roof - 40) * u + 60 * u, 46 * u, o.moonAt, "#cfe0ff", 0.9);
  lay(h, L.full(h, "wood", "", (q) => {
    const pines = (y: number, size: number, col: string, frost: string, seed: number, step: number) => {
      const r = rng(seed);
      for (let x = -40 * u; x < w + 40 * u; x += step * u * (0.6 + r() * 0.8)) {
        const hh = size * u * (0.6 + r() * 0.75);
        for (let k = 1; k <= 6; k++) {
          const yy = y - hh + (hh * k) / 6, ww = hh * 0.052 * k, y0 = y - hh + (hh * (k - 1.25)) / 6;
          q.fillStyle = col;
          q.beginPath(); q.moveTo(x, y0); q.lineTo(x + ww, yy); q.lineTo(x - ww, yy); q.fill();
          // Snow lies along each bough.
          q.fillStyle = frost;
          q.beginPath(); q.moveTo(x, y0); q.lineTo(x + ww, yy); q.lineTo(x + ww * 0.4, yy - hh * 0.05); q.lineTo(x - ww * 0.5, yy - hh * 0.02); q.lineTo(x - ww, yy); q.fill();
        }
      }
    };
    const mist = (y: number, hh: number, a: number) => { const m = q.createLinearGradient(0, y - hh, 0, y); m.addColorStop(0, "rgba(92,134,200,0)"); m.addColorStop(1, `rgba(104,146,208,${a})`); q.fillStyle = m; q.fillRect(0, y - hh, w, hh); };
    pines(base + 4 * u, 250, "#1b3363", "rgba(122,160,216,0.4)", 8, 46);
    mist(base, 230 * u, 0.6);
    pines(base + 10 * u, 160, "#0e1f42", "rgba(190,214,250,0.5)", 21, 40);
    const drift = q.createLinearGradient(0, base - 14 * u, 0, H);
    drift.addColorStop(0, mix(o.snow, o.shade, 0.2));
    drift.addColorStop(0.14, mix(o.shade, "#21407a", 0.45));
    drift.addColorStop(0.5, "#0d1a38");
    drift.addColorStop(1, "#060c1c");
    q.fillStyle = drift;
    q.beginPath();
    q.moveTo(0, H);
    for (let x = 0; x <= w + 20 * u; x += 20 * u) q.lineTo(x, base + (Math.sin(x / (150 * u)) * 7 + Math.sin(x / (61 * u)) * 4) * u);
    q.lineTo(w, H);
    q.fill();
  }));

  const n = o.top.length, high = Math.max(1, ...o.top.map((x) => Math.max(x.total, x.normal ?? 0))), z = (base - roof) / high, x0 = 112 * u, gap = (n > 6 ? 16 : 24) * u, cw = (1040 * u - x0 - gap * n) / n;
  // The yardstick that sets the scale for every core.
  lay(h, L.full(h, "rule", "", (q) => {
    const x = 34 * u, y = roof - 34 * u, wood = q.createLinearGradient(x, 0, x + 58 * u, 0);
    wood.addColorStop(0, "#b9863f");
    wood.addColorStop(0.45, "#f3cf92");
    wood.addColorStop(1, "#95622a");
    q.save();
    q.shadowColor = "rgba(0,0,0,0.65)";
    q.shadowBlur = 22 * u;
    q.fillStyle = wood;
    q.beginPath();
    q.roundRect(x, y, 58 * u, base - y + 16 * u, 6 * u);
    q.fill();
    q.restore();
    const r = rng(9);
    for (let i = 0; i < 60; i++) { q.fillStyle = `rgba(90,52,14,${0.05 + r() * 0.1})`; q.fillRect(x + r() * 56 * u, y, (0.6 + r()) * u, base - y + 14 * u); }
    const big = [0.5, 1, 2, 5, 10, 20, 50].find((s) => s * z >= 62 * u) ?? 50, small = big / 5;
    q.fillStyle = "#3a2208";
    q.textAlign = "right";
    q.textBaseline = "middle";
    q.font = `800 ${26 * u}px ${font.display}`;
    for (let i = 0; base - i * small * z > y + 8 * u; i++) {
      const yy = base - i * small * z, main = i % 5 === 0;
      q.fillRect(x + (main ? 36 : 46) * u, yy - u, (main ? 22 : 12) * u, 2 * u);
      if (main && i) q.fillText(String(Math.round(i * small * 10) / 10), x + 32 * u, yy + u);
    }
  }));

  o.top.forEach((city, i) => {
    const x = x0 + gap / 2 + i * (cw + gap), hh = Math.max(2 * u, city.total * z), box: Win = { x: x - 6 * u, y: base - hh - 6 * u, w: cw + 12 * u, h: hh + 10 * u };
    const now = city.bands.reduce((s, b) => (b.day <= o.day ? s + (b.to - b.from) * Math.min(1, o.day - b.day) : s), 0), lit = Math.min(hh, now * z), e = ease((t - 0.7 - i * 0.08) / 0.5);
    if (lit > 1) {
      g.save();
      g.beginPath();
      g.rect(x - 8 * u, base - lit, cw + 16 * u, lit + 10 * u);
      g.clip();
      const pic = L.part(h, `core${i}`, `${city.id}${city.total}`, { x: 0, y: 0, w: box.w, h: box.h }, (q) => { q.translate(6 * u, 0); core(q, city, box.h - 4 * u, cw, z, u, o.snow, o.shade); });
      lay(h, pic, box);
      g.restore();
      const cap = L.part(h, "cap", `${cw}`, { x: 0, y: 0, w: cw + 48 * u, h: 92 * u }, (q) => {
        q.translate(24 * u, 14 * u);
        q.shadowColor = "rgba(4,12,36,0.55)";
        q.shadowBlur = 12 * u;
        q.shadowOffsetY = 8 * u;
        q.beginPath();
        q.moveTo(-10 * u, 40 * u);
        q.bezierCurveTo(-14 * u, 14 * u, cw * 0.2, 6 * u, cw * 0.46, 8 * u);
        q.bezierCurveTo(cw * 0.7, 2 * u, cw + 14 * u, 12 * u, cw + 10 * u, 40 * u);
        q.bezierCurveTo(cw * 0.8, 52 * u, cw * 0.3, 46 * u, -10 * u, 40 * u);
        const f = q.createLinearGradient(0, 4 * u, 0, 50 * u);
        f.addColorStop(0, "#ffffff");
        f.addColorStop(0.55, o.snow);
        f.addColorStop(1, o.shade);
        q.fillStyle = f;
        q.fill();
      });
      lay(h, cap, { x: x - 24 * u, y: base - lit - 48 * u, w: cw + 48 * u, h: 92 * u });
      // Fresh snow puffs up where today's band lands.
      const fresh = city.bands.some((b) => o.day > b.day && o.day < b.day + 2.4);
      if (fresh && o.day % 1 !== 0) glow(g, x + cw / 2, base - lit - 14 * u, cw * 0.8, "#eaf3ff", 0.55, 0.5);
    }
    if (o.dashes && city.normal !== null && city.normal * z > 6 * u) {
      const ny = base - city.normal * z;
      g.save();
      g.globalAlpha = e;
      g.setLineDash([12 * u, 8 * u]);
      for (const [lw, col] of [[8, "rgba(5,10,26,0.6)"], [4.5, GOLD]] as const) { g.lineWidth = lw * u; g.strokeStyle = col; g.beginPath(); g.moveTo(x - 9 * u, ny); g.lineTo(x + cw + 9 * u, ny); g.stroke(); }
      g.restore();
    }
    g.save();
    g.globalAlpha = e;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    let vy = base - lit - 50 * u;
    const size = Math.min(72 * u, cw * 0.54), dash = city.normal !== null && o.dashes ? base - city.normal * z : -1;
    if (dash > vy - size * 0.85 && dash < vy + 14 * u) vy = dash - 16 * u;
    g.font = `800 ${size}px ${font.display}`;
    g.shadowColor = "rgba(3,8,26,0.95)";
    g.shadowBlur = 16 * u;
    g.fillStyle = "#fff";
    g.fillText(`${now.toFixed(now >= 99.95 ? 0 : 1)}"`, x + cw / 2, vy, cw + gap * 0.8);
    g.shadowBlur = 0;
    if (lit > 120 * u) {
      const rs = Math.min(cw * 0.78, 104 * u);
      g.font = `800 ${rs}px ${font.display}`;
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.fillText(String(i + 1), x + cw / 2 + 2 * u, base - 22 * u);
      g.fillStyle = mix(o.shade, "#132a57", 0.6);
      g.fillText(String(i + 1), x + cw / 2, base - 24 * u);
    }
    // Two short lines at most, so long names stay readable.
    const words = city.name.toUpperCase().split(/(?<=[ –/-])/), lines = words.length > 1 && city.name.length > 9 ? [words.slice(0, Math.ceil(words.length / 2)).join("").trim(), words.slice(Math.ceil(words.length / 2)).join("").trim()] : [city.name.toUpperCase()];
    g.font = `800 ${Math.min(29 * u, cw * 0.22)}px ${font.display}`;
    g.shadowColor = "rgba(4,10,28,0.9)";
    g.shadowBlur = 8 * u;
    g.fillStyle = "#fff";
    lines.forEach((s, k) => g.fillText(s, x + cw / 2, base + (48 + k * 28) * u, cw + gap * 0.8));
    g.shadowBlur = 0;
    const y2 = base + (48 + lines.length * 28) * u;
    if (city.normal !== null) {
      const d = city.total - city.normal;
      g.font = `800 ${27 * u}px ${font.display}`;
      g.fillStyle = d >= 0 ? o.above : o.below;
      g.fillText(`${d >= 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(1)}"`, x + cw / 2, y2 + 4 * u);
    }
    g.restore();
  });

  g.save();
  g.globalAlpha = ease((t - 0.5) / 0.6);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = `500 ${21 * u}px ${font.body}`;
  g.fillStyle = alpha(TEXT, 0.9);
  g.shadowColor = "rgba(3,8,26,0.9)";
  g.shadowBlur = 10 * u;
  g.fillText(o.dashes ? "Every band is one day's snow. Gold line: normal by now." : "Every band is one day's snow.", 42 * u, (o.roof - 92) * u);
  g.restore();
  pill(h, o.date.toUpperCase(), w - 270 * u, (o.roof - 100) * u, GOLD, { size: 34, keep: { x: 40 * u, y: 0, w: 1000 * u, h: H } });

  // Near flakes are bigger and faster.
  const r = rng(44);
  g.save();
  g.fillStyle = "#fff";
  for (let i = 0; i < 120; i++) {
    const d = 0.4 + r() * 1.1, fx = r() * w, fy = r() * H;
    g.globalAlpha = clamp(0.2 + d * 0.36);
    g.beginPath();
    g.arc((fx + Math.sin(t * 0.8 + i) * 20 * d * u + w) % w, ((fy + t * 74 * d * u) % (H + 20 * u)) - 10 * u, (1.3 + d * 2.1) * u, 0, 7);
    g.fill();
  }
  g.restore();
}

/** One core of snow: a band for each day it fell, lit from the left, cold shade on the right. */
function core(q: CanvasRenderingContext2D, city: City, base: number, w: number, z: number, u: number, snow: string, shade: string) {
  const r = rng(city.id.charCodeAt(0) * 971 + city.id.charCodeAt(1) * 31 + city.id.charCodeAt(2)), top = base - city.total * z, wob = (y: number, k: number) => y + Math.sin(k * 1.7 + (y / u) * 0.13) * 1.8 * u;
  for (const b of city.bands) {
    const y0 = base - b.from * z, y1 = base - b.to * z;
    q.fillStyle = mix(snow, shade, 0.04 + r() * 0.34);
    q.beginPath();
    q.moveTo(0, y0 + 2 * u);
    for (let k = 0; k <= 6; k++) q.lineTo((w * k) / 6, wob(y1, k));
    q.lineTo(w, y0 + 2 * u);
    q.fill();
    q.beginPath();
    for (let k = 0; k <= 6; k++) { if (k) q.lineTo((w * k) / 6, wob(y1, k)); else q.moveTo(0, wob(y1, k)); }
    q.lineWidth = Math.min(2.6 * u, Math.max(0.8 * u, (y0 - y1) * 0.3));
    q.strokeStyle = alpha(mix(shade, "#21457f", 0.5), 0.62);
    q.stroke();
  }
  q.save();
  q.globalCompositeOperation = "source-atop";
  const side = q.createLinearGradient(0, 0, w, 0);
  side.addColorStop(0, "rgba(255,255,255,0.75)");
  side.addColorStop(0.16, "rgba(255,255,255,0.2)");
  side.addColorStop(0.5, "rgba(40,84,160,0.05)");
  side.addColorStop(1, "rgba(18,46,104,0.62)");
  q.fillStyle = side;
  q.fillRect(0, top - 4 * u, w, base - top + 6 * u);
  const area = ((base - top) / u) * (w / u);
  for (let i = 0; i < area / 95; i++) { q.globalAlpha = r() * 0.9; q.fillStyle = r() < 0.7 ? "#fff" : "#7fa0d8"; const s = (0.8 + r() * 1.5) * u; q.fillRect(r() * w, top + r() * (base - top), s, s); }
  q.restore();
}
