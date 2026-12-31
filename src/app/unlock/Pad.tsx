"use client";

import { useCallback, useEffect, useState } from "react";
import s from "./unlock.module.css";

export function Pad() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const send = useCallback(async (code: string) => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: code }) });
      if (r.ok) return location.replace("/");
      setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "That didn't go through.");
    } catch {
      setError("No connection. Try again.");
    }
    setPin("");
    setBusy(false);
  }, []);

  const press = useCallback((d: string) => {
    if (busy || pin.length >= 4) return;
    navigator.vibrate?.(5);
    const next = pin + d;
    setPin(next);
    if (next.length === 4) void send(next);
  }, [busy, pin, send]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [press]);

  return (
    <main className={s.gate}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo-288.webp" alt="StormSync Media" width={288} height={288} className={s.logo} />
      <h1>WX Command</h1>
      <div className={s.slots} data-bad={error ? "" : undefined} role="status" aria-label={`${pin.length} of 4 digits entered`}>
        {[0, 1, 2, 3].map((i) => <i key={i} data-on={i < pin.length || undefined} />)}
      </div>
      <p className={s.error} role="alert">{error}</p>
      <div className={s.keys}>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((d, i) =>
          d === "" ? <span key={i} /> : (
            <button key={i} type="button" disabled={busy} aria-label={d === "⌫" ? "Delete" : d}
              onClick={() => (d === "⌫" ? setPin((p) => p.slice(0, -1)) : press(d))}>
              <span>{d}</span>
            </button>
          ),
        )}
      </div>
    </main>
  );
}
