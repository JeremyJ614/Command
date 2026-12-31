"use client";

import { useSyncExternalStore } from "react";

const tick = (f: () => void) => {
  const t = setInterval(f, 15_000);
  return () => clearInterval(t);
};
const now = () => new Date().toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

export function Clock() {
  const text = useSyncExternalStore(tick, now, () => "");
  return <p className="hint" style={{ minHeight: 22 }}>{text}</p>;
}
