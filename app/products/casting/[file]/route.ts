import { createHash } from "node:crypto";
import { canViewCasting } from "../../casting-access";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const hash = /^[0-9a-f]{64}$/;
const html = "text/html; charset=utf-8";
const privacy = {
  "Cache-Control": "private, no-store, max-age=0",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  Vary: "Cookie",
};
const missing = () => new Response(null, { status: 404, headers: privacy });
function parseRange(value: string, size: number) {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

// Immutable release: a reviewed manifest digest, never a client-supplied pointer.
async function serve(request: Request, context: { params: Promise<{ file: string }> }) {
  try {
    if (!(await canViewCasting())) return missing();
    const { file } = await context.params;
    const document = file === "index.html";
    if (!document && !hash.test(file)) return missing();
    const version = process.env.CASTING_RELEASE!;
    const base = new URL(process.env.CASTING_STORAGE_BASE!);
    // A server-only index pins short authority to this one immutable release.
    // Neither the client nor the site receives storage write or listing access.
    const origin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    if (base.protocol !== "https:" || base.origin !== origin.origin ||
        !/^[/]storage[/]v1[/]object[/]sign[/][a-z0-9_-]+$/.test(base.pathname) ||
        base.username || base.password || base.search || base.hash) return missing();
    const [indexKey, ticket, extra] = process.env.CASTING_READ_TOKEN!.split(":");
    if (extra !== undefined || !hash.test(indexKey)) return missing();
    const load = (key: string, token: string, range?: string) => {
      if (typeof token !== "string" || !/^[a-zA-Z0-9_.-]+$/.test(token)) throw Error("invalid grant");
      return fetch(base.href + "/" + version + "/" + key + "?token=" + encodeURIComponent(token), {
        cache: "no-store", redirect: "error", signal: request.signal,
        headers: { "Accept-Encoding": "identity", ...(range ? { Range: range } : {}) },
      });
    };
    const index = await load(indexKey, ticket);
    if (index.status !== 200) return missing();
    const bytes = Buffer.from(await index.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== indexKey) return missing();
    const grants = JSON.parse(bytes.toString("utf8"));
    const read = (key: string, range?: string) => load(key, grants[key], range);
    const source = await read("manifest.json");
    if (source.status !== 200) return missing();
    const raw = Buffer.from(await source.arrayBuffer());
    if (createHash("sha256").update(raw).digest("hex") !== version) return missing();
    const manifest = JSON.parse(raw.toString("utf8"));
    const entry = manifest.objects[file];
    if (!entry || !hash.test(entry.sha256) || !Number.isSafeInteger(entry.size) || entry.size < 1
      || (document ? entry.type !== html : entry.sha256 !== file || !["image/jpeg", "video/mp4"].includes(entry.type))) return missing();
    const size = entry.size;
    const headers = new Headers({ ...privacy, "Content-Type": entry.type, "Accept-Ranges": "bytes" });
    if (document) {
      if (![manifest.script, manifest.style].every(x => /^[a-zA-Z0-9+/]{43}=$/.test(x))) return missing();
      headers.set("Content-Security-Policy", `${privacy["Content-Security-Policy"]}; img-src 'self'; media-src 'self'; script-src 'sha256-${manifest.script}'; style-src 'sha256-${manifest.style}'`);
    }
    const spec = request.headers.get("range");
    const part = spec === null ? null : parseRange(spec, size);
    if (spec !== null && !part) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    const length = part ? part.end - part.start + 1 : size;
    const status = part ? 206 : 200;
    headers.set("Content-Length", String(length));
    if (part) headers.set("Content-Range", `bytes ${part.start}-${part.end}/${size}`);
    if (request.method === "HEAD") return new Response(null, { status, headers });
    const asset = await read(entry.sha256, part ? `bytes=${part.start}-${part.end}` : undefined);
    if (asset.status !== status || !asset.body || (asset.headers.has("content-length") && asset.headers.get("content-length") !== String(length))
      || (part && asset.headers.get("content-range") !== headers.get("content-range"))) {
      await asset.body?.cancel();
      return missing();
    }
    return new Response(asset.body, { status, headers });
  } catch { return missing(); }
}
export { serve as GET, serve as HEAD };
