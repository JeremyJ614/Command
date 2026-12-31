/**
 * "Render" taps run on Modal: one large throwaway machine per video. The app is built into the
 * machine image once per version, the film is drawn in pieces side by side and joined, and the
 * machine shuts itself off. It gets no key, only a one-hour pass for that one render.
 */
import { ModalClient } from "modal";
import { REPO } from "./db";
import { ticketFor } from "./ticket";

const PW = "1.56.1";
const CORES = 32;
const SCRIPT = `set -e
cd /app
trap 'node scripts/runner.mjs failed "$RENDER_ID" || true' ERR
node scripts/runner.mjs claim "$RENDER_ID"
[ -f /tmp/job.json ] || exit 0
node scripts/runner.mjs render "$RENDER_ID" || true
IDS="$RENDER_ID" node scripts/runner.mjs notify`;

/** The commit this deployment was built from, so the machine runs the same app. */
async function version() {
  if (process.env.APP_SHA) return process.env.APP_SHA;
  const r = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, { headers: { Accept: "application/vnd.github.sha", "User-Agent": "wx-command" }, cache: "no-store" });
  if (!r.ok) throw new Error(`version lookup ${r.status}`);
  return (await r.text()).trim();
}

export async function startRenders(ids: string[]) {
  const tokenId = process.env.MODAL_TOKEN_ID, tokenSecret = process.env.MODAL_TOKEN_SECRET;
  if (!tokenId || !tokenSecret) throw new Error("Modal isn't set up");
  const sha = await version();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("bad version");
  const map = (process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "").replace(/[^\w.-]/g, "");
  const modal = new ModalClient({ tokenId, tokenSecret });
  const app = await modal.apps.fromName("wx-command", { createIfMissing: true });
  const image = modal.images
    .fromRegistry(`mcr.microsoft.com/playwright:v${PW}-noble`)
    .dockerfileCommands([
      `RUN npx -y playwright@${PW} install --with-deps chrome && apt-get update && apt-get install -y git libvulkan1 libegl1`,
      `RUN git clone -q https://github.com/${REPO} /app && cd /app && git checkout -q ${sha} && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --no-audit --no-fund && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i --no-save --no-audit --no-fund playwright@${PW} && NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_MAPBOX_TOKEN=${map} npm run build`,
    ]);
  await image.build(app);
  for (const id of ids) {
    const box = await modal.sandboxes.create(app, image, {
      command: ["bash", "-c", SCRIPT],
      env: { RENDER_ID: id, RENDER_TICKET: ticketFor(id), RUNNER_TEMP: "/tmp", RENDER_CORES: "8", RENDER_GPU: "1", NVIDIA_DRIVER_CAPABILITIES: "all", NEXT_TELEMETRY_DISABLED: "1" },
      gpu: "T4",
      cpu: 8,
      memoryMiB: 24576,
      timeoutMs: 30 * 60_000,
    });
    box.detach();
  }
}
