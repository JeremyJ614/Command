/** Gathers the map, ground and forecast for one area, then builds scenes and films from them. */
import type { StyleId } from "@/map/styles/types";
import { loadLogo } from "../brand";
import { broadcastFonts, type Fonts } from "../broadcast";
import { elevationGrid } from "../elevation";
import { boxFor, toBox, type Bounds, type Box } from "../geo";
import { boundsOf, loadCities, loadOutlines, loadStates, nameOf, type City, type Selection, type State } from "../places";
import { basemapPlate, type Plate } from "../plate";
import { loadField, type Field } from "./data";
import { createFilm } from "./film";
import { windPalette } from "./ramp";
import type { Colors } from "@/lib/colors/pick";
import { frameLayout } from "./layout";
import { WindScene } from "./scene";

export type Spec = { selection: Selection; style: StyleId; hours: number; ratio: number; detail: boolean; colors?: Colors };
export type Parts = { spec: Spec; box: Box; plate: Plate; elevation: Float32Array; elevCols: number; elevRows: number; field: Field; mask: Uint8Array; texMask: Uint8Array<ArrayBuffer>; lines: [number, number][][]; outlines: [number, number][][]; focus: [number, number, number, number]; fonts: Fonts; cities: City[]; logo: HTMLImageElement; states: State[]; loaded: number };

/**
 * The map covers the whole picture; the chosen area (`focus`) lands inside the layout's stage.
 * The tilted camera foreshortens depth, so the focus box is deeper than the stage looks.
 */
function mapBox(bounds: Bounds, ratio: number) {
  const L = frameLayout(ratio), s = L.stage;
  const focus = boxFor(bounds, (s.w / s.h) * 0.72, 0.02);
  const fw = focus.x1 - focus.x0, fh = focus.y1 - focus.y0;
  const width = fw * 1.9, height = fh * (L.H / s.h) * 1.5;
  const cx = focus.x0 + fw / 2;
  const cy = focus.y0 + fh / 2 + ((L.H / 2 - (s.y + s.h / 2)) / s.h) * fh - height * 0.07;
  const box: Box = { x0: cx - width / 2, y0: cy - height / 2, x1: cx + width / 2, y1: cy + height / 2 };
  return { box, focus: [(focus.x0 - box.x0) / width, (focus.y0 - box.y0) / height, (focus.x1 - box.x0) / width, (focus.y1 - box.y0) / height] as [number, number, number, number] };
}

/** Mountains at true shape for a few states; flattened as the view widens, or they turn to spikes. */
const relief = (box: Box) => Math.min(1, Math.max(0.28, (0.09 / (box.x1 - box.x0)) ** 0.9));

export async function gather(spec: Spec, progress: (label: string, p: number) => void): Promise<Parts> {
  progress("Loading places", 0.04);
  const [states, cities, outlines, logo, fonts] = await Promise.all([loadStates(), loadCities(), loadOutlines(), loadLogo(), broadcastFonts()]);
  const { box, focus } = mapBox(boundsOf(spec.selection, states), spec.ratio);
  const depth = (box.y1 - box.y0) / (box.x1 - box.x0);
  const cols = 480, rows = Math.round(cols * depth);
  // Long side capped at 4096, which every current phone can hold.
  const plateW = Math.min(spec.detail ? 3200 : 2400, Math.floor((spec.detail ? 4096 : 3072) / Math.max(1, depth))), plateH = Math.round(plateW * depth);
  const elevCols = 768, elevRows = Math.round(elevCols * depth);
  let data = 0;
  progress("Drawing the map and ground", 0.1);
  const [plate, elevation, field] = await Promise.all([
    basemapPlate(spec.style, box, plateW, plateH),
    elevationGrid(box, elevCols, elevRows),
    loadField(box, spec.hours, cols, rows, (p) => progress("Reading the forecast", 0.2 + (data = p) * 0.75)),
  ]);
  progress("Building the 3D scene", Math.max(0.97, data));

  // The chosen states, painted into the data grid.
  const g = new OffscreenCanvas(cols, rows).getContext("2d", { willReadFrequently: true })!;
  const sel = spec.selection;
  if (sel.kind === "states") {
    g.beginPath();
    for (const st of states) {
      if (!sel.states.includes(st.id)) continue;
      for (const ring of st.rings) {
        ring.forEach(([lon, lat], i) => {
          const [u, v] = toBox(box, lon, lat);
          g[i ? "lineTo" : "moveTo"](u * cols, v * rows);
        });
        g.closePath();
      }
    }
    g.fill();
  } else {
    const [u0, v0, u1, v1] = focus;
    g.beginPath();
    g.ellipse(((u0 + u1) / 2) * cols, ((v0 + v1) / 2) * rows, ((u1 - u0) / 2) * cols, ((v1 - v0) / 2) * rows, 0, 0, Math.PI * 2);
    g.fill();
  }
  const alpha = g.getImageData(0, 0, cols, rows).data;
  const mask = Uint8Array.from({ length: cols * rows }, (_, i) => (alpha[i * 4 + 3] > 127 ? 1 : 0));

  const texMask = Uint8Array.from({ length: cols * rows }, (_, i) => alpha[i * 4 + 3]);
  const place = (ring: [number, number][]) => ring.map(([lon, lat]) => toBox(box, lon, lat));
  const chosen = (s: State) => sel.kind === "states" && sel.states.includes(s.id);
  const lines = [...states.filter((s) => !chosen(s) || states.filter(chosen).length > 8).flatMap((s) => s.rings), ...outlines].map(place);
  // Glowing gold suits a few states; on a big region it buries the data, so borders stay quiet there.
  const picked = states.filter(chosen);
  const own = picked.length > 8 ? [] : picked.flatMap((s) => s.rings).map(place);
  return {
    loaded: Date.now(), spec, box, focus, plate, elevation, elevCols, elevRows, field, mask, texMask, lines, outlines: own, fonts, logo, states,
    cities: sel.kind === "states" ? cities.filter((c) => sel.states.includes(c[1])) : cities,
  };
}

export const defaultTitle = (p: Parts) => `${nameOf(p.spec.selection, p.states)} wind gusts`;

export function makeScene(p: Parts, terrain: number, lift: number) {
  const L = frameLayout(p.spec.ratio), s = L.stage;
  return new WindScene({ palette: windPalette(p.spec.colors), focus: p.focus, stage: [s.x / 1080, s.y / L.H, s.w / 1080, s.h / L.H], mask: p.texMask, outlines: p.outlines, plate: p.plate.canvas, elevation: p.elevation, elevCols: p.elevCols, elevRows: p.elevRows, field: p.field, depth: (p.box.y1 - p.box.y0) / (p.box.x1 - p.box.x0), lines: p.lines, terrain: terrain * relief(p.box), lift });
}

export function makeFilm(p: Parts, scene: WindScene, o: { width: number; height: number; seconds: number; title: string }) {
  return createFilm({
    palette: windPalette(p.spec.colors),
    ...o,
    title: o.title || defaultTitle(p),
    scene, field: p.field, box: p.box, mask: p.mask, cities: p.cities, logo: p.logo,
    fonts: p.fonts,
    mapCredit: `Map data © OpenStreetMap contributors, NOAA, ${p.plate.provider === "mapbox" ? "Mapbox" : "OpenFreeMap, MapLibre"}`,
  });
}
