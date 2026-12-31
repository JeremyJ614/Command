import { createHash, timingSafeEqual } from "node:crypto";

const hash = (s: string) => createHash("sha256").update(s).digest();
const no = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** A four-digit PIN is only safe with a tight limit: the database counts the tries. */
async function allowed(who: string) {
  const url = process.env.SUPABASE_URL, secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) return false;
  const r = await fetch(`${url}/rest/v1/rpc/unlock_attempt`, {
    method: "POST",
    headers: { apikey: secret, Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_who: who }),
    cache: "no-store",
  });
  return r.ok && (await r.json()) === true;
}

export async function POST(req: Request) {
  const pin = process.env.APP_PIN, key = process.env.DEVICE_KEY;
  if (!pin || !key) return no("The lock isn't set up yet.", 503);
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return no("Refused.", 403);
  const body = (await req.json().catch(() => null)) as { pin?: unknown } | null;
  const typed = typeof body?.pin === "string" ? body.pin.slice(0, 12) : "";
  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (!(await allowed(hash(ip).toString("hex").slice(0, 32)))) return no("Too many tries. Wait 15 minutes.", 429);
  if (!timingSafeEqual(hash(typed), hash(pin))) return no("That PIN isn't right.", 401);
  const secure = process.env.VERCEL ? "; Secure" : "";
  return Response.json({ ok: true }, {
    headers: { "Cache-Control": "no-store", "Set-Cookie": `wx_key=${key}; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax${secure}` },
  });
}
