/**
 * The film every 3D data map plays: the land rises and tilts, a blade of light sweeps the data in,
 * towns settle over it and the camera keeps drifting. Words and panels live outside the map stage.
 */
import { backdrop, shade } from "../backdrop";
import { drawBrand } from "../brand";
import { TEXT, alpha, ease, halo, smooth, titleBlock, type Ctx } from "../broadcast";
import { toBox } from "../geo";
import type { Film } from "../items/types";
import type { Rect } from "../scene3d";
import type { Stage } from "../stage";
import { flags, type Flag } from "./board";
import type { DrapeScene, DrapeView } from "./scene";

export type Place = { name: string; u: number; v: number; color: string; value?: string; /** Bigger towns and higher levels first. */ rank: number };
export type MapFilm = {
  stage: Stage; scene: DrapeScene; width: number; height: number; seconds: number;
  kick: string; title: string; sub: string; source: string;
  top: number;
  places: Place[];
  labels?: number;
  pitch?: number;
  /** Where the camera flies once the data is in (0..1 of the map). */
  close?: Rect | null;
  /** Which painted moment shows at `t` (0 for a single one). */
  frame?: (t: number) => number;
  /** Values standing over the map; towns keep clear of them. */
  flags?: Flag[];
  panel: (c: Ctx, box: { x: number; y: number; w: number; h: number }, t: number) => void;
  over?: (c: Ctx, t: number, at: (u: number, v: number) => [number, number]) => void;
};
export const SWEEP = { from: 1.1, to: 3.3 };

export function mapFilm(o: MapFilm): Film {
  const { width: W, height: H, stage, scene, seconds } = o, k = W / 1080, L = stage.layout, font = stage.fonts;
  scene.resize(W, H);
  let veil: HTMLCanvasElement | null = null;
  const wide = stage.focus, near = o.close ?? wide;
  const fit = (k: number) => wide.map((v, i) => v + (near[i] - v) * k) as Rect;
  const view = (t: number): DrapeView => ({
    fit: fit(smooth((t - SWEEP.to - 0.2) / 2.2)),
    frame: o.frame?.(t) ?? 0, time: t, top: o.top,
    sweep: smooth((t - SWEEP.from) / (SWEEP.to - SWEEP.from)),
    rise: ease(t / 1.8),
    pitch: 0.05 + (o.pitch ?? 0.66) * smooth(t / 2.6),
    bearing: (-0.1 + 0.2 * smooth(t / seconds)) * smooth(t / 2.2),
    zoom: 1.05 - 0.05 * ease(t / 2.4) + 0.03 * smooth((t - 2.4) / Math.max(1, seconds - 2.4)),
  });

  // Towns are chosen once, from where the camera ends up, so none blink in and out as it drifts.
  const chosen: Place[] = [];
  scene.aim(view(seconds));
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = `700 19px ${font.mono}`;
  const taken: number[][] = [], S = L.stage;
  for (const f of o.flags ?? []) {
    const [px, py] = scene.project(f.u, f.v), size = f.size ?? 52;
    measure.font = `800 ${size}px ${font.display}`;
    const w = Math.max(measure.measureText(f.value).width, f.words.length * 12) + 20;
    taken.push([px / k - w / 2, py / k - 106 - size, w, size + 122]);
  }
  measure.font = `700 19px ${font.mono}`;
  for (const p of [...o.places].sort((a, b) => b.rank - a.rank)) {
    if (chosen.length >= (o.labels ?? 9)) break;
    const [px, py] = scene.project(p.u, p.v), x = px / k, y = py / k;
    const w = Math.max(measure.measureText(p.name.toUpperCase()).width, 60) + 34, h = p.value ? 96 : 50;
    if (x - w / 2 < 16 || x + w / 2 > 1064 || y - h < S.y - 6 || y + 14 > S.y + S.h + 10) continue;
    if (taken.some(([a, b, c, d]) => x - w / 2 < a + c && x + w / 2 > a && y - h < b + d && y + 14 > b)) continue;
    taken.push([x - w / 2 - 14, y - h - 12, w + 28, h + 40]);
    chosen.push(p);
  }

  function towns(c: Ctx, t: number) {
    const { g, u } = c;
    chosen.forEach((p, i) => {
      const pop = ease((t - SWEEP.to - (o.close ? 1.7 : -0.5) - i * 0.09) / 0.5);
      if (pop <= 0) return;
      const [x, y] = scene.project(p.u, p.v), up = (1 - pop) * 16 * u;
      g.save();
      g.globalAlpha = pop;
      g.fillStyle = "#fff";
      g.shadowColor = p.color;
      g.shadowBlur = 14 * u;
      g.beginPath();
      g.arc(x, y, 5 * u, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      if (p.value) {
        halo(c, p.value, x, y - 16 * u + up, { font: `800 ${44 * u}px ${font.display}`, color: "#fff", glow: p.color, width: 8 });
        g.fillStyle = p.color;
        g.fillRect(x - 15 * u, y - 12 * u + up, 30 * u, 3.5 * u);
      }
      halo(c, p.name.toUpperCase(), x, y - (p.value ? 60 : 15) * u + up, { font: `700 ${19 * u}px ${font.mono}`, color: TEXT, width: 6 });
      g.restore();
    });
  }

  return {
    seconds,
    seek() {},
    draw(g, t) {
      scene.render(view(t));
      const c: Ctx = { g, u: k, font };
      backdrop(g, W, H);
      g.drawImage(scene.canvas, 0, 0);
      g.drawImage((veil ??= shade(W, H, S.y, L.panel)), 0, 0);
      o.over?.(c, t, (u, v) => scene.project(u, v));
      towns(c, t);
      if (o.flags) flags(c, t, o.flags, (u, v) => scene.project(u, v), SWEEP.to + (o.close ? 1.7 : 0));
      titleBlock(c, L.title * k, t, { kick: o.kick, title: o.title, sub: o.sub, width: W });
      const a = ease((t - 0.5) / 0.8);
      g.save();
      g.globalAlpha = a;
      g.translate(0, (1 - a) * 40 * k);
      o.panel(c, { x: 40 * k, y: L.panel * k, w: 1000 * k, h: L.panelH * k }, t);
      g.restore();
      g.save();
      g.globalAlpha = ease((t - 0.7) / 0.8);
      g.textAlign = "left";
      g.font = `700 ${13 * k}px ${font.mono}`;
      g.fillStyle = alpha(TEXT, 0.72);
      g.fillText(o.source.toUpperCase(), 42 * k, H - 34 * k, 690 * k);
      g.font = `500 ${11 * k}px ${font.body}`;
      g.fillStyle = "rgba(255,255,255,0.5)";
      g.fillText(stage.credit, 42 * k, H - 14 * k, 690 * k);
      g.restore();
      drawBrand(g, W, H, stage.logo, font.body);
    },
    dispose: () => scene.dispose(),
  };
}

/** The best-known towns on the map, those under the data first. */
export function townsOver(stage: Stage, level: (u: number, v: number) => number, color: (level: number) => string): Place[] {
  const seen = new Set<string>();
  return stage.cities.flatMap(([name, , lon, lat, pop], i) => {
    const [u, v] = toBox(stage.box, lon, lat);
    if (u < 0 || u > 1 || v < 0 || v > 1 || seen.has(name)) return [];
    const l = level(u, v);
    // Off the data only the very largest cities stay, for bearings.
    if (l < 0 && i > 40) return [];
    seen.add(name);
    return [{ name, u, v, color: l < 0 ? "#8fa3d8" : color(l), rank: Math.log10(pop) + (l + 1) * 0.9 }];
  });
}

/** Frames the raised areas when they fill only part of the map; never closer than the map stays sharp. */
export function closeUp(stage: Stage, inside: (cell: number) => boolean, most = 1.75): Rect | null {
  const { cols, rows, focus } = stage;
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const u = (i + 0.5) / cols, v = (j + 0.5) / rows;
    if (u < focus[0] || u > focus[2] || v < focus[1] || v > focus[3] || !inside(j * cols + i)) continue;
    x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
  }
  if (x1 <= x0) return null;
  const fw = focus[2] - focus[0], fh = focus[3] - focus[1];
  const part = Math.min(1, Math.max(1 / most, (x1 - x0) / fw * 1.35, (y1 - y0) / fh * 1.35));
  if (part > 0.9) return null;
  const w = fw * part, h = fh * part;
  const cx = Math.min(focus[2] - w / 2, Math.max(focus[0] + w / 2, (x0 + x1) / 2)), cy = Math.min(focus[3] - h / 2, Math.max(focus[1] + h / 2, (y0 + y1) / 2));
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}
