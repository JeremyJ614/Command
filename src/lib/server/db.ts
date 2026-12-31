/** Supabase over plain HTTPS with the service key. Server only. */
const base = () => process.env.SUPABASE_URL!;
const headers = () => {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return { apikey: key, Authorization: `Bearer ${key}` };
};

async function call(path: string, method = "GET", body?: unknown, prefer?: string) {
  const r = await fetch(base() + path, {
    method,
    headers: { ...headers(), "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`database ${r.status}`);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

export const select = <T>(table: string, query: string) => call(`/rest/v1/${table}?${query}`) as Promise<T[]>;
export const insert = <T>(table: string, rows: object | object[], upsert = false) =>
  call(`/rest/v1/${table}`, "POST", rows, `return=representation${upsert ? ",resolution=merge-duplicates" : ""}`) as Promise<T[]>;
export const update = <T>(table: string, query: string, patch: object) => call(`/rest/v1/${table}?${query}`, "PATCH", patch, "return=representation") as Promise<T[]>;
export const remove = (table: string, query: string) => call(`/rest/v1/${table}?${query}`, "DELETE");

const STORE = "/storage/v1";
export const videoPath = (id: string) => `${id}.mp4`;
export const thumbPath = (id: string) => `${id}.jpg`;

/** A one-time link the phone or a runner can upload to. */
export async function uploadUrl(path: string) {
  const r = (await call(`${STORE}/object/upload/sign/renders/${path}`, "POST", {})) as { url: string };
  return base() + STORE + r.url;
}
export async function viewUrls(paths: string[]) {
  if (!paths.length) return new Map<string, string>();
  const r = (await call(`${STORE}/object/sign/renders`, "POST", { expiresIn: 6 * 3600, paths })) as { path: string; signedURL: string | null }[];
  return new Map(r.flatMap((x) => (x.signedURL ? [[x.path, base() + STORE + x.signedURL] as const] : [])));
}
export const removeFiles = (ids: string[]) => (ids.length ? call(`${STORE}/object/renders`, "DELETE", { prefixes: ids.flatMap((id) => [videoPath(id), thumbPath(id)]) }) : null);

export const REPO = "JeremyJ614/Command";
export async function dispatchRender(ids: string[]) {
  const token = process.env.GH_DISPATCH_TOKEN;
  if (!token) {
    console.error("render trigger: GH_DISPATCH_TOKEN is not set");
    return false;
  }
  const r = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "wx-command" },
    body: JSON.stringify({ event_type: "render", client_payload: { ids: ids.join(",") } }),
    cache: "no-store",
  });
  if (r.status !== 204) console.error("render trigger", r.status, (await r.text()).slice(0, 200));
  return r.status === 204;
}

export const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
