/**
 * "Render" taps run on Modal: one throwaway machine per video that builds the app, draws the film
 * and shuts itself off. It gets no key, only a one-hour pass for that one render.
 */
import { ModalClient } from "modal";
import { ticketFor } from "./ticket";

const PW = "1.56.1";
const SCRIPT = `set -e
git clone -q --depth 1 https://github.com/JeremyJ614/Command /app
cd /app
trap 'node scripts/runner.mjs failed "$RENDER_ID" || true' ERR
node scripts/runner.mjs claim "$RENDER_ID"
[ -f /tmp/job.json ] || exit 0
npm ci --no-audit --no-fund
npm i --no-save --no-audit --no-fund playwright@${PW}
npm run build
node scripts/runner.mjs render "$RENDER_ID" || true
IDS="$RENDER_ID" node scripts/runner.mjs notify`;

export async function startRenders(ids: string[]) {
  const tokenId = process.env.MODAL_TOKEN_ID, tokenSecret = process.env.MODAL_TOKEN_SECRET;
  if (!tokenId || !tokenSecret) throw new Error("Modal isn't set up");
  const modal = new ModalClient({ tokenId, tokenSecret });
  const app = await modal.apps.fromName("wx-command", { createIfMissing: true });
  const image = modal.images
    .fromRegistry(`mcr.microsoft.com/playwright:v${PW}-noble`)
    .dockerfileCommands([`RUN npx -y playwright@${PW} install --with-deps chrome && apt-get update && apt-get install -y git`]);
  await image.build(app);
  for (const id of ids) {
    const box = await modal.sandboxes.create(app, image, {
      command: ["bash", "-c", SCRIPT],
      env: { RENDER_ID: id, RENDER_TICKET: ticketFor(id), RUNNER_TEMP: "/tmp", PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1", NEXT_TELEMETRY_DISABLED: "1" },
      cpu: 8,
      memoryMiB: 16384,
      timeoutMs: 45 * 60_000,
    });
    box.detach();
  }
}
