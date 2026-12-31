/** The owner's own storm chases, from the Weather Center's public chase list (its answers are cached there, home already cut off). Asked only when a chase video opens. */
import { reply } from "@/lib/server/db";
import { unlocked } from "@/lib/server/lock";

export async function GET(req: Request) {
  if (!unlocked(req)) return reply({ error: "Locked." }, 401);
  const day = new URL(req.url).searchParams.get("day") ?? "";
  const r = await fetch(`https://weather.sswx.space/api/tv/chase-replay?${/^\d{4}-\d\d-\d\d$/.test(day) ? `day=${day}` : day === "list" ? "days=1" : ""}`, { signal: AbortSignal.timeout(20_000), cache: "no-store" }).catch(() => null);
  return r?.ok ? new Response(r.body, { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=600" } }) : reply({ error: "The chase log isn't answering." }, 502);
}
