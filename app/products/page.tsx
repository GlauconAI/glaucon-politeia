import { CollectionPage } from "@/app/collection-page";
import { ProductShowcase } from "@/components/products/ProductShowcase";
import { loadXiaoyuzhouPodcast } from "@/lib/podcast/xiaoyuzhou";

import { canViewGo, localGoPreview } from "./go-access";
import { canViewCasting } from "./casting-access";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const podcast = localGoPreview() ? null : await loadXiaoyuzhouPodcast();
  return (
    <>
      <ProductShowcase podcast={podcast} showGo={canViewGo()} showCasting={await canViewCasting()} />
      {!localGoPreview() && await CollectionPage({ headingLabel: "Product Notes", slug: "products" })}
    </>
  );
}
