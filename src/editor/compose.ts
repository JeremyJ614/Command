/** Picture + layers -> crop and straighten -> sliders. Marks and the logo are drawn on top of that. */
import type { Fonts } from "@/studio/broadcast";
import { drawBrand } from "@/studio/brand";
import type { Pipeline } from "./gl";
import { drawMarks } from "./marks";
import { ASPECTS, type Edit, type Frame, type Layer } from "./types";

export type Picture = { image: CanvasImageSource; width: number; height: number };

/** The base picture with its lifted layers put back where they are now. */
export function flatten(base: Picture, layers: Layer[]): Picture {
  if (!layers.length) return base;
  const c = document.createElement("canvas");
  c.width = base.width;
  c.height = base.height;
  const g = c.getContext("2d")!;
  g.drawImage(base.image, 0, 0, c.width, c.height);
  for (const l of layers) if (l.visible) g.drawImage(l.image, l.x * c.width - (l.image.width * l.scale) / 2, l.y * c.height - (l.image.height * l.scale) / 2, l.image.width * l.scale, l.image.height * l.scale);
  return { image: c, width: c.width, height: c.height };
}

/** The crop's size in source pixels, after quarter turns. */
export function cropSize(width: number, height: number, frame: Frame) {
  const [W, H] = frame.turns % 2 ? [height, width] : [width, height];
  const ratio = ASPECTS.find((a) => a.id === frame.aspect)!.ratio || H / W;
  // Straightening needs a slightly smaller window so no empty corners show.
  const t = Math.abs((frame.angle * Math.PI) / 180), cos = Math.cos(t), sin = Math.sin(t);
  const w = Math.min(W / (cos + ratio * sin), H / (sin + ratio * cos)) / frame.zoom;
  return { W, H, w, h: w * ratio };
}

export function framed(pic: Picture, frame: Frame, maxSide: number) {
  const { W, H, w, h } = cropSize(pic.width, pic.height, frame);
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  const x = Math.min(W - w / 2, Math.max(w / 2, frame.cx * W)), y = Math.min(H - h / 2, Math.max(h / 2, frame.cy * H));
  g.scale(k, k);
  g.translate(w / 2, h / 2);
  g.rotate((frame.angle * Math.PI) / 180);
  g.translate(W / 2 - x, H / 2 - y);
  if (frame.flip) g.scale(-1, 1);
  g.rotate((frame.turns * Math.PI) / 2);
  g.drawImage(pic.image, -pic.width / 2, -pic.height / 2, pic.width, pic.height);
  return c;
}

export type Scene = { pic: Picture; edit: Edit; pipeline: Pipeline; fonts: Fonts; logo: HTMLImageElement };

/** The finished picture into `out`. Returns where each mark landed. */
export function compose(out: HTMLCanvasElement, { pic, edit, pipeline, fonts, logo }: Scene, maxSide: number, opts: { marks?: boolean; selected?: string; original?: boolean } = {}) {
  const input = framed(pic, edit.frame, Math.min(maxSide, pipeline.maxSide));
  out.width = input.width;
  out.height = input.height;
  const g = out.getContext("2d")!;
  if (opts.original) {
    g.drawImage(input, 0, 0);
    return new Map();
  }
  g.drawImage(pipeline.render(input, input.width, input.height, edit.params, edit.tone, edit.hdr), 0, 0);
  const boxes = opts.marks === false ? new Map() : drawMarks(g, edit.marks, fonts, opts.selected);
  if (edit.logo) drawBrand(g, out.width, out.height, logo, fonts.body);
  return boxes;
}
