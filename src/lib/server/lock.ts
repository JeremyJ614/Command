import { createHash, timingSafeEqual } from "node:crypto";

/** Whether a request comes from the owner's unlocked phone. */
export function unlocked(req: Request) {
  const key = process.env.DEVICE_KEY;
  const got = /(?:^|;\s*)wx_key=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? "";
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return !!key && timingSafeEqual(hash(got), hash(key));
}
