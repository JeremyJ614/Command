/**
 * The render machine's side. No shared password is stored anywhere: GitHub runs (the Morning Pack)
 * show GitHub's own signed identity token; a Modal machine shows a one-hour pass for its one render.
 */
import { createPublicKey, verify, type JsonWebKeyInput } from "node:crypto";
import webpush from "web-push";
import { isId, type CloudSize, type CloudSpec, type Recipe } from "@/lib/cloud";
import { REPO, insert, remove, removeFiles, reply, select, thumbPath, update, uploadUrl, videoPath } from "@/lib/server/db";
import { ticketFits } from "@/lib/server/ticket";

const ISSUER = "https://token.actions.githubusercontent.com";
const BRANCHES = ["refs/heads/main", "refs/heads/claude/friendly-faraday-2x6lmh"];
const KEEP_DAYS = 14, KEEP_BYTES = 700_000_000;

const part = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString()) as Record<string, unknown>;

async function fromGitHub(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const [h, p, sig] = token.split(".");
  if (!sig) return false;
  try {
    const head = part(h), claim = part(p);
    const { keys } = (await (await fetch(`${ISSUER}/.well-known/jwks`, { cache: "no-store" })).json()) as { keys: { kid: string }[] };
    const jwk = keys.find((k) => k.kid === head.kid);
    if (head.alg !== "RS256" || !jwk) return false;
    if (!verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk as JsonWebKeyInput["key"], format: "jwk" }), Buffer.from(sig, "base64url"))) return false;
    const now = Date.now() / 1000;
    return claim.iss === ISSUER && claim.aud === "wx-command" && claim.repository === REPO && BRANCHES.includes(String(claim.ref)) && Number(claim.exp) > now && Number(claim.nbf ?? 0) < now + 60;
  } catch {
    return false;
  }
}

type Row = { id: string; name: string; spec: CloudSpec; size: CloudSize; status: string; bytes: number | null; created_at: string };

/** Storage stays small: two weeks or 700 MB, whichever comes first. */
async function cleanup() {
  const rows = await select<Row>("renders", "select=id,bytes,created_at,status&order=created_at.desc&limit=500");
  let total = 0;
  const old = rows.filter((r) => {
    total += r.bytes ?? 0;
    return total > KEEP_BYTES || Date.parse(r.created_at) < Date.now() - KEEP_DAYS * 86_400_000;
  }).map((r) => r.id);
  if (!old.length) return;
  await removeFiles(old);
  await remove("renders", `id=in.(${old.join(",")})`);
}

async function alertPhone(ids: string[]) {
  const pub = process.env.VAPID_PUBLIC, priv = process.env.VAPID_PRIVATE;
  if (!pub || !priv || !ids.length) return;
  const rows = await select<Row>("renders", `select=id,name,status&id=in.(${ids.join(",")})`);
  const done = rows.filter((r) => r.status === "done"), failed = rows.filter((r) => r.status === "failed");
  if (!done.length && !failed.length) return;
  const title = done.length ? (done.length === 1 ? "Your video is ready" : `${done.length} videos are ready`) : "A render didn't finish";
  const body = (done.length ? done : failed).map((r) => r.name).filter((n, i, a) => a.indexOf(n) === i).join(", ");
  webpush.setVapidDetails("https://jays-wx-command.vercel.app", pub, priv);
  const subs = await select<{ endpoint: string; sub: webpush.PushSubscription }>("push_subs", "select=endpoint,sub&limit=10");
  await Promise.all(subs.map((s) =>
    webpush.sendNotification(s.sub, JSON.stringify({ title, body, url: "/gallery" })).catch(async (e: { statusCode?: number }) => {
      if (e.statusCode === 404 || e.statusCode === 410) await remove("push_subs", `endpoint=eq.${encodeURIComponent(s.endpoint)}`);
    }),
  ));
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string; id?: unknown; ids?: unknown; bytes?: unknown; note?: unknown };
  const id = isId(b.id) ? b.id : null;
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter(isId);
  const note = typeof b.note === "string" ? b.note.slice(0, 200) : null;

  const ticket = /^Ticket (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  const only = id ?? (ids.length === 1 ? ids[0] : null);
  const allowed = ticket ? b.action !== "plan" && !!only && ticketFits(ticket, only) : await fromGitHub(req);
  if (!allowed) return reply({ error: "Refused." }, 401);

  if (b.action === "plan") {
    await cleanup();
    if (ids.length) return reply({ ids: (await select<Row>("renders", `select=id&status=eq.queued&id=in.(${ids.join(",")})`)).map((r) => r.id) });
    // The morning run: every template marked for the Morning Pack.
    const pack = await select<Recipe>("recipes", "morning=is.true&limit=12");
    const jobs = pack.flatMap((r) => r.sizes.map((size) => ({ name: r.name, spec: r.spec, size, recipe_id: r.id })));
    return reply({ ids: jobs.length ? (await insert<Row>("renders", jobs)).map((r) => r.id) : [] });
  }
  if (b.action === "claim" && id) {
    const [r] = await update<Row>("renders", `id=eq.${id}&status=eq.queued`, { status: "running" });
    if (!r) return reply({ job: null });
    return reply({ job: { spec: r.spec, size: r.size, video: await uploadUrl(videoPath(id)), thumb: await uploadUrl(thumbPath(id)) }, mapbox: process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "" });
  }
  // Only Modal machines cost credit (GitHub runs are free), so only they are counted.
  const count = async (rows: Row[]) => {
    if (ticket && rows[0]) await insert("render_log", { seconds: Math.round((Date.now() - Date.parse(rows[0].created_at)) / 1000) });
  };
  if (b.action === "done" && id) {
    await count(await update<Row>("renders", `id=eq.${id}&status=eq.running`, { status: "done", bytes: Number(b.bytes) || null, note, done_at: new Date().toISOString() }));
    return reply({ ok: true });
  }
  if (b.action === "fail" && id) {
    await count(await update<Row>("renders", `id=eq.${id}&status=in.(queued,running)`, { status: "failed", note }));
    return reply({ ok: true });
  }
  if (b.action === "notify") {
    await alertPhone(ids);
    return reply({ ok: true });
  }
  return reply({ error: "Unknown action." }, 400);
}
