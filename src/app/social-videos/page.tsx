import type { Metadata } from "next";
import { Soon } from "@/components/Soon";

export const metadata: Metadata = { title: "Social Videos" };

export default function Page() {
  return <Soon title="Social Videos" text="Animated weather films for your pages." phase="Your first screen, the 3D wind video, arrives in Phase 3." />;
}
