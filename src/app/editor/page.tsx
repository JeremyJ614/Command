import type { Metadata } from "next";
import { Soon } from "@/components/Soon";

export const metadata: Metadata = { title: "Editor" };

export default function Page() {
  return <Soon title="Editor" text="Fine-tune photos and videos from your phone." phase="The editor is built in Phases 25 and 26." />;
}
