/**
 * On-phone AI: free, and pictures never leave the phone. Each model downloads from a public host the
 * first time it is used (not through Vercel, except the 5 MB upscaler) and is cached after that.
 */
import type { InteractiveSegmenter } from "@mediapipe/tasks-vision";

const MP_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";
const GRAB_MODEL = "https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/latest/magic_touch.tflite";
const ORT_WASM = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/";

export type Progress = (label: string, p?: number) => void;

export const canvasOf = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** A graphics chip the browser will really hand over (some list one and then refuse). */
const hasGpu = async () => {
  const gpu = (navigator as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
  return !!(await gpu?.requestAdapter().catch(() => null));
};
const paint = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;
const breathe = () => new Promise((r) => setTimeout(r));

/** The main subject's matte as one byte of opacity per pixel. */
export async function subjectMask(pic: HTMLCanvasElement, progress: Progress) {
  progress("Loading the cut-out model (first time only)");
  const { removeBackground } = await import("@imgly/background-removal");
  const png = await new Promise<Blob>((ok, no) => pic.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't read the picture"))), "image/png"));
  const out = await removeBackground(png, {
    model: "isnet_fp16",
    device: (await hasGpu()) ? "gpu" : "cpu",
    output: { format: "image/png" },
    progress: (key, now, total) => progress(key.startsWith("fetch") ? "Downloading the cut-out model" : "Finding the subject", total ? now / total : undefined),
  });
  const image = await createImageBitmap(out);
  const g = paint(canvasOf(pic.width, pic.height));
  g.drawImage(image, 0, 0, pic.width, pic.height);
  const rgba = g.getImageData(0, 0, pic.width, pic.height).data;
  const mask = new Uint8Array(pic.width * pic.height);
  for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4 + 3];
  return mask;
}

let grabber: Promise<InteractiveSegmenter> | undefined;

/** The matte of whatever was tapped at (x, y), 0..1 of the picture. */
export async function objectMask(pic: HTMLCanvasElement, x: number, y: number, progress: Progress) {
  progress("Loading Magic Grab (first time only)");
  const { FilesetResolver, InteractiveSegmenter } = await import("@mediapipe/tasks-vision");
  grabber ??= FilesetResolver.forVisionTasks(MP_WASM).then((files) =>
    InteractiveSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: GRAB_MODEL, delegate: "CPU" }, outputConfidenceMasks: true, outputCategoryMask: false }),
  );
  const segmenter = await grabber.catch((e) => {
    grabber = undefined;
    throw e;
  });
  progress("Grabbing");
  await breathe();
  const result = segmenter.segment(pic, { keypoint: { x, y } });
  const found = result.confidenceMasks![result.confidenceMasks!.length - 1];
  const values = found.getAsFloat32Array(), W = found.width, H = found.height;
  // The model may answer "object" with high or low numbers; the tapped spot is always the object.
  const at = values[Math.min(H - 1, Math.floor(y * H)) * W + Math.min(W - 1, Math.floor(x * W))];
  const small = canvasOf(W, H), sg = paint(small), data = sg.createImageData(W, H);
  for (let i = 0; i < values.length; i++) data.data[i * 4 + 3] = (at >= 0.5 ? values[i] : 1 - values[i]) > 0.5 ? 255 : 0;
  sg.putImageData(data, 0, 0);
  result.close();
  const g = paint(canvasOf(pic.width, pic.height));
  g.filter = `blur(${Math.max(1, pic.width / 900)}px)`;
  g.drawImage(small, 0, 0, pic.width, pic.height);
  const rgba = g.getImageData(0, 0, pic.width, pic.height).data;
  const mask = new Uint8Array(pic.width * pic.height);
  for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4 + 3];
  return mask;
}

/** The masked pixels on their own, trimmed, with where their centre sat (0..1). */
export function lift(pic: HTMLCanvasElement, mask: Uint8Array) {
  const { width: W, height: H } = pic;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x] > 24) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  if (x1 < 0 || (x1 - x0) * (y1 - y0) < 64) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const src = paint(pic).getImageData(x0, y0, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) src.data[(y * w + x) * 4 + 3] = mask[(y + y0) * W + x + x0];
  const c = canvasOf(w, h);
  c.getContext("2d")!.putImageData(src, 0, 0);
  return { canvas: c, x: (x0 + w / 2) / W, y: (y0 + h / 2) / H };
}

/** The picture with the lifted area filled from its surroundings (push-pull over a pyramid). */
export function fill(pic: HTMLCanvasElement, mask: Uint8Array) {
  const { width: W, height: H } = pic;
  const out = canvasOf(W, H), g = paint(out);
  g.drawImage(pic, 0, 0);
  const image = g.getImageData(0, 0, W, H);
  const grow = Math.max(3, Math.round(W / 250));
  const hole = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (mask[y * W + x] > 24) for (let j = Math.max(0, y - grow); j <= Math.min(H - 1, y + grow); j++) hole.fill(1, j * W + Math.max(0, x - grow), j * W + Math.min(W - 1, x + grow) + 1);
  type Level = { w: number; h: number; c: Float32Array };
  const first: Level = { w: W, h: H, c: new Float32Array(W * H * 4) };
  for (let i = 0; i < W * H; i++) if (!hole[i]) first.c.set([image.data[i * 4], image.data[i * 4 + 1], image.data[i * 4 + 2], 1], i * 4);
  const levels = [first];
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const a = levels[levels.length - 1], w = Math.max(1, a.w >> 1), h = Math.max(1, a.h >> 1), c = new Float32Array(w * h * 4);
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x < a.w; x++) {
        const from = (y * a.w + x) * 4, to = (Math.min(h - 1, y >> 1) * w + Math.min(w - 1, x >> 1)) * 4;
        if (a.c[from + 3]) for (let k = 0; k < 4; k++) c[to + k] += a.c[from + k];
      }
    for (let i = 0; i < w * h; i++) if (c[i * 4 + 3] > 0) {
      const n = c[i * 4 + 3];
      for (let k = 0; k < 4; k++) c[i * 4 + k] /= n;
    }
    levels.push({ w, h, c });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const a = levels[l], b = levels[l + 1];
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x < a.w; x++) {
        const i = (y * a.w + x) * 4;
        if (a.c[i + 3]) continue;
        const fx = Math.min(b.w - 1, Math.max(0, x / 2 - 0.25)), fy = Math.min(b.h - 1, Math.max(0, y / 2 - 0.25));
        const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(b.w - 1, x0 + 1), y1 = Math.min(b.h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
        for (let k = 0; k < 3; k++) a.c[i + k] = (b.c[(y0 * b.w + x0) * 4 + k] * (1 - tx) + b.c[(y0 * b.w + x1) * 4 + k] * tx) * (1 - ty) + (b.c[(y1 * b.w + x0) * 4 + k] * (1 - tx) + b.c[(y1 * b.w + x1) * 4 + k] * tx) * ty;
        a.c[i + 3] = 1;
      }
  }
  for (let i = 0; i < W * H; i++) if (hole[i]) for (let k = 0; k < 3; k++) image.data[i * 4 + k] = first.c[i * 4 + k] + (Math.random() - 0.5) * 3;
  g.putImageData(image, 0, 0);
  return out;
}

/** Zoom Enhance: rebuilds the picture at 4x with Real-ESRGAN, tile by tile. */
export async function enhance(src: HTMLCanvasElement, progress: Progress) {
  progress("Loading Zoom Enhance (first time only)");
  const ort = await import("onnxruntime-web/webgpu");
  ort.env.wasm.wasmPaths = ORT_WASM;
  const session = await ort.InferenceSession.create("/models/real_esrgan_general_x4v3.onnx", {
    externalData: [{ path: "real_esrgan_general_x4v3.data", data: "/models/real_esrgan_general_x4v3.data" }],
    executionProviders: (await hasGpu()) ? ["webgpu", "wasm"] : ["wasm"],
  });
  const k = Math.min(1, 768 / Math.max(src.width, src.height));
  const small = canvasOf(src.width * k, src.height * k);
  small.getContext("2d")!.drawImage(src, 0, 0, small.width, small.height);
  const TILE = 128, PAD = 12, STEP = TILE - PAD * 2, S = 4;
  const out = canvasOf(small.width * S, small.height * S), og = out.getContext("2d")!;
  const tile = canvasOf(TILE, TILE), tg = paint(tile);
  const cols = Math.ceil(small.width / STEP), rows = Math.ceil(small.height / STEP);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      progress("Enhancing", (r * cols + c) / (rows * cols));
      await breathe();
      const x = c * STEP, y = r * STEP;
      // Stretch the edge pixels outward first so tiles never see empty space.
      tg.drawImage(small, Math.max(0, x - PAD), Math.max(0, y - PAD), Math.min(TILE, small.width), Math.min(TILE, small.height), 0, 0, TILE, TILE);
      tg.drawImage(small, x - PAD, y - PAD, TILE, TILE, 0, 0, TILE, TILE);
      const px = tg.getImageData(0, 0, TILE, TILE).data;
      const input = new Float32Array(3 * TILE * TILE);
      for (let i = 0; i < TILE * TILE; i++) for (let ch = 0; ch < 3; ch++) input[ch * TILE * TILE + i] = px[i * 4 + ch] / 255;
      const result = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, TILE, TILE]) });
      const data = result[session.outputNames[0]].data as Float32Array;
      const side = TILE * S, piece = new ImageData(side, side);
      for (let i = 0; i < side * side; i++) {
        for (let ch = 0; ch < 3; ch++) piece.data[i * 4 + ch] = data[ch * side * side + i] * 255;
        piece.data[i * 4 + 3] = 255;
      }
      og.putImageData(piece, x * S - PAD * S, y * S - PAD * S, PAD * S, PAD * S, Math.min(STEP, small.width - x) * S, Math.min(STEP, small.height - y) * S);
    }
  await session.release();
  return out;
}
