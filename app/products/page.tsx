import { CollectionPage } from "@/app/collection-page";
import { ProductShowcase } from "@/components/products/ProductShowcase";
import { loadXiaoyuzhouPodcast } from "@/lib/podcast/xiaoyuzhou";

import { canViewCasting } from "./casting-access";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const podcast = await loadXiaoyuzhouPodcast();
  // A standalone document requires full navigation, not an RSC prefetch.
  const documentUrl = "/products/casting/index.html";

  return (
    <>
      <ProductShowcase podcast={podcast} />
      {await canViewCasting() && (
        <a className="my-6 block rounded-xl border p-6" href={documentUrl}>
          <small>PRIVATE</small>
          <h2 className="text-2xl font-semibold">私人项目手册 →</h2>
        </a>
      )}
      {await CollectionPage({ headingLabel: "Product Notes", slug: "products" })}
    </>
  );
}
