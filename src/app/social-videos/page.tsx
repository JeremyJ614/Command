import type { Metadata } from "next";
import { Hub } from "@/components/Hub";

export const metadata: Metadata = { title: "Social Videos" };

export default function Page() {
  return <Hub hub="videos" title="Social Videos" intro="Animated weather films and moving posters." soon="More videos arrive in the coming phases." />;
}
