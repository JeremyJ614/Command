/** The shared stage under every map item: basemap, ground, borders, towns and the chosen area. */
import type { StyleId } from "@/map/styles/types";
import { loadLogo } from "./brand";
import { broadcastFonts, type Fonts } from "./broadcast";
import { elevationGrid } from "./elevation";
import { boxFor, toBox, type Bounds, type Box } from "./geo";
import { boundsOf, loadTowns, loadCities, loadOutlines, loadStates, type City, type Selection, type State } from "./places";
import { basemapPlate, type Plate } from "./plate";
import type { Line, Rect } from "./scene3d";

/** Where everything sits, in design units (1080 across). Data is framed in `stage`; words live outside it. */
export type Layout = { H: number; title: number; stage: { x: number; y: number; w: number; h: number }; panel: number; panelH: number };
/** The map gets all the room the title and a panel `panelH` tall leave; the logo strip stays clear. */
export function mapLayout(ratio: number, panelH: number): Layout {
  const tall = ratio > 1.5, H = 1080 * ratio, title = tall ? 170 : 40, floor = tall ? 1720 : H - 82;
  const top = title + 226, panel = floor - panelH;
  return { H, title, stage: { x: 40, y: top, w: 1000, h: panel - top - 18 }, panel, panelH };
}

export type Stage = {
  box: Box; depth: number; focus: Rect; layout: Layout; selection: Selection;
  plate: Plate; elevation: Float32Array; elevCols: number; elevRows: number; relief: number;
  /** The chosen area, one byte per cell (0..255). */
  mask: Uint8Array<ArrayBuffer>; cols: number; rows: number;
  lines: Line[]; outlines: Line[];
  states: State[]; cities: City[]; fonts: Fonts; logo: HTMLImageElement; credit: string;
};

/**
 * The camera frames the chosen area edge to edge inside the layout's stage (`focus`), so the map
 * around it has to be big enough to cover the whole picture, tilted, turned and seen in depth.
 */
function mapBox(bounds: Bounds, L: Layout) {
  const s = L.stage, area = boxFor(bounds, 0, 0.02), w = area.x1 - area.x0, h = area.y1 - area.y0;
  const across = Math.max(w, h * 0.8 * (s.w / s.h)), width = across * 1.8, height = across * (L.H / s.w) * 1.75;
  const cx = area.x0 + w / 2, cy = area.y0 + h / 2 + ((L.H / 2 - (s.y + s.h / 2)) / s.w) * (across / 0.78) - height * 0.05;
  const box: Box = { x0: cx - width / 2, y0: cy - height / 2, x1: cx + width / 2, y1: cy + height / 2 };
  return { box, focus: [(area.x0 - box.x0) / width, (area.y0 - box.y0) / height, (area.x1 - box.x0) / width, (area.y1 - box.y0) / height] as Rect };
}

/** Mountains at true shape for a few states; flattened as the view widens, or they turn to spikes. */
const relief = (box: Box) => Math.min(0.8, Math.max(0.28, 0.75 * (0.07 / (box.x1 - box.x0)) ** 0.8));

/** Draws rings given in degrees onto a canvas spanning the box. */
export function tracePath(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | Path2D, box: Box, ring: Line, w: number, h: number) {
  ring.forEach(([lon, lat], i) => {
    const [u, v] = toBox(box, lon, lat);
    if (i) g.lineTo(u * w, v * h);
    else g.moveTo(u * w, v * h);
  });
  g.closePath();
}

type Ask = { selection: Selection; /** An open stretch of map, such as an ocean, in place of the selection. */ bounds?: Bounds; style: StyleId; layout: Layout; detail: boolean };
const held = new Map<string, Promise<Stage>>();

/** Built once per area, map and shape; changing the data on top reuses it. */
export function loadStage(ask: Ask, progress: (label: string, p: number) => void): Promise<Stage> {
  const key = JSON.stringify(ask);
  let p = held.get(key);
  if (!p) {
    p = build(ask, progress);
    held.set(key, p);
    p.catch(() => held.delete(key));
    // Each stage holds a large map picture: keep the last few only.
    if (held.size > 3) held.delete(held.keys().next().value!);
  }
  return p;
}

async function build({ selection, bounds, style, layout, detail }: Ask, progress: (label: string, p: number) => void): Promise<Stage> {
  progress("Loading places", 0.04);
  const [states, cities, outlines, logo, fonts] = await Promise.all([loadStates(), selection.kind === "spot" && selection.miles <= 90 ? loadTowns() : loadCities(), loadOutlines(), loadLogo(), broadcastFonts()]);
  const { box, focus } = mapBox(bounds ?? boundsOf(selection, states), layout);
  const depth = (box.y1 - box.y0) / (box.x1 - box.x0);
  const cols = 480, rows = Math.round(cols * depth), elevCols = 768, elevRows = Math.round(elevCols * depth);
  // Long side capped at 4096, which every current phone can hold.
  const plateW = Math.min(detail ? 3200 : 2400, Math.floor((detail ? 4096 : 3072) / Math.max(1, depth)));
  progress("Drawing the map and ground", 0.1);
  const [plate, elevation] = await Promise.all([basemapPlate(style, box, plateW, Math.round(plateW * depth)), elevationGrid(box, elevCols, elevRows)]);

  const g = new OffscreenCanvas(cols, rows).getContext("2d", { willReadFrequently: true })!;
  const chosen = (s: State) => !bounds && selection.kind === "states" && selection.states.includes(s.id);
  g.beginPath();
  if (bounds) g.rect(0, 0, cols, rows);
  else if (selection.kind === "states") for (const st of states) if (chosen(st)) for (const ring of st.rings) tracePath(g, box, ring, cols, rows);
  if (!bounds && selection.kind === "spot") {
    const [u0, v0, u1, v1] = focus;
    g.ellipse(((u0 + u1) / 2) * cols, ((v0 + v1) / 2) * rows, ((u1 - u0) / 2) * cols, ((v1 - v0) / 2) * rows, 0, 0, Math.PI * 2);
  }
  g.fill();
  const px = g.getImageData(0, 0, cols, rows).data;
  const place = (ring: Line): Line => ring.map(([lon, lat]) => toBox(box, lon, lat));
  // Glowing gold suits a few states; on a big region it buries the data, so borders stay quiet there.
  const picked = states.filter(chosen), wide = !!bounds || picked.length > 8;
  return {
    box, depth, focus, layout, selection, plate, elevation, elevCols, elevRows, relief: relief(box), cols, rows, states, fonts, logo,
    mask: Uint8Array.from({ length: cols * rows }, (_, i) => px[i * 4 + 3]),
    lines: [...states.filter((s) => wide || !chosen(s)).flatMap((s) => s.rings), ...outlines].map(place),
    outlines: wide ? [] : picked.flatMap((s) => s.rings).map(place),
    cities: selection.kind === "states" ? cities.filter((c) => selection.states.includes(c[1])) : cities,
    credit: `Map data © OpenStreetMap contributors, NOAA, ${plate.provider === "mapbox" ? "Mapbox" : "OpenFreeMap, MapLibre"}`,
  };
}
