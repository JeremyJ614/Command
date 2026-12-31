/** Films are encoded on the phone itself (H.264 MP4): nothing is rendered on Vercel. */
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from "mediabunny";

export const SIZES = [
  { id: "feed", label: "Facebook feed", ratio: 1350 / 1080 },
  { id: "story", label: "Stories and Reels", ratio: 1920 / 1080 },
] as const;
export type SizeId = (typeof SIZES)[number]["id"];
export const QUALITIES = [
  { id: "hd", label: "HD 1080", width: 1080 },
  { id: "sharp", label: "Sharp 1440", width: 1440 },
  { id: "max", label: "Highest 4K", width: 2160 },
] as const;
export type QualityId = (typeof QUALITIES)[number]["id"];

const even = (n: number) => Math.round(n / 2) * 2;
const bitrate = (w: number, h: number) => Math.min(60_000_000, Math.round(w * h * 30 * 0.2));

/** The asked-for size, or the largest one this phone's encoder accepts. */
export async function bestSize(want: number, ratio: number) {
  for (const width of [want, 1440, 1080, 720]) {
    if (width > want) continue;
    const height = even(width * ratio);
    if (await canEncodeVideo("avc", { width, height, bitrate: bitrate(width, height) })) return { width, height };
  }
  throw new Error("This browser can't make video files. Chrome on your phone can.");
}

export async function encode(canvas: HTMLCanvasElement, seconds: number, draw: (t: number) => void, progress: (p: number) => void, signal: AbortSignal, maxBytes = Infinity, from = 0, to = Math.round(seconds * 30)) {
  const fps = 30, frames = to - from;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec: "avc", bitrate: Math.min(bitrate(canvas.width, canvas.height), Math.floor((maxBytes * 8) / seconds)), keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  for (let i = 0; i < frames; i++) {
    if (signal.aborted) {
      await output.cancel();
      throw new DOMException("Stopped", "AbortError");
    }
    draw((from + i) / fps);
    await source.add(i / fps, 1 / fps);
    if (i % 6 === 0) {
      progress(i / frames);
      await new Promise((r) => setTimeout(r)); // let the screen repaint
    }
  }
  await output.finalize();
  progress(1);
  return new Blob([output.target.buffer!], { type: "video/mp4" });
}
