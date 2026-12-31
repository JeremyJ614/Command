import type { Metadata } from "next";
import { Runner } from "./Runner";

export const metadata: Metadata = { title: "Render" };

export default function Page() {
  return <Runner />;
}
