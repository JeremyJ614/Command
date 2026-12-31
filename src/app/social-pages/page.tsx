import type { Metadata } from "next";
import { Hub } from "@/components/Hub";

export const metadata: Metadata = { title: "Social Pages" };

export default function Page() {
  return <Hub hub="pages" title="Social Pages" intro="Live outlooks and boards as finished pictures, ready to post." soon="More pages arrive in the coming phases." />;
}
