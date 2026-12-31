// Runs on a render machine (GitHub Actions or Modal). It signs in with a one-render pass, or with
// the run's own identity token, so no secret is stored there.
// Public logs: print ids and states only, never a job's contents.
import { appendFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { cpus } from "node:os";

const APP = "https://jays-wx-command.vercel.app";
const temp = process.env.RUNNER_TEMP ?? ".";
const jobFile = `${temp}/job.json`;

async function signIn() {
  if (process.env.RENDER_TICKET) return `Ticket ${process.env.RENDER_TICKET}`;
  const t = await fetch(`${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=wx-command`, { headers: { Authorization: `bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
  return `Bearer ${(await t.json()).value}`;
}
async function call(body) {
  const r = await fetch(`${APP}/api/runner`, { method: "POST", headers: { Authorization: await signIn(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`app answered ${r.status}`);
  return r.json();
}
const list = (s) => (s ?? "").replace(/[[\]"\s]/g, "").split(",").filter(Boolean);
const output = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);

async function drawPiece(chromium, job) {
  // A browser each, so every piece gets its own processor cores.
  // Google Chrome can write H.264; the map draws on the CPU.
  const gpu = !!process.env.RENDER_GPU;
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-gl=angle", `--use-angle=${gpu ? "vulkan" : "swiftshader"}`, ...(gpu ? ["--enable-features=Vulkan", "--enable-gpu"] : []), "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: 412, height: 915 }, timezoneId: "America/New_York" });
    await page.addInitScript((j) => (window.__job = j), job);
    await page.goto("http://localhost:3000/render");
    const shown = setInterval(async () => console.log("piece", job.part, Math.round(100 * (await page.evaluate(() => window.__progress ?? 0).catch(() => 0))), "%"), 60_000);
    try {
      await page.waitForFunction(() => window.__done || window.__error, null, { timeout: 50 * 60_000, polling: 2000 });
    } finally {
      clearInterval(shown);
    }
    const out = await page.evaluate(() => ({ done: window.__done, error: window.__error }));
    if (out.error) throw new Error(out.error);
    if (gpu) out.done.note = await page.evaluate(() => {
      const g = document.createElement("canvas").getContext("webgl2");
      const info = g?.getExtension("WEBGL_debug_renderer_info");
      return info ? `gpu: ${g.getParameter(info.UNMASKED_RENDERER_WEBGL)}`.slice(0, 190) : "gpu: unknown";
    });
    return out.done;
  } finally {
    await browser.close();
  }
}

async function put(url, file, type) {
  const r = await fetch(url, { method: "PUT", headers: { "Content-Type": type }, body: readFileSync(file) });
  if (!r.ok) throw new Error(`upload refused (${r.status})`);
}

/** Joins the pieces end to end without re-encoding them. */
export async function join(buffers) {
  const { ALL_FORMATS, BufferSource, BufferTarget, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output } = await import("mediabunny");
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const source = new EncodedVideoPacketSource("avc");
  out.addVideoTrack(source, { frameRate: 30 });
  await out.start();
  let offset = 0;
  for (const buffer of buffers) {
    const track = await new Input({ formats: ALL_FORMATS, source: new BufferSource(buffer) }).getPrimaryVideoTrack();
    const decoderConfig = await track.getDecoderConfig();
    let end = 0;
    for await (const packet of new EncodedPacketSink(track).packets()) {
      await source.add(packet.clone({ timestamp: packet.timestamp + offset }), { decoderConfig });
      end = Math.max(end, packet.timestamp + packet.duration);
    }
    offset += end;
  }
  await out.finalize();
  return Buffer.from(out.target.buffer);
}

async function render(job) {
  const { chromium } = await import("playwright");
  const server = spawn("npx", ["next", "start", "-p", "3000"], { stdio: "ignore", detached: true });
  try {
    for (let i = 0; i < 60; i++) {
      if (await fetch("http://localhost:3000/render").then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    // One piece per four cores (RENDER_CORES is what the machine was promised).
    const count = Math.max(1, Math.min(8, Math.floor(Number(process.env.RENDER_CORES ?? cpus().length) / 4)));
    console.log("drawing in", count, "pieces");
    const done = await Promise.all(Array.from({ length: count }, (_, part) => drawPiece(chromium, { spec: job.spec, size: job.size, part, parts: count })));
    const pieces = done.map((d) => Buffer.from(d.video, "base64"));
    const video = `${temp}/film.mp4`;
    writeFileSync(video, count > 1 ? await join(pieces) : pieces[0]);
    const thumb = `${temp}/thumb.jpg`;
    writeFileSync(thumb, Buffer.from(done[count - 1].thumb, "base64"));
    await put(job.video, video, "video/mp4");
    await put(job.thumb, thumb, "image/jpeg");
    return { bytes: statSync(video).size, note: done[0].note };
  } finally {
    try { process.kill(-server.pid); } catch {}
  }
}

const [step, arg] = process.argv.slice(2);
if (step === "plan") {
  const { ids } = await call({ action: "plan", ids: list(process.env.IDS) });
  output("ids", JSON.stringify(ids));
  console.log(ids.length, "to render");
} else if (step === "claim") {
  const { job, mapbox } = await call({ action: "claim", id: arg });
  output("go", job ? "yes" : "no");
  if (job) {
    console.log(`::add-mask::${mapbox}`);
    writeFileSync(jobFile, JSON.stringify(job));
    writeFileSync(".env.local", `NEXT_PUBLIC_MAPBOX_TOKEN=${mapbox}\n`);
  }
} else if (step === "render") {
  try {
    const done = await render(JSON.parse(readFileSync(jobFile, "utf8")));
    await call({ action: "done", id: arg, ...done });
    console.log("done", done.bytes, "bytes");
  } catch (e) {
    await call({ action: "fail", id: arg, note: String(e.message).split("\n")[0] });
    throw e;
  }
} else if (step === "failed") {
  await call({ action: "fail", id: arg, note: "The render machine stopped early." });
} else if (step === "notify") {
  await call({ action: "notify", ids: list(process.env.IDS) });
}
