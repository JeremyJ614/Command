/** Ground height in metres over the box, from the free AWS Terrarium tiles. */
import type { Box } from "./geo";

const TILE = 256;
const load = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error("tile");
  return createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
};

export async function elevationGrid(box: Box, cols: number, rows: number): Promise<Float32Array> {
  const z = Math.max(1, Math.min(10, Math.ceil(Math.log2(cols / (TILE * (box.x1 - box.x0))))));
  const n = 2 ** z, px0 = box.x0 * n * TILE, py0 = box.y0 * n * TILE;
  const w = (box.x1 - box.x0) * n * TILE, h = (box.y1 - box.y0) * n * TILE;
  const c = new OffscreenCanvas(cols, rows), g = c.getContext("2d", { willReadFrequently: true })!;
  const jobs: Promise<void>[] = [];
  for (let ty = Math.floor(py0 / TILE); ty <= Math.floor((py0 + h) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(px0 / TILE); tx <= Math.floor((px0 + w) / TILE); tx++) {
      jobs.push(load(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${((tx % n) + n) % n}/${ty}.png`).then((img) => {
        const dx = ((tx * TILE - px0) / w) * cols, dy = ((ty * TILE - py0) / h) * rows;
        g.imageSmoothingEnabled = false; // the three bytes encode one number: never blend them
        g.drawImage(img, dx, dy, (TILE / w) * cols + 0.5, (TILE / h) * rows + 0.5);
      }).catch(() => {}));
    }
  }
  await Promise.all(jobs);
  const data = g.getImageData(0, 0, cols, rows).data, out = new Float32Array(cols * rows);
  for (let i = 0; i < out.length; i++) {
    const a = data[i * 4 + 3];
    out[i] = a ? data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768 : 0;
  }
  // Two light passes: ridges stay, needle spikes go.
  for (let pass = 0; pass < 2; pass++) {
    const src = out.slice();
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const i = y * cols + x;
        out[i] = (src[i] * 4 + src[i - 1] + src[i + 1] + src[i - cols] + src[i + cols]) / 8;
      }
    }
  }
  return out;
}
