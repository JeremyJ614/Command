/** A short-lived pass for one render, handed to the machine that makes it. */
import { createHmac, timingSafeEqual } from "node:crypto";

const sign = (id: string, exp: number) => createHmac("sha256", process.env.DEVICE_KEY!).update(`runner:${id}:${exp}`).digest("base64url");

export function ticketFor(id: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${exp}.${sign(id, exp)}`;
}
export function ticketFits(ticket: string, id: string) {
  const [exp, sig] = ticket.split(".");
  if (!process.env.DEVICE_KEY || !sig || !(Number(exp) > Date.now() / 1000)) return false;
  const want = Buffer.from(sign(id, Number(exp))), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
