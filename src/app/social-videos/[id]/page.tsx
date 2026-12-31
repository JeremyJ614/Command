import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Studio } from "@/components/studio/Studio";
import { itemsIn } from "@/lib/catalog";

/** Every item is built ahead as a static page, so opening one costs no server time. */
export const dynamicParams = false;
export const generateStaticParams = () => itemsIn("videos").map(({ id }) => ({ id }));
type Props = { params: Promise<{ id: string }> };
const find = async ({ params }: Props) => {
  const { id } = await params;
  return itemsIn("videos").find((x) => x.id === id) ?? notFound();
};
export const generateMetadata = async (p: Props): Promise<Metadata> => ({ title: (await find(p)).title });

export default async function Page(props: Props) {
  const { id, hub, title, blurb } = await find(props);
  return <Studio key={id} id={id} hub={hub} title={title} blurb={blurb} />;
}
