import type { Metadata } from "next";
import { Meter } from "./Meter";

export const metadata: Metadata = { title: "Free limits" };

export default function Page() {
  return <Meter />;
}
