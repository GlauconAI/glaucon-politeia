import { createHash } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import Products from "@/app/products/page";
import { GET, HEAD } from "@/app/products/casting/[file]/route";

const admin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/observatory/admin-auth", () => ({ getCurrentObservatoryAdmin: admin }));
vi.mock("@/lib/podcast/xiaoyuzhou", () => ({ XIAOYUZHOU_PODCAST_URL: "https://example.org", loadXiaoyuzhouPodcast: async () => null }));
vi.mock("@/app/collection-page", () => ({ CollectionPage: async () => <div>notes</div> }));
const owner = "00000000-0000-4000-8000-000000000001";
const file = "a".repeat(64);
const manifest = JSON.stringify({ objects: { [file]: { size: 4, sha256: file, type: "video/mp4" } } });
function setup() {
  vi.stubEnv("CASTING_OWNER_ID", owner);
  const grants = JSON.stringify({ "manifest.json": "metadata", [file]: "object" });
  const key = createHash("sha256").update(grants).digest("hex");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("CASTING_READ_TOKEN", key + ":fixture");
  vi.stubEnv("CASTING_STORAGE_BASE", "https://example.invalid/storage/v1/object/sign/test");
  vi.stubEnv("CASTING_RELEASE", createHash("sha256").update(manifest).digest("hex"));
  vi.stubEnv("VERCEL_ENV", "production");
  admin.mockResolvedValue({ user_id: owner, is_admin: true });
  const source = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith(key + "?token=fixture")) return new Response(grants);
    if (url.endsWith("manifest.json?token=metadata")) return new Response(manifest);
    expect(new Headers(init.headers).get("range")).toBe("bytes=2-3");
    return new Response("cd", { status: 206, headers: { "Content-Range": "bytes 2-3/4" } });
  });
  vi.stubGlobal("fetch", source);
  return source;
}
function read(range: string, method = "GET", name = file) {
  return (method === "HEAD" ? HEAD : GET)(new Request("https://example.invalid/", {method, headers: { range }}), {params: Promise.resolve({file:name})});
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); });
it("keeps other products and denies unrelated sessions before storage", async () => {
  const source = setup();
  for (const user of [null, {user_id:owner,is_admin:false}, {user_id:"other",is_admin:true}]) {
    admin.mockResolvedValue(user);
    const markup = renderToStaticMarkup(await Products());
    expect(markup).toContain("问芽 AI");
    expect(markup).not.toContain("/products/casting/");
    expect(markup).not.toContain("互动影游选角");
    expect((await read("bytes=0-1")).status).toBe(404);
    expect((await read("bytes=-", "HEAD", "index.html")).status).toBe(404);
  }
  admin.mockRejectedValue(new Error("offline"));
  expect((await read("bytes=-2")).status).toBe(404);
  expect(source).not.toHaveBeenCalled();
});
it("isolates preview and unset owner", async () => {
  const source = setup();
  vi.stubEnv("VERCEL_ENV", "preview");
  expect((await read("bytes=-2")).status).toBe(404);
  vi.stubEnv("VERCEL_ENV", "production"); vi.stubEnv("CASTING_OWNER_ID", "");
  expect((await read("bytes=-2")).status).toBe(404);
  expect(source).not.toHaveBeenCalled();
});
it("validates range, private responses, manifest and logout", async () => {
  setup();
  const markup = renderToStaticMarkup(await Products());
  expect(markup).toContain("/products/casting/index.html");
  expect(markup).toContain("互动影游选角");
  expect(markup).toContain("问芽 AI");
  expect(markup).not.toContain("私人项目手册");
  for (const value of ["bytes=-", "bytes=4-", "bytes=2-1", "bytes=0-1,3-3", "bytes=-0"]) {
    expect((await read(value)).status).toBe(416);
  }
  const reply = await read("bytes=-2");
  expect(reply.status).toBe(206);
  expect(reply.headers.get("cache-control")).toContain("no-store");
  expect(await reply.text()).toBe("cd");
  expect((await read("bytes=2-", "HEAD")).body).toBeNull();
  expect((await read("bytes=2-", "GET", "../x")).status).toBe(404);
  admin.mockResolvedValue(null);
  expect((await read("bytes=2-")).status).toBe(404);
  admin.mockResolvedValue({ user_id: owner, is_admin: true });
  vi.stubEnv("CASTING_RELEASE", "0".repeat(64));
  expect((await read("bytes=2-")).status).toBe(404);
});

it("rejects cross-origin storage and tampered grants", async () => {
  const source = setup();
  vi.stubEnv("CASTING_STORAGE_BASE", "https://other.invalid/storage/v1/object/sign/test");
  expect((await read("bytes=2-3")).status).toBe(404);
  expect(source).not.toHaveBeenCalled();
  setup().mockImplementationOnce(async () => new Response("{}"));
  expect((await read("bytes=2-3")).status).toBe(404);
  const denied = setup();
  denied.mockImplementationOnce(async () => new Response(null,{status:403}));
  expect((await read("bytes=2-3")).status).toBe(404);
  setup();
  const reply = await read("bytes=2-3");
  expect(JSON.stringify([...reply.headers])).not.toContain("token=");
});
