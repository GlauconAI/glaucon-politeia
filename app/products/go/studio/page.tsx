import { notFound } from "next/navigation";
import { canViewGo } from "../../go-access";
import { readPublicCatalog } from "@/lib/go/read";
import Studio from "./Studio";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (!canViewGo()) notFound();
  const { items, revision } = await readPublicCatalog();
  return <Studio revision={revision} items={items} />;
}
