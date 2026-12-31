/** Breaking Warning Card (video): the camera dives onto one live warning, which stands up as walls of light around its storm, with the towns in the way, the time left and what to do. */
import { backdrop, shade } from "../backdrop";
import { GOLD, clamp, ease, halo, panel as glass, smooth, titleBlock, alpha, type Ctx } from "../broadcast";
import { toBox } from "../geo";
import { onStage } from "../maps/build";
import { heading } from "../maps/board";
import { DrapeScene, type Frame } from "../maps/scene";
import { across, curtain, dive, finely } from "../maps/walls";
import { foot } from "../painted";
import { paintEcho, radarEcho, type Echo } from "../radar";
import { loadScans, milesApart, scanFrames } from "../scans";
import { mix } from "../sky/kit";
import type { Rect } from "../scene3d";
import { loadStage, mapLayout } from "../stage";
import { advice, loadWarned, placesIn, shapeOf, type Warned } from "../warned";
import type { Studio } from "./types";

const KIND: Record<string, RegExp> = { tor: /^Tornado/, svr: /^Severe Thunder/, ff: /^Flash Flood/, winter: /Snow|Blizzard|Ice|Winter/ };
const live = async () => (await loadWarned()).slice(0, 60).map((w) => ({ value: w.id, label: `${w.event}: ${w.area.split(";")[0]}`.slice(0, 58) }));
const inside = (ring: [number, number][], x: number, y: number) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; } return hit; };

export const breaking: Studio = {
  area: "none",
  seconds: { choices: [12, 16, 22], value: 16 },
  options: [
    { key: "which", label: "Which warning", kind: "choice", choices: [{ value: "auto", label: "Most dangerous right now" }, { value: "tor", label: "Tornado" }, { value: "svr", label: "Severe thunderstorm" }, { value: "ff", label: "Flash flood" }, { value: "winter", label: "Snow and ice" }], value: "auto" },
    { key: "one", label: "Or pick one", kind: "choice", choices: [{ value: "", label: "Choose for me" }], value: "", load: live },
    { key: "wall", label: "Wall height", kind: "range", min: 0, max: 2, step: 0.1, value: 1 },
    { key: "slam", label: "Breaking banner at the start", kind: "toggle", value: true },
    { key: "advice", label: "What to do", kind: "toggle", value: true },
    { key: "lift", label: "Radar height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    progress("Reading the live warnings", 0.03);
    const list = await loadWarned(ask.colors), one = String(ask.values.one), kind = String(ask.values.which), pickOne = list.find((w) => w.id === one), notes: string[] = [];
    if (one && !pickOne) notes.push("The warning you picked has ended, so this shows the most dangerous one now.");
    const pool = pickOne ? [pickOne] : list.filter((w) => !KIND[kind] || KIND[kind].test(w.event));
    if (!pool.length) throw new Error(list.length ? "No warning of that kind is in effect right now. Pick another kind." : "No warnings are in effect right now.");
    let w: Warned | null = null, rings: Warned["rings"] = [];
    for (const x of pool.slice(0, 6)) { rings = await shapeOf(x).catch(() => []); if (rings.length) { w = x; break; } }
    if (!w) throw new Error("The warning's shape isn't posted yet. Try again in a minute.");
    const W0 = w, pts = rings.flat(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), low = (a: number[]) => a.reduce((m, v) => Math.min(m, v)), high = (a: number[]) => a.reduce((m, v) => Math.max(m, v)), lon = (low(xs) + high(xs)) / 2, lat = (low(ys) + high(ys)) / 2;
    const reach = Math.max(milesApart(low(ys), lon, high(ys), lon), milesApart(lat, low(xs), lat, high(xs))) / 2, miles = Math.round(Math.max(11, reach * 1.16)), far = Math.round(Math.max(150, miles * 3.4)), storm = /Tornado|Thunder|Flash|Squall|Extreme Wind/.test(w.event), layout = mapLayout(ask.ratio, ask.values.advice ? 366 : 268);
    const at = (m: number) => ({ selection: { kind: "spot" as const, spot: { name: w!.event, lat, lon }, miles: m }, style: ask.style, layout, detail: ask.detail });
    const wide = await loadStage(at(far), (l, p) => progress(l, 0.05 + p * 0.35)), close = await loadStage(at(miles), (l, p) => progress(l, 0.4 + p * 0.3));
    const now = Date.now(), none: Echo = { dbz: new Float32Array(4).fill(-99), w: 2, h: 2 };
    progress("Reading the radar", 0.72);
    const single = async (s: typeof wide): Promise<{ frames: Frame[]; cols: number; rows: number; frameAt: (ms: number) => number; from: number; to: number; seen: boolean }> => {
      const cols = 260, rows = Math.round(cols * s.depth), e = await radarEcho(s.box, s.depth).catch(() => null), q = e ?? none, pic = paintEcho(q, 1100, Math.round(1100 * s.depth), ask.colors, undefined, 14), height = new Uint8Array(cols * rows);
      if (e) for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const v = e.dbz[Math.floor(((y + 0.5) / rows) * e.h) * e.w + Math.floor(((x + 0.5) / cols) * e.w)]; height[y * cols + x] = clamp((v - 14) / 58) * 255; }
      return { frames: [{ color: pic, height }], cols, rows, frameAt: () => 0, from: now, to: now, seen: !!e };
    };
    const back = single(wide), scans = storm ? await loadScans(close.box, close.depth, lat, lon, now - 45 * 60_000, now + 60_000, 10, { width: 760, tell: (d, n) => progress(`Reading the radar's scans, ${d} of ${n}`, 0.72 + (0.25 * d) / n) }).catch(() => null) : null;
    const front = scans && scans.scans.length > 1 ? (() => { const cols = 300, rows = Math.round(cols * close.depth), s = scans.scans; return { ...scanFrames(close.box, s, cols, rows, ask.colors, { width: 1100, floor: 14 }), cols, rows, from: s[0].ms, to: s[s.length - 1].ms, seen: true }; })() : await single(close), behind = await back;
    if (!front.seen) notes.push("The radar didn't answer, so the map shows the warning without it.");
    // Where the storm goes from here, when the office gave its motion.
    const m = w.motion, k = Math.cos((lat * Math.PI) / 180), step = (min: number): [number, number] => { const d = ((m!.mph * ((now - m!.at) / 3.6e6 + min / 60)) / 69), r = (m!.toward * Math.PI) / 180; return [m!.lon + (d * Math.sin(r)) / k, m!.lat + d * Math.cos(r)]; };
    const track = m ? Array.from({ length: 25 }, (_, i) => step(i * 2.5)) : [], stop = track.findIndex((p, i) => i > 1 && !rings.some((r) => inside(r, p[0], p[1]))), path = track.slice(0, stop < 0 ? track.length : Math.max(3, stop + 1));
    const tz = (ms: number) => { const off = w!.ends !== null && w!.until ? w!.until : ""; const hit = /(\d+):(\d+) ([AP])M/.exec(off); if (!hit || w!.ends === null) return ""; const end = ((+hit[1] % 12) + (hit[3] === "P" ? 12 : 0)) * 60 + +hit[2], v = (((end - Math.round((w!.ends - ms) / 60_000)) % 1440) + 1440) % 1440; return `${Math.floor(v / 60) % 12 || 12}:${String(v % 60).padStart(2, "0")} ${v < 720 ? "AM" : "PM"}`; };
    const towns = close.cities.filter((c) => rings.some((r) => inside(r, c[2], c[3]))).map((c) => {
      let eta: number | null = null;
      if (m) { const [sx, sy] = step(0), dx = (c[2] - sx) * k * 69, dy = (c[3] - sy) * 69, r = (m.toward * Math.PI) / 180, along = dx * Math.sin(r) + dy * Math.cos(r), off = Math.abs(dx * Math.cos(r) - dy * Math.sin(r)); if (along > 0.5 && off < 5 + along * 0.12) eta = (along / m.mph) * 60; }
      const [u, v] = toBox(close.box, c[2], c[3]);
      return { name: c[0], pop: c[4], u, v, eta };
    }).sort((a, b) => b.pop - a.pop);
    const names = Object.fromEntries(wide.states.map((s) => [s.id, s.name])), where = placesIn(w.area, names, 2), left = w.ends === null ? null : Math.max(1, Math.round((w.ends - now) / 60_000)), span = w.ends === null ? 1 : Math.max(1, (w.ends - w.sent) / 60_000), loud = w.level === 2 && /Tornado|Flash/.test(w.event) ? w.event.replace("Warning", "Emergency") : w.event, [big, small] = advice(w.event);
    return {
      title: loud,
      sub: `${where} until ${w.until}`,
      notes,
      film(o) {
        const { width: W, height: H, seconds } = o, k0 = W / 1080, S = layout.stage, font = close.fonts, make = (s: typeof wide, r: typeof front) => { const sc = new DrapeScene({ ...onStage(s, ask.values), mask: new Uint8Array(s.cols * s.rows).fill(255), lift: 0.34 * Number(ask.values.lift), frames: r.frames, heightCols: r.cols, heightRows: r.rows, edges: [] }); sc.resize(W, H); return sc; };
        const A = make(wide, behind), B = make(close, front), toWide = across(close.focus, close.box, wide.box), shapes = rings.map((r) => r.map(([x, y]) => toBox(close.box, x, y) as [number, number])), far0 = rings.map((r) => r.map(([x, y]) => toBox(wide.box, x, y) as [number, number])), fine = shapes.map((r) => finely(r)), fineFar = far0.map((r) => finely(r)), way = path.map(([x, y]) => toBox(close.box, x, y));
        const T = { go: ask.values.slam ? 1.5 : 0.5, land: ask.values.slam ? 4.1 : 3.1 }, tone = W0.color, hot = mix(tone, "#ffffff", 0.35);
        const view = (t: number, isClose: boolean) => {
          const q = smooth((t - T.go) / (T.land - T.go)), r = dive(wide.focus, toWide, q), after = smooth((t - T.land) / Math.max(1, seconds - T.land)), loop = 8.5, scan = front.from + (front.to - front.from) * smooth(((Math.max(0, t - T.land + 0.9)) % loop) / 3);
          return { fit: isClose ? across(r, wide.box, close.box) : r, frame: isClose ? front.frameAt(scan) : 0, time: t, top: 99, sweep: isClose ? 1 : smooth((t - 0.1) / 1), rise: 1, pitch: 0.16 + 0.78 * smooth((t - T.go - 0.7) / (T.land - T.go)), bearing: 0.3 * smooth((t - T.go - 0.5) / 3) - 0.5 * after, zoom: 1.02 + 0.05 * after, scan };
        };
        let veil: HTMLCanvasElement | null = null;
        const drawn = towns.slice(0, 26), many = drawn.filter((x) => x.eta !== null).length;
        return {
          seconds,
          seek() {},
          draw(g, t) {
            const c: Ctx = { g, u: k0, font }, { u } = c, q = smooth((t - T.go) / (T.land - T.go)), over = smooth((q - 0.72) / 0.2), vb = view(t, true);
            backdrop(g, W, H);
            if (over < 1) { A.render(view(t, false)); g.drawImage(A.canvas, 0, 0); }
            if (over > 0) { B.render(vb); g.save(); g.globalAlpha = over; g.drawImage(B.canvas, 0, 0); g.restore(); }
            g.save();
            g.beginPath();
            g.rect(0, 0, W, (S.y + S.h + 14) * u);
            g.clip();
            const on = over > 0.5 ? B : A, rise = smooth((t - T.land + 0.5) / 1.3), wall = 0.2 * Number(ask.values.wall) * rise;
            for (const r of over > 0.5 ? fine : fineFar) curtain(c, (x, y, h) => on.project(x, y, h ?? 0.004), r, wall, tone, t, smooth((t - 0.4) / 0.6));
            // A beacon calls the eye to the spot before the camera falls toward it.
            if (q < 0.6) {
              const [bx, by] = A.project((toWide[0] + toWide[2]) / 2, (toWide[1] + toWide[3]) / 2, 0.004), a = smooth((t - 0.4) / 0.4) * (1 - q / 0.6);
              for (let i = 0; i < 3; i++) { const p = (t * 0.8 + i / 3) % 1; g.beginPath(); g.ellipse(bx, by, (40 + p * 190) * u, (40 + p * 190) * u * 0.94, 0, 0, 7); g.strokeStyle = alpha(tone, a * (1 - p) * 0.95); g.lineWidth = 6 * u * (1 - p * 0.6); g.stroke(); }
            }
            if (over > 0.5) {
              const P = (x: number, y: number) => B.project(x, y, 0.012);
              // The storm's way ahead: chevrons run along it.
              const tk = smooth((t - T.land - 1.9) / 1.1);
              if (way.length > 2 && tk > 0) {
                const line = way.map(([x, y]) => P(x, y)), len = [0];
                line.forEach(([x, y], i) => { if (i) len.push(len[i - 1] + Math.hypot(x - line[i - 1][0], y - line[i - 1][1])); });
                const total = len[len.length - 1], spotAt = (d: number) => { let i = 1; while (i < line.length - 1 && len[i] < d) i++; const f = (d - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]), a = line[i - 1], b = line[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[1] - a[1], b[0] - a[0])]; };
                g.save();
                g.lineCap = g.lineJoin = "round";
                for (const [wd, col] of [[20, "rgba(3,6,14,0.55)"], [13, alpha("#ffffff", 0.2)]] as const) { g.beginPath(); for (let d = 0; d <= total * tk; d += 8 * u) { const [x, y] = spotAt(d); if (d) g.lineTo(x, y); else g.moveTo(x, y); } g.lineWidth = wd * u; g.strokeStyle = col; g.stroke(); }
                const gap = 34 * u;
                for (let d = (t * 70 * u) % gap; d < total * tk; d += gap) { const [x, y, r] = spotAt(d), a = Math.min(1, d / (40 * u), (total * tk - d) / (30 * u) + 0.2); g.save(); g.translate(x, y); g.rotate(r); g.globalAlpha = Math.max(0, a); g.beginPath(); g.moveTo(-8 * u, -9 * u); g.lineTo(5 * u, 0); g.lineTo(-8 * u, 9 * u); g.lineWidth = 5 * u; g.strokeStyle = "#ffffff"; g.shadowColor = tone; g.shadowBlur = 14 * u; g.stroke(); g.restore(); }
                g.restore();
              }
              const put: number[][] = [];
              drawn.forEach((x, i) => {
                const [px, py] = P(x.u, x.v), wait = x.eta !== null && many ? clamp(x.eta / 45) * 1.8 : 0.3 + Math.min(12, i) * 0.12, a = ease((t - T.land - 1 - wait) / 0.5), size = 27 * u;
                g.font = `800 ${size}px ${font.display}`;
                const tw = g.measureText(x.name.toUpperCase()).width / 2 + 12 * u, tall = (x.eta === null ? 34 : 60) * u;
                if (put.length >= 8 || py < (S.y + 62) * u || py > (S.y + S.h - 30) * u || px - tw < 14 * u || px + tw > W - 14 * u || put.some((o) => Math.abs(o[0] - px) < o[2] + tw && Math.abs(o[1] - py) < Math.max(o[3], tall) + 6 * u)) return;
                put.push([px, py, tw, tall]);
                if (a <= 0) return;
                g.save();
                g.globalAlpha = a;
                if (a < 1) { g.beginPath(); g.arc(px, py, (8 + 46 * a) * u, 0, 7); g.strokeStyle = alpha(hot, 1 - a); g.lineWidth = 5 * u; g.stroke(); }
                g.beginPath();
                g.arc(px, py, 7 * u, 0, 7);
                g.fillStyle = "#fff";
                g.shadowColor = tone;
                g.shadowBlur = 16 * u;
                g.fill();
                g.shadowBlur = 0;
                g.lineWidth = 3 * u;
                g.strokeStyle = "#0a0f1e";
                g.stroke();
                halo(c, x.name.toUpperCase(), px, py - 16 * u, { font: `800 ${size}px ${font.display}`, color: "#fff", glow: tone, width: 7 });
                if (x.eta !== null) halo(c, `NEAR ${tz(now + x.eta * 60_000)}`, px, py + 30 * u, { font: `700 ${17 * u}px ${font.mono}`, color: hot, width: 6 });
                g.restore();
              });
              const a = ease((t - T.land) / 0.6);
              if (front.to > front.from && a > 0) { const say = `RADAR ${tz(vb.scan) || new Date(vb.scan).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`; g.save(); g.globalAlpha = a; halo(c, say, 1036 * u, (S.y + 34) * u, { align: "right", font: `700 ${21 * u}px ${font.mono}`, color: GOLD, width: 7 }); g.restore(); }
            }
            g.restore();
            g.drawImage((veil ??= shade(W, H, S.y, layout.panel)), 0, 0);
            titleBlock(c, layout.title * u, t, { kick: W0.level === 2 ? "Breaking · Life-threatening" : "Breaking", title: o.title, sub: o.sub, width: W });
            panel(c, t);
            if (ask.values.slam) slam(c, t);
            foot(c, W, H, t, `${W0.office} · Issued ${W0.issued}${front.seen ? " · NEXRAD radar" : ""}`, close.credit, close.logo);
          },
          dispose() { A.dispose(); B.dispose(); },
        };

        /** Time left, the threats and what to do. */
        function panel(c: Ctx, t: number) {
          const { g, u } = c, a = ease((t - T.go - 0.4) / 0.7), x = 40 * u, y = layout.panel * u + (1 - a) * 40 * u, w = 1000 * u, top = 268 * u, R = 98 * u, cx = x + 142 * u, cy = y + top / 2 - 2 * u;
          if (a <= 0) return;
          g.save();
          g.globalAlpha = a;
          glass(c, x, y, w, top, tone);
          const part = left === null ? 1 : clamp(left / span), run = part * smooth((t - T.go - 0.5) / 1.5);
          g.lineCap = "round";
          g.beginPath(); g.arc(cx, cy, R, 0, 7); g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = 17 * u; g.stroke();
          g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * run); g.strokeStyle = tone; g.shadowColor = tone; g.shadowBlur = 26 * u; g.stroke();
          g.shadowBlur = 0;
          const e = -Math.PI / 2 + Math.PI * 2 * run; g.beginPath(); g.arc(cx + R * Math.cos(e), cy + R * Math.sin(e), 6 * u, 0, 7); g.fillStyle = "#fff"; g.fill();
          const long = left !== null && left >= 100, days = left !== null && left >= 2880, num = left === null ? "NOW" : String(days ? Math.round(left / 1440) : long ? Math.round(left / 60) : left);
          g.textAlign = "center";
          halo(c, num, cx, cy + (left === null ? 14 : 24) * u, { font: `800 ${(left === null ? 62 : 96) * u}px ${font.display}`, color: "#fff", glow: tone, width: 4 });
          g.font = `700 ${16 * u}px ${font.mono}`;
          g.fillStyle = hot;
          g.fillText(left === null ? "IN EFFECT" : days ? "DAYS LEFT" : long ? "HOURS LEFT" : "MINUTES LEFT", cx, cy + 52 * u);
          const bx = x + 286 * u, bw = w - 286 * u - 24 * u;
          heading(c, { x: bx - 24 * u, y: y + 2 * u, w: bw + 48 * u, h: top }, "IN EFFECT UNTIL", `ISSUED ${W0.issued}`.toUpperCase());
          g.textAlign = "left";
          const until = W0.until.toUpperCase();
          let size = 64;
          do g.font = `800 ${size * u}px ${font.display}`; while (g.measureText(until).width > bw && size-- > 30);
          g.fillStyle = "#fff";
          g.shadowColor = tone;
          g.shadowBlur = 16 * u;
          g.fillText(until, bx, y + 106 * u);
          g.shadowBlur = 0;
          const cells = (W0.threats.length ? W0.threats : [{ k: "Towns inside", v: towns.length ? String(towns.length) : "None" }, { k: "Largest", v: towns[0]?.name ?? "Rural area" }]).slice(0, 4), gap = 12 * u, cw = (bw - gap * (cells.length - 1)) / cells.length, ch = 108 * u, yy = y + top - ch - 22 * u;
          cells.forEach((s: Warned["threats"][number], i) => {
            const b = ease((t - T.land + 0.6 - i * 0.14) / 0.5), xx = bx + i * (cw + gap), col = s.hot ? "#ff4b57" : tone, glow = s.hot ? 0.5 + 0.5 * Math.sin(t * 4) : 0;
            g.globalAlpha = a * b;
            g.beginPath();
            g.roundRect(xx, yy + (1 - b) * 24 * u, cw, ch, 14 * u);
            g.fillStyle = alpha(col, 0.13 + 0.1 * glow);
            g.fill();
            g.strokeStyle = alpha(col, 0.9);
            g.lineWidth = 2 * u;
            g.stroke();
            g.textAlign = "center";
            g.font = `700 ${14 * u}px ${font.mono}`;
            g.fillStyle = mix(col, "#ffffff", 0.45);
            g.fillText(s.k.toUpperCase(), xx + cw / 2, yy + 34 * u, cw - 10 * u);
            let fs = 42;
            do g.font = `800 ${fs * u}px ${font.display}`; while (g.measureText(s.v).width > cw - 18 * u && fs-- > 17);
            g.fillStyle = "#fff";
            g.fillText(s.v, xx + cw / 2, yy + 80 * u);
          });
          if (ask.values.advice) {
            const b = ease((t - T.land) / 0.6), ay = y + top + 14 * u, ah = 84 * u, sh = ((t * 0.32) % 1.6) * w - w * 0.3;
            g.globalAlpha = a * b;
            g.beginPath();
            g.roundRect(x, ay, w, ah, 16 * u);
            g.save();
            g.clip();
            const bg = g.createLinearGradient(x, 0, x + w, 0);
            bg.addColorStop(0, mix("#c4122e", "#05070f", 0.12)); bg.addColorStop(1, mix("#c4122e", "#05070f", 0.62));
            g.fillStyle = bg;
            g.fillRect(x, ay, w, ah);
            const li = g.createLinearGradient(x + sh - 120 * u, 0, x + sh + 120 * u, 40 * u);
            li.addColorStop(0, "rgba(255,255,255,0)"); li.addColorStop(0.5, "rgba(255,255,255,0.3)"); li.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = li;
            g.fillRect(x, ay, w, ah);
            g.restore();
            g.strokeStyle = "rgba(255,190,190,0.75)";
            g.lineWidth = 2 * u;
            g.stroke();
            g.textAlign = "left";
            g.font = `800 ${46 * u}px ${font.display}`;
            g.fillStyle = "#fff";
            g.fillText(big, x + 26 * u, ay + 58 * u);
            const used = g.measureText(big).width + 52 * u;
            g.font = `600 ${23 * u}px ${font.body}`;
            g.fillStyle = "#ffe3e3";
            g.fillText(small, x + used, ay + 51 * u, w - used - 22 * u);
          }
          g.restore();
        }
        /** The opening banner: it slams in, shakes, then splits away before the camera drops. */
        function slam(c: Ctx, t: number) {
          if (t > 2) return;
          const { g, u } = c, hit = clamp((t - 0.12) / 0.26), inn = 1 - (1 - hit) ** 4, out = smooth((t - 1.45) / 0.4), y = (S.y + S.h * 0.46) * u, h = 236 * u, shake = hit >= 1 ? Math.exp(-(t - 0.38) * 9) * Math.sin(t * 90) * 12 * u : 0;
          if (hit <= 0 || out >= 1) return;
          g.save();
          g.fillStyle = `rgba(3,5,12,${0.55 * inn * (1 - out)})`;
          g.fillRect(0, 0, W, H);
          for (const half of out > 0 ? [0, 1] : [2]) {
            g.save();
            g.beginPath();
            if (half === 2) g.rect(0, 0, W, H);
            else g.rect(0, half ? y : y - H, W, H);
            g.clip();
            g.translate(-(1 - inn) * W * 1.3 + shake + (half ? 1 : -1) * out * W * 1.25, 0);
            g.transform(1, 0, -0.16, 1, 0.16 * y, 0);
            for (const [dy, hh, col] of [[-h / 2 - 20 * u, 9 * u, "#ffffff"], [h / 2 + 11 * u, 9 * u, "#ffffff"]] as const) { g.fillStyle = col; g.fillRect(-W * 0.2, y + dy, W * 1.4, hh); }
            const r = g.createLinearGradient(0, y - h / 2, 0, y + h / 2);
            r.addColorStop(0, "#ff3a4a"); r.addColorStop(0.5, "#d0102c"); r.addColorStop(1, "#7d0518");
            g.shadowColor = "#ff2038";
            g.shadowBlur = 70 * u;
            g.fillStyle = r;
            g.fillRect(-W * 0.2, y - h / 2, W * 1.4, h);
            g.shadowBlur = 0;
            const lx = ((t - 0.35) / 0.8) * W * 1.5 - W * 0.2, li = g.createLinearGradient(lx - 140 * u, 0, lx + 140 * u, 0);
            li.addColorStop(0, "rgba(255,255,255,0)"); li.addColorStop(0.5, "rgba(255,255,255,0.55)"); li.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = li;
            g.fillRect(-W * 0.2, y - h / 2, W * 1.4, h);
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.font = `800 ${226 * u}px ${font.display}`;
            g.fillStyle = "#fff";
            g.shadowColor = "rgba(60,0,8,0.9)";
            g.shadowBlur = 22 * u;
            g.fillText("BREAKING", W / 2, y + 12 * u);
            g.restore();
          }
          const f = clamp(1 - Math.abs(t - 0.4) / 0.14);
          if (f > 0) { g.fillStyle = `rgba(255,255,255,${0.75 * f})`; g.fillRect(0, 0, W, H); }
          g.restore();
        }
      },
    };
  },
};
