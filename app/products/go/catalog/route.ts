import { readPublicCatalog } from "@/lib/go/read";
import { canViewGo } from "../../go-access";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!canViewGo()) return new Response(null, { status: 404 });
  return Response.json(await readPublicCatalog(), {
    headers: { "Cache-Control": "no-store" },
  });
}
