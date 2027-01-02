import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readPublicCatalog } from "@/lib/go/read";
import { canViewGo } from "../go-access";
const hashes = [
  "1c7d92f8e0aae91f3aa5dfd6486642e04c44c7a57a8e23b8118faeb60dd667f8",
  "7fde54525fb39a3d2580bcfea80a54490d4e77369f93c103c86266f170445e02",
  "26a2d557e52066442ca16c95682af962b69547ce6ee044785787e909f5ca8569",
  "147a467b52164ae57c643247e15b0030ebeede8783fea8c9822a193826066817",
  "86d9ba0d29d1fb42397aea73734684d550bb39b1f229709164f0401dcf6c6d49",
  "2fa5f1828a8dce18e1363f6a37e37579f4af809d6cca2a99638b7d1147c8c470",
];
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!canViewGo()) return new Response(null, { status: 404 });
  const part = new URL(request.url).searchParams.get("part");
  if (part !== null && !/^[0-5]$/.test(part))
    return new Response(null, { status: 404 });
  const version = new URL(request.url).searchParams.get("v");
  if (version !== null && (part === null || version !== hashes[Number(part)]))
    return new Response(null, { status: 404 });
  const content = await readFile(
    join(
      process.cwd(),
      "go-assets",
      part === null ? "room.html" : `engine-${part}.dat`,
    ),
  );
  const edition = part === null ? await readPublicCatalog() : null;
  const body = edition
    ? content
        .toString("utf8")
        .replace("null; /*GO_CATALOG*/", () =>
          JSON.stringify(edition).replaceAll("<", "\\u003c"),
        )
    : new Uint8Array(content);
  return new Response(body, {
    headers: {
      "Content-Type":
        part === null ? "text/html; charset=utf-8" : "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      ...(edition ? { "X-Go-Catalog": String(edition.revision) } : {}),
      "Cache-Control":
        part === null
          ? "private, no-store"
          : version !== null
            ? "public, max-age=31536000, immutable"
            : "public, max-age=0, must-revalidate",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; connect-src 'self' data:; media-src data:; img-src data:; worker-src blob:; frame-ancestors 'self'; base-uri 'none'",
    },
  });
}
