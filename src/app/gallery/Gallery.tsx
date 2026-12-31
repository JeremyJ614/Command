"use client";

/** Finished videos, what's still rendering, and the Morning Pack. Refreshes when opened, never on a timer. */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ui from "@/components/studio/ui.module.css";
import type { CloudState, Render } from "@/lib/cloud";
import { cloud, cloudState, turnOnAlerts } from "@/studio/cloud";
import g from "./gallery.module.css";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
const minutes = (iso: string) => Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
const fileName = (r: Render) => `${r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${r.size}-${r.created_at.slice(0, 10)}.mp4`;

export function Gallery() {
  const [data, setData] = useState<CloudState | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => cloudState().then((d) => { setData(d); setError(""); }, (e: Error) => setError(e.message)), []);
  useEffect(() => {
    void load();
    const back = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);

  const act = async (body: object, done = "") => {
    setNote("");
    try {
      await cloud(body);
      setNote(done);
    } catch (e) {
      setNote((e as Error).message);
    }
    await load();
  };

  const share = async (r: Render) => {
    setNote("Getting the file…");
    try {
      const blob = await (await fetch(r.video!)).blob();
      await navigator.share({ files: [new File([blob], fileName(r), { type: "video/mp4" })] });
      setNote("");
    } catch (e) {
      setNote((e as Error).name === "AbortError" ? "" : "Sharing didn't work here. Use Save instead.");
    }
  };

  const busy = data?.renders.filter((r) => r.status === "queued" || r.status === "running").length ?? 0;

  return (
    <main className="wrap">
      <header className="title">
        <h1>Gallery</h1>
        <p>{busy ? `${busy} rendering now. You can leave; an alert tells you when it's done.` : "Your finished videos, kept for two weeks."}</p>
      </header>

      <div className={ui.row}>
        <button type="button" className="btn" onClick={() => void load()}>Refresh</button>
        {data?.pushKey && (
          <button type="button" className="btn" onClick={() => turnOnAlerts(data.pushKey!).then(() => setNote("Ready alerts are on for this phone."), (e: Error) => setNote(e.message))}>Turn on ready alerts</button>
        )}
      </div>
      {(note || error) && <p className="hint" role="status">{error || note}</p>}

      {data && data.renders.length === 0 && (
        <section className="glow">
          <p>Nothing here yet.</p>
          <p className="hint" style={{ marginTop: 6 }}>Open <Link href="/social-videos/wind-3d">3D Wind Gusts</Link> and tap Render, or Keep in gallery.</p>
        </section>
      )}

      <div className={g.grid}>
        {data?.renders.map((r) => (
          <article key={r.id} className={g.item}>
            {r.status === "done" && r.video ? (
              open === r.id ? (
                <div className={g.pic}><video src={r.video} controls autoPlay playsInline loop /></div>
              ) : (
                <button type="button" className={g.pic} aria-label={`Play ${r.name}`} onClick={() => setOpen(r.id)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {r.thumb && <img src={r.thumb} alt="" loading="lazy" />}
                  <span className={g.play}>▶</span>
                </button>
              )
            ) : (
              <div className={g.pic}>
                <p className={g.wait}>
                  {r.status !== "failed" && <i aria-hidden />}
                  {r.status === "failed" ? (r.note ?? "It didn't finish.") : r.status === "queued" ? "Starting a machine" : `Rendering, ${minutes(r.created_at)} min so far. Usually 3 to 5.`}
                </p>
              </div>
            )}
            <b>{r.name}</b>
            <small>{r.size === "feed" ? "Feed" : "Stories"} · {when(r.created_at)}{r.bytes ? ` · ${(r.bytes / 1e6).toFixed(1)} MB` : ""}{r.status === "done" && r.note ? ` · ${r.note}` : ""}</small>
            <div className={g.acts}>
              {r.status === "done" && r.video && (
                <>
                  <button type="button" onClick={() => location.assign(`${r.video}&download=${fileName(r)}`)}>Save</button>
                  <button type="button" onClick={() => share(r)}>Share</button>
                </>
              )}
              {r.status === "failed" && <button type="button" onClick={() => act({ action: "retry", id: r.id }, "Trying again.")}>Retry</button>}
              {(r.status === "queued" || r.status === "running") && <button type="button" onClick={() => act({ action: "cancel", id: r.id })}>Cancel</button>}
              {r.status !== "queued" && r.status !== "running" && <button type="button" onClick={() => confirm(`Delete "${r.name}"?`) && act({ action: "delete-render", id: r.id })}>Delete</button>}
            </div>
          </article>
        ))}
      </div>

      {data && data.recipes.length > 0 && (
        <section className="glow" style={{ ["--g" as string]: "242, 199, 92" }}>
          <p className={ui.label}>Templates and Morning Pack</p>
          <p className="hint">Checked ones are made every morning around 5 AM Eastern, with that morning&apos;s forecast.</p>
          {data.recipes.map((r) => (
            <div key={r.id} className={g.recipe}>
              <label className={g.toggle}>
                <input type="checkbox" checked={r.morning} onChange={(e) => act({ action: "morning", id: r.id, morning: e.target.checked })} />
                <span>{r.name} <small className="hint">({r.sizes.map((x) => (x === "feed" ? "Feed" : "Stories")).join(" + ")})</small></span>
              </label>
              <div className={ui.row}>
                <button type="button" className="btn" onClick={() => act({ action: "run", id: r.id }, "Queued.")}>Make now</button>
                <button type="button" className="btn" onClick={() => confirm(`Remove the template "${r.name}"?`) && act({ action: "delete-recipe", id: r.id })}>Remove</button>
              </div>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
