/** Turns outlook and alert polygons into painted, raised layers, and answers what they cover. */
import type { Line } from "../scene3d";
import { dissolve } from "./dissolve";
import { latAt, toBox } from "../geo";
import { tracePath, type Stage } from "../stage";
import type { Edge, Frame } from "./scene";

export type Geometry = { type: string; coordinates?: unknown; geometries?: Geometry[] } | null;
export type Area = { level: number; polygons: Line[][]; color: string; opacity: number; /** 0..1 of full height. */ raise: number; dashed?: boolean; hatch?: boolean; /** Draw neighbors as one outline. */ merge?: boolean; /** No glowing outline. */ plain?: boolean };

export function polygonsOf(g: Geometry): Line[][] {
  if (!g) return [];
  if (g.type === "Polygon") return [g.coordinates as Line[]];
  if (g.type === "MultiPolygon") return g.coordinates as Line[][];
  return g.type === "GeometryCollection" ? (g.geometries ?? []).flatMap(polygonsOf) : [];
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The same hue, lifted until it reads on a dark map. */
export function vivid(hex: string, least = 0.42) {
  let c = channels(hex);
  const lum = () => (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255;
  for (let i = 0; i < 12 && lum() < least; i++) c = c.map((v) => v + (255 - v) * 0.12);
  return `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

const outline = (stage: Stage, a: Area, w: number, h: number) => {
  const p = new Path2D();
  for (const poly of a.polygons) for (const ring of poly) tracePath(p, stage.box, ring, w, h);
  return p;
};

export function paintAreas(stage: Stage, areas: Area[]) {
  const sorted = [...areas].sort((a, b) => a.level - b.level);
  const w = 1536, h = Math.round(w * stage.depth);
  const color = document.createElement("canvas");
  color.width = w;
  color.height = h;
  const g = color.getContext("2d")!;
  const sheet = new OffscreenCanvas(w, h), ink = sheet.getContext("2d")!;
  for (const a of sorted) {
    const p = outline(stage, a, w, h);
    ink.lineJoin = "round";
    ink.lineWidth = w * 0.006;
    // Each level replaces the one under it, so colors stay true to the legend. The slight growth
    // paints the plateau's walls. Drawn solid on its own sheet first, so fill and growth don't double up.
    ink.clearRect(0, 0, w, h);
    ink.fillStyle = ink.strokeStyle = a.color;
    ink.fill(p, "evenodd");
    ink.stroke(p);
    if (a.hatch) {
      ink.globalCompositeOperation = "source-atop";
      ink.strokeStyle = "rgba(10,4,16,0.55)";
      ink.lineWidth = w * 0.0022;
      ink.beginPath();
      for (let x = -h; x < w; x += w * 0.011) { ink.moveTo(x, h); ink.lineTo(x + h, 0); }
      ink.stroke();
      ink.globalCompositeOperation = "source-over";
    }
    g.globalCompositeOperation = "destination-out";
    g.globalAlpha = 1;
    g.drawImage(sheet, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = a.opacity;
    g.drawImage(sheet, 0, 0);
  }

  const hc = 640, hr = Math.round(hc * stage.depth), up = new OffscreenCanvas(hc, hr).getContext("2d", { willReadFrequently: true })!;
  up.fillStyle = "#000";
  up.fillRect(0, 0, hc, hr);
  up.lineJoin = "round";
  for (const a of sorted) {
    const v = Math.round(a.raise * 255), p = outline(stage, a, hc, hr);
    up.fillStyle = up.strokeStyle = `rgb(${v},${v},${v})`;
    up.fill(p, "evenodd");
    up.lineWidth = hc * 0.004;
    up.stroke(p);
  }
  const px = up.getImageData(0, 0, hc, hr).data;
  const frame: Frame = { color, height: Uint8Array.from({ length: hc * hr }, (_, i) => px[i * 4]) };
  const edges: Edge[] = sorted.filter((a) => !a.plain).flatMap((a) => (a.merge ? dissolve(stage, a.polygons) : a.polygons.flat().map((ring) => [...ring, ring[0]].map(([lon, lat]) => toBox(stage.box, lon, lat)))).map((line) => ({ line, color: vivid(a.color, 0.5), level: a.level, dashed: a.dashed })));
  return { frame, edges, heightCols: hc, heightRows: hr };
}

/** The highest level over each cell of the stage's grid, -1 where nothing is drawn. */
export function levelGrid(stage: Stage, areas: Area[]) {
  const { cols, rows } = stage, out = new Int8Array(cols * rows).fill(-1);
  for (const a of [...areas].sort((x, y) => x.level - y.level)) {
    const g = new OffscreenCanvas(cols, rows).getContext("2d", { willReadFrequently: true })!;
    g.fill(outline(stage, a, cols, rows), "evenodd");
    const px = g.getImageData(0, 0, cols, rows).data;
    for (let i = 0; i < out.length; i++) if (px[i * 4 + 3] > 127) out[i] = a.level;
  }
  return out;
}

const owners = new WeakMap<Stage, Uint8Array>();
/** Which state (index + 1) owns each cell of the stage's grid. */
function stateGrid(stage: Stage) {
  let out = owners.get(stage);
  if (!out) {
    const { cols, rows } = stage, g = new OffscreenCanvas(cols, rows).getContext("2d", { willReadFrequently: true })!;
    stage.states.forEach((s, i) => {
      g.fillStyle = `rgb(${(i + 1) * 4},0,0)`;
      g.beginPath();
      for (const ring of s.rings) tracePath(g, stage.box, ring, cols, rows);
      g.fill();
    });
    const px = g.getImageData(0, 0, cols, rows).data;
    out = Uint8Array.from({ length: cols * rows }, (_, i) => (px[i * 4 + 3] === 255 && px[i * 4] % 4 === 0 ? px[i * 4] / 4 : 0));
    owners.set(stage, out);
  }
  return out;
}

/** States inside a level or higher, the most covered first. */
export function statesIn(stage: Stage, grid: Int8Array, level: number) {
  const own = stateGrid(stage), hit = new Map<number, number>();
  for (let i = 0; i < grid.length; i++) if (own[i] && grid[i] >= level) hit.set(own[i], (hit.get(own[i]) ?? 0) + 1);
  const { selection } = stage;
  return [...hit].filter(([i, n]) => n >= 5 && (selection.kind !== "states" || selection.states.includes(stage.states[i - 1].id))).sort((a, b) => b[1] - a[1]).map(([i]) => stage.states[i - 1].name);
}
/** How much of the chosen area one layer covers, 0..1, counting partly covered cells and undoing the projection's stretch. */
export function shareOf(stage: Stage, area: Area) {
  const { cols, rows, box, mask } = stage, g = new OffscreenCanvas(cols, rows).getContext("2d", { willReadFrequently: true })!;
  g.fill(outline(stage, area, cols, rows), "evenodd");
  const px = g.getImageData(0, 0, cols, rows).data;
  let all = 0, hit = 0;
  for (let j = 0; j < rows; j++) {
    const w = Math.cos((latAt(box.y0 + ((j + 0.5) / rows) * (box.y1 - box.y0)) * Math.PI) / 180) ** 2;
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      all += w * mask[k];
      hit += w * Math.min(mask[k], px[k * 4 + 3]);
    }
  }
  return all ? hit / all : 0;
}
/** The middle of the biggest patch at one level inside the chosen area, for a flag. */
export function heartOf(stage: Stage, grid: Int8Array, level: number): [number, number] | null {
  const { cols, rows, mask } = stage, depth = new Uint16Array(cols * rows);
  let best = 0, at = -1;
  // Distance to the patch's edge, from two passes; the deepest cell is its heart.
  for (let k = 0; k < depth.length; k++) if (grid[k] === level && mask[k] > 127) depth[k] = 1 + Math.min(k >= cols ? depth[k - cols] : 0, k % cols ? depth[k - 1] : 0);
  for (let k = depth.length - 1; k >= 0; k--) {
    if (!depth[k]) continue;
    depth[k] = Math.min(depth[k], 1 + Math.min(k + cols < depth.length ? depth[k + cols] : 0, (k + 1) % cols ? depth[k + 1] : 0));
    if (depth[k] > best) { best = depth[k]; at = k; }
  }
  return at < 0 ? null : [((at % cols) + 0.5) / cols, (Math.floor(at / cols) + 0.5) / rows];
}
export const levelAt = (stage: Stage, grid: Int8Array, u: number, v: number) =>
  u < 0 || v < 0 || u >= 1 || v >= 1 ? -1 : grid[Math.floor(v * stage.rows) * stage.cols + Math.floor(u * stage.cols)];
