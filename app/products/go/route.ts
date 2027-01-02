import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { canViewGo } from "../go-access";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!(canViewGo())) return new Response(null, { status: 404 });
  const part = new URL(request.url).searchParams.get("part");
  if (part !== null && !/^[0-5]$/.test(part)) return new Response(null, { status: 404 });
  const content = await readFile(join(process.cwd(), "go-assets", part === null ? "room.html" : `engine-${part}.dat`));
  return new Response(new Uint8Array(content), { headers: {
    "Content-Type": part === null ? "text/html; charset=utf-8" : "application/octet-stream",
    "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=0, must-revalidate",
    "Referrer-Policy": "no-referrer", "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy": "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; connect-src 'self' data:; media-src data:; img-src data:; worker-src blob:; frame-ancestors 'self'; base-uri 'none'"
  }});
}
