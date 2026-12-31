"use client";

import { useEffect, useRef, useState } from "react";
import { cloudState } from "@/studio/cloud";
import s from "./big.module.css";

type Clip = { id: string; name: string; url: string };

/** Plays the gallery's videos (or files from the phone) full screen, one after another, forever. */
export function BigScreen() {
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [error, setError] = useState("");
  const [at, setAt] = useState(0);
  const [on, setOn] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cloudState()
      .then((c) => setClips(c.renders.filter((r) => r.video).map((r) => ({ id: r.id, name: r.name, url: r.video! }))))
      .catch((e: Error) => {
        setError(e.message);
        setClips([]);
      });
  }, []);

  // The screen stays awake while something is playing.
  useEffect(() => {
    if (!on) return;
    let lock: WakeLockSentinel | undefined;
    const hold = () => document.visibilityState === "visible" && navigator.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    hold();
    document.addEventListener("visibilitychange", hold);
    const left = () => !document.fullscreenElement && setOn(false);
    document.addEventListener("fullscreenchange", left);
    return () => {
      document.removeEventListener("visibilitychange", hold);
      document.removeEventListener("fullscreenchange", left);
      lock?.release().catch(() => {});
    };
  }, [on]);

  const play = (i: number) => {
    setAt(i);
    setOn(true);
    stage.current?.requestFullscreen?.().catch(() => {});
  };
  const stop = () => {
    setOn(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  const step = (by: number) => clips?.length && setAt((i) => (i + by + clips.length) % clips.length);
  const add = (files: FileList | null) => setClips((all) => [...(all ?? []), ...[...(files ?? [])].map((f) => ({ id: crypto.randomUUID(), name: f.name, url: URL.createObjectURL(f) }))]);
  const clip = clips?.[at];

  return (
    <main className="wrap">
      <header className="title">
        <h1>Big screen</h1>
        <p>Full screen and looping, for a TV or a presentation.</p>
      </header>
      {error && <p className="hint" role="alert">{error}</p>}
      {clips && clips.length > 0 && (
        <button className="btn btn-gold" onClick={() => play(0)}>
          Play all {clips.length}
        </button>
      )}
      <label className={`btn ${s.pick}`}>
        Add videos from this phone
        <input type="file" accept="video/*" multiple onChange={(e) => add(e.target.files)} />
      </label>
      {clips === null && <p className="hint">Opening your gallery…</p>}
      {clips?.length === 0 && <p className="hint">No videos yet. Make one, or add one from this phone.</p>}
      {clips?.map((c, i) => (
        <button key={c.id} className={`glow ${s.item}`} onClick={() => play(i)}>
          {c.name}
        </button>
      ))}
      <div ref={stage} className={s.stage} hidden={!on}>
        {on && clip && (
          <>
            <video key={clip.id} src={clip.url} autoPlay muted playsInline loop={clips!.length === 1} onEnded={() => step(1)} />
            <button className={s.left} aria-label="Previous video" onClick={() => step(-1)} />
            <button className={s.right} aria-label="Next video" onClick={() => step(1)} />
            <button className={s.close} onClick={stop}>
              Close
            </button>
          </>
        )}
      </div>
    </main>
  );
}
