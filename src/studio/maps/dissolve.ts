/** Joins neighboring counties into one clean outline: paints them together, then traces the edge. */
import type { Line } from "../scene3d";
import { tracePath, type Stage } from "../stage";

export function dissolve(stage: Stage, polygons: Line[][]): Line[] {
  const w = 1400, h = Math.round(w * stage.depth), g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
  g.lineJoin = "round";
  g.lineWidth = 2;
  for (const poly of polygons) {
    const p = new Path2D();
    for (const ring of poly) tracePath(p, stage.box, ring, w, h);
    g.fill(p, "evenodd");
    g.stroke(p); // closes the hairline gaps between neighbors
  }
  return contour(g.getImageData(0, 0, w, h).data, w, h, 4, 3, 128).map((line) => line.map(([x, y]) => [x / w, y / h]));
}

/** Marching squares over one channel; lines come back joined, in cell units, lightly smoothed. */
export function contour(data: ArrayLike<number>, w: number, h: number, stride: number, offset: number, level: number): Line[] {
  const at = (x: number, y: number) => data[(y * w + x) * stride + offset];
  const ends = new Map<number, number[]>(), points = new Map<number, [number, number]>();
  // An edge's key: twice the cell index, odd for the vertical edges.
  const horizontal = (x: number, y: number) => {
    const k = (y * w + x) * 2;
    if (!points.has(k)) points.set(k, [x + 0.5 + (level - at(x, y)) / (at(x + 1, y) - at(x, y)), y + 0.5]);
    return k;
  };
  const vertical = (x: number, y: number) => {
    const k = (y * w + x) * 2 + 1;
    if (!points.has(k)) points.set(k, [x + 0.5, y + 0.5 + (level - at(x, y)) / (at(x, y + 1) - at(x, y))]);
    return k;
  };
  const link = (a: number, b: number) => {
    for (const [p, q] of [[a, b], [b, a]]) {
      const list = ends.get(p);
      if (list) list.push(q);
      else ends.set(p, [q]);
    }
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const code = (at(x, y) >= level ? 8 : 0) | (at(x + 1, y) >= level ? 4 : 0) | (at(x + 1, y + 1) >= level ? 2 : 0) | (at(x, y + 1) >= level ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = () => horizontal(x, y), B = () => horizontal(x, y + 1), L = () => vertical(x, y), R = () => vertical(x + 1, y);
      switch (code) {
        case 1: case 14: link(L(), B()); break;
        case 2: case 13: link(B(), R()); break;
        case 3: case 12: link(L(), R()); break;
        case 4: case 11: link(T(), R()); break;
        case 6: case 9: link(T(), B()); break;
        case 7: case 8: link(L(), T()); break;
        case 5: link(L(), T()); link(B(), R()); break;
        case 10: link(L(), B()); link(T(), R()); break;
      }
    }
  }
  const out: Line[] = [], used = new Set<number>();
  const walk = (start: number) => {
    const line = [points.get(start)!];
    used.add(start);
    for (let at = start; ;) {
      const next = ends.get(at)!.find((k) => !used.has(k));
      if (next === undefined) {
        if (ends.get(at)!.includes(start) && line.length > 2) line.push(line[0]);
        return line;
      }
      used.add(next);
      line.push(points.get(next)!);
      at = next;
    }
  };
  // Open lines first (they start at the border), then the closed ones.
  for (const [k, l] of ends) if (l.length === 1 && !used.has(k)) out.push(walk(k));
  for (const k of ends.keys()) if (!used.has(k)) out.push(walk(k));
  return out.filter((l) => l.length > 8).map(calm);
}

/** Evens out the pixel steps and drops points the eye can't see. */
function calm(line: Line): Line {
  const closed = line[0] === line[line.length - 1], n = line.length;
  let p = line;
  for (let pass = 0; pass < 2; pass++) {
    p = p.map((q, i) => {
      const a = i ? p[i - 1] : closed ? p[n - 2] : q, b = i < n - 1 ? p[i + 1] : closed ? p[1] : q;
      return [(a[0] + q[0] * 2 + b[0]) / 4, (a[1] + q[1] * 2 + b[1]) / 4];
    });
  }
  return p.filter((_, i) => i % 3 === 0 || i === n - 1);
}
