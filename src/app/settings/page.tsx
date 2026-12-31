import type { Metadata } from "next";
import { Soon } from "@/components/Soon";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return <Soon title="Settings" text="Locations, maps and defaults." phase="Saved locations and map choices arrive with the map engine in Phase 2." />;
}
