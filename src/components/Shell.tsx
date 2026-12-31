"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Diamonds } from "@/menu/Diamonds";

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return (
    <>
      <div className="sky" aria-hidden><i /><i /><i /></div>
      {children}
      {path !== "/unlock" && <Diamonds />}
    </>
  );
}
