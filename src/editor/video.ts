/** Join clips, ramp their speed and reframe them for Facebook, all on the phone. Output is silent. */
import { ALL_FORMATS, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output } from "mediabunny";

export type Clip = { id: string; file: File; duration: number; width: number; height: number; start: number; end: number; speedIn: number; speedOut: number };

const open = async (file: File) => {
  const track = await new Input({ formats: ALL_FORMATS, source: new BlobSource(file) }).getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error(`This phone can't read ${file.name}`);
  return track;
};

export async function probe(file: File): Promise<Clip> {
  const track = await open(file);
  const duration = await track.computeDuration();
  return { id: crypto.randomUUID(), file, duration, width: track.displayWidth, height: track.displayHeight, start: 0, end: duration, speedIn: 1, speedOut: 1 };
}

/** Speed changes evenly from `speedIn` to `speedOut` across the kept part. */
export function clipSeconds(c: Clip) {
  const len = c.end - c.start;
  return Math.abs(c.speedOut - c.speedIn) < 0.01 ? len / c.speedIn : (len * Math.log(c.speedOut / c.speedIn)) / (c.speedOut - c.speedIn);
}
function sourceTime(c: Clip, t: number) {
  const len = c.end - c.start, d = c.speedOut - c.speedIn;
  return c.start + (Math.abs(d) < 0.01 ? t * c.speedIn : len * (c.speedIn / d) * (Math.exp((t * d) / len) - 1));
}

/** Where the action is, left to right and top to bottom, every half second (movement first, detail second). */
async function track(video: Awaited<ReturnType<typeof open>>, c: Clip) {
  const W = 48, H = 48, sink = new CanvasSink(video, { width: W, height: H, fit: "fill", poolSize: 1 });
  const times: number[] = [];
  for (let t = c.start; t < c.end; t += 0.5) times.push(t);
  const points: [number, number, number][] = [];
  let last: Float32Array | null = null, i = 0;
  for await (const shot of sink.canvasesAtTimestamps(times)) {
    const at = times[i++];
    if (!shot) continue;
    const px = (shot.canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, W, H).data;
    const gray = new Float32Array(W * H);
    for (let p = 0; p < gray.length; p++) gray[p] = 0.3 * px[p * 4] + 0.59 * px[p * 4 + 1] + 0.11 * px[p * 4 + 2];
    let sx = 0, sy = 0, total = 0;
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        const moved = last ? Math.abs(gray[p] - last[p]) : 0;
        const edge = Math.abs(gray[p + 1] - gray[p - 1]) + Math.abs(gray[p + W] - gray[p - W]);
        const weight = Math.max(0, moved - 8) ** 2 + edge * 0.4;
        (sx += weight * x), (sy += weight * y), (total += weight);
      }
    points.push(total ? [at, sx / total / W, sy / total / H] : [at, 0.5, 0.5]);
    last = gray;
  }
  // Neighbour averaging keeps the virtual camera calm.
  const smooth = points.map((_, k) => {
    const near = points.slice(Math.max(0, k - 3), k + 4);
    return [points[k][0], near.reduce((a, p) => a + p[1], 0) / near.length, near.reduce((a, p) => a + p[2], 0) / near.length] as const;
  });
  return (t: number) => {
    const k = smooth.findIndex((p) => p[0] >= t);
    if (k <= 0) return smooth[k === 0 ? 0 : smooth.length - 1] ?? [t, 0.5, 0.5];
    const a = smooth[k - 1], b = smooth[k], f = (t - a[0]) / (b[0] - a[0]);
    return [t, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f] as const;
  };
}

export type RenderOptions = {
  width: number;
  height: number;
  fit: "smart" | "center" | "whole";
  look?: (frame: HTMLCanvasElement) => HTMLCanvasElement;
};

export async function renderVideo(clips: Clip[], o: RenderOptions, progress: (p: number) => void, signal: AbortSignal) {
  const canvas = document.createElement("canvas");
  canvas.width = o.width;
  canvas.height = o.height;
  const g = canvas.getContext("2d")!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  // Facebook-tuned: H.264, 30 fps, about 12 Mbps at 1080p, a key frame every two seconds.
  const source = new CanvasSource(canvas, { codec: "avc", bitrate: Math.round(o.width * o.height * 8.5), keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: 30 });
  await output.start();
  const total = clips.reduce((n, c) => n + Math.round(clipSeconds(c) * 30), 0);
  let written = 0;
  for (const c of clips) {
    const video = await open(c.file);
    const where = o.fit === "smart" ? await track(video, c) : null;
    const frames = Math.round(clipSeconds(c) * 30);
    const times = Array.from({ length: frames }, (_, i) => Math.min(c.end - 0.001, sourceTime(c, i / 30)));
    const sink = new CanvasSink(video, { poolSize: 2 });
    const hold = document.createElement("canvas");
    hold.width = c.width;
    hold.height = c.height;
    let i = 0;
    for await (const shot of sink.canvasesAtTimestamps(times)) {
      if (signal.aborted) {
        await output.cancel();
        throw new DOMException("Stopped", "AbortError");
      }
      if (shot) hold.getContext("2d")!.drawImage(shot.canvas, 0, 0, hold.width, hold.height);
      const frame = o.look ? o.look(hold) : hold;
      g.fillStyle = "#000";
      g.fillRect(0, 0, o.width, o.height);
      const cover = Math.max(o.width / c.width, o.height / c.height), contain = Math.min(o.width / c.width, o.height / c.height);
      if (o.fit === "whole") {
        // The whole shot, over a soft zoomed copy of itself instead of black bars.
        g.filter = `blur(${Math.round(o.width / 30)}px) brightness(0.55)`;
        g.drawImage(frame, (o.width - c.width * cover) / 2, (o.height - c.height * cover) / 2, c.width * cover, c.height * cover);
        g.filter = "none";
        g.drawImage(frame, (o.width - c.width * contain) / 2, (o.height - c.height * contain) / 2, c.width * contain, c.height * contain);
      } else {
        const w = c.width * cover, h = c.height * cover;
        const [, px, py] = where ? where(times[i]) : [0, 0.5, 0.5];
        g.drawImage(frame, Math.min(0, Math.max(o.width - w, o.width / 2 - px * w)), Math.min(0, Math.max(o.height - h, o.height / 2 - py * h)), w, h);
      }
      await source.add(written / 30, 1 / 30);
      written++;
      i++;
      if (written % 6 === 0) {
        progress(written / total);
        await new Promise((r) => setTimeout(r));
      }
    }
  }
  await output.finalize();
  progress(1);
  return new Blob([output.target.buffer!], { type: "video/mp4" });
}
