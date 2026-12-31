/** Public weather data, read straight from its source by this device and kept for a few minutes. */
const held = new Map<string, { at: number; data: Promise<unknown> }>();

export function getJson<T>(url: string, what: string, minutes = 5): Promise<T> {
  const old = held.get(url);
  if (old && Date.now() - old.at < minutes * 60_000) return old.data as Promise<T>;
  const data = (async () => {
    for (let tries = 0; ; tries++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(25_000) });
        if (r.ok) return (await r.json()) as T;
        if (r.status < 500 && r.status !== 429) throw new Error("stop");
      } catch (e) {
        if ((e as Error).message === "stop" || tries >= 2) throw new Error(`${what} isn't answering right now. Try again in a minute.`);
      }
      if (tries >= 2) throw new Error(`${what} isn't answering right now. Try again in a minute.`);
      await new Promise((ok) => setTimeout(ok, 700 * (tries + 1)));
    }
  })();
  held.set(url, { at: Date.now(), data });
  data.catch(() => held.delete(url));
  return data;
}
