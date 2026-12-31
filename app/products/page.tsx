import { CollectionPage } from "@/app/collection-page";
import { ProductShowcase } from "@/components/products/ProductShowcase";
import { loadXiaoyuzhouPodcast } from "@/lib/podcast/xiaoyuzhou";

import { canViewCasting } from "./casting-access";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const podcast = await loadXiaoyuzhouPodcast();
  return (
    <>
      <ProductShowcase podcast={podcast} showCasting={await canViewCasting()} />
      {await CollectionPage({ headingLabel: "Product Notes", slug: "products" })}
    </>
  );
}
