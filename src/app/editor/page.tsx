import type { Metadata } from "next";
import { Editor } from "./Editor";

export const metadata: Metadata = { title: "Editor" };

export default function Page() {
  return <Editor />;
}
