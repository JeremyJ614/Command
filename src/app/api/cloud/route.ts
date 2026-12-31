/** The phone's side of background renders. Called only on a tap or when the gallery opens: no polling. */
import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { cleanName, cleanSizes, cleanSpec, isId, type CloudSize, type CloudSpec, type Recipe, type Render } from "@/lib/cloud";
import { insert, remove, removeFiles, reply, select, thumbPath, update, uploadUrl, videoPath, viewUrls, rpc } from "@/lib/server/db";
import { MODAL_PER_SECOND, MODAL_STOP, type Usage } from "@/lib/limits";
import { startRenders } from "@/lib/server/modal";

function unlocked(req: Request) {
  const key = process.env.DEVICE_KEY;
  const got = /(?:^|;\s*)wx_key=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? "";
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return !!key && timingSafeEqual(hash(got), hash(key));
}

export async function GET(req: Request) {
  if (!unlocked(req)) return reply({ error: "Locked." }, 401);
  if (new URL(req.url).searchParams.has("usage")) return reply(await rpc<Usage>("usage"));
  // A run that never reported back is shown as failed, so it can be retried.
  const stale = new Date(Date.now() - 2 * 3600_000).toISOString();
  await update("renders", `status=in.(queued,running,uploading)&created_at=lt.${stale}`, { status: "failed", note: "It didn't finish." });
  const [recipes, renders] = await Promise.all([
    select<Recipe>("recipes", "select=id,name,spec,sizes,morning&order=created_at.desc"),
    select<Render>("renders", "select=id,name,size,status,bytes,note,created_at&status=neq.cancelled&order=created_at.desc&limit=60"),
  ]);
  const done = renders.filter((r) => r.status === "done");
  const urls = await viewUrls(done.flatMap((r) => [videoPath(r.id), thumbPath(r.id)]));
  for (const r of done) {
    r.video = urls.get(videoPath(r.id));
    r.thumb = urls.get(thumbPath(r.id));
  }
  return reply({ recipes, renders, pushKey: process.env.VAPID_PUBLIC ?? null });
}

/** The first start after an update builds the machine image, which takes a few minutes. */
export const maxDuration = 300;

/** Answers the phone at once; the machines start right after. */
const start = (ids: string[]) =>
  after(() =>
    startRenders(ids).catch(async (e: Error) => {
      console.error("render start", e.message.slice(0, 300));
      await update("renders", `id=in.(${ids.join(",")})&status=eq.queued`, { status: "failed", note: "The render machine didn't start." });
    }),
  );

const spent = async () => (await rpc<Usage>("usage")).seconds * MODAL_PER_SECOND >= MODAL_STOP;
const noCredit = () => reply({ error: "This month's free render credit is nearly used up. Use Make video on your phone until the 1st." }, 429);

async function queue(name: string, spec: CloudSpec, sizes: CloudSize[], recipe: string | null) {
  if (await spent()) return noCredit();
  const rows = await insert<{ id: string }>("renders", sizes.map((size) => ({ name, spec, size, recipe_id: recipe })));
  const ids = rows.map((r) => r.id);
  start(ids);
  return reply({ ok: true, ids });
}

export async function POST(req: Request) {
  if (!unlocked(req)) return reply({ error: "Locked." }, 401);
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return reply({ error: "Refused." }, 403);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = isId(b.id) ? b.id : null;
  const spec = cleanSpec(b.spec);

  switch (b.action) {
    case "render":
      return spec ? queue(cleanName(b.name), spec, cleanSizes(b.sizes), null) : reply({ error: "Pick an area first." }, 400);
    case "run": {
      const [r] = id ? await select<Recipe>("recipes", `id=eq.${id}`) : [];
      return r ? queue(r.name, r.spec, r.sizes, r.id) : reply({ error: "That template is gone." }, 404);
    }
    case "save":
      if (!spec) return reply({ error: "Pick an area first." }, 400);
      await insert("recipes", { name: cleanName(b.name), spec, sizes: cleanSizes(b.sizes), morning: b.morning === true });
      return reply({ ok: true });
    case "morning":
      if (id) await update("recipes", `id=eq.${id}`, { morning: b.morning === true });
      return reply({ ok: true });
    case "delete-recipe":
      if (id) await remove("recipes", `id=eq.${id}`);
      return reply({ ok: true });
    case "delete-render":
      if (id) {
        await removeFiles([id]);
        await remove("renders", `id=eq.${id}`);
      }
      return reply({ ok: true });
    case "cancel":
      if (id) await update("renders", `id=eq.${id}&status=in.(queued,running)`, { status: "cancelled" });
      return reply({ ok: true });
    case "retry": {
      if (await spent()) return noCredit();
      const [r] = id ? await update<{ id: string }>("renders", `id=eq.${id}&status=eq.failed&spec=not.is.null`, { status: "queued", note: null, created_at: new Date().toISOString() }) : [];
      if (!r) return reply({ error: "That one can't be retried." }, 404);
      start([r.id]);
      return reply({ ok: true });
    }
    case "upload": {
      // A video made on the phone, kept in the gallery.
      const [r] = await insert<{ id: string }>("renders", { name: cleanName(b.name), size: cleanSizes([b.size])[0], status: "uploading" });
      return reply({ id: r.id, video: await uploadUrl(videoPath(r.id)), thumb: await uploadUrl(thumbPath(r.id)) });
    }
    case "uploaded":
      if (id) await update("renders", `id=eq.${id}&status=eq.uploading`, { status: "done", bytes: Number(b.bytes) || null, done_at: new Date().toISOString() });
      return reply({ ok: true });
    case "subscribe": {
      const sub = b.sub as { endpoint?: unknown } | null;
      if (!sub || typeof sub.endpoint !== "string" || !sub.endpoint.startsWith("https://")) return reply({ error: "Bad subscription." }, 400);
      await insert("push_subs", { endpoint: sub.endpoint, sub }, true);
      return reply({ ok: true });
    }
    default:
      return reply({ error: "Unknown action." }, 400);
  }
}
