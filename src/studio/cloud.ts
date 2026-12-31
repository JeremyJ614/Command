/** Calls to the background-render API, from the phone. */
import type { CloudSize, CloudState } from "@/lib/cloud";

export async function cloud<T = { ok: boolean }>(body?: object, query = ""): Promise<T> {
  const r = await fetch(`/api/cloud${query}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(r.status === 401 ? "Unlock the app again, then retry." : (data.error ?? "That didn't go through."));
  return data;
}
export const cloudState = () => cloud<CloudState>();

async function put(url: string, blob: Blob) {
  const r = await fetch(url, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob });
  if (!r.ok) throw new Error("The upload didn't finish.");
}

export async function keepInGallery(name: string, size: CloudSize, video: Blob, thumb: Blob) {
  const u = await cloud<{ id: string; video: string; thumb: string }>({ action: "upload", name, size });
  await put(u.video, video);
  await put(u.thumb, thumb);
  await cloud({ action: "uploaded", id: u.id, bytes: video.size });
}

/** Asks Android for a notification when a background video is ready. */
export async function turnOnAlerts(publicKey: string) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("This browser can't get alerts. Chrome on your phone can.");
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked for this app in your phone settings.");
  const reg = await navigator.serviceWorker.ready;
  const raw = atob(publicKey.replace(/-/g, "+").replace(/_/g, "/"));
  const key = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  await cloud({ action: "subscribe", sub: sub.toJSON() });
}
