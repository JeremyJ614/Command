import type { Metadata } from "next";
import { BigScreen } from "./BigScreen";

export const metadata: Metadata = { title: "Big screen" };

export default function Page() {
  return <BigScreen />;
}
