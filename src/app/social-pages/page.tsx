import type { Metadata } from "next";
import { Soon } from "@/components/Soon";

export const metadata: Metadata = { title: "Social Pages" };

export default function Page() {
  return <Soon title="Social Pages" text="Live boards, outlooks and posters." phase="The first pages arrive in Phase 6." />;
}
