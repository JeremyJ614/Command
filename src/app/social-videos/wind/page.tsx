import type { Metadata } from "next";
import { Studio } from "./Studio";

export const metadata: Metadata = { title: "3D Wind Gusts" };

export default function Page() {
  return <Studio />;
}
