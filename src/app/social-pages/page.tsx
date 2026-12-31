import type { Metadata } from "next";
import { Hub } from "@/components/Hub";

export const metadata: Metadata = { title: "Social Pages" };

export default function Page() {
  return <Hub hub="pages" title="Social Pages" intro="Live outlooks, boards and posters, as a picture or in motion." soon="More pages arrive in the coming phases." />;
}
