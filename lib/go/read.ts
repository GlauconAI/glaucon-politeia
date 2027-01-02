import { getPublicEnv } from "@/lib/env";
import seed from "@/go-assets/catalog.json";
import { validate } from "./catalog";
export async function readPublicCatalog() {
  try {
    let row;
    if (
      !process.env.VERCEL &&
      process.env.GO_ROOM_LOCAL === "1" &&
      process.env.GO_TEST_PG_PORT &&
      /^\d{4,5}$/.test(process.env.GO_TEST_PG_PORT)
    ) {
      const postgres = (await import("postgres")).default;
      const db = postgres({
        host: "127.0.0.1",
        port: Number(process.env.GO_TEST_PG_PORT),
        username: "postgres",
        database: "postgres",
        password: "",
        max: 1,
        connect_timeout: 2,
        prepare: false,
      });
      try {
        await db`set role anon`;
        [row] =
          await db`select revision,catalog from public.go_catalog_versions where current_version`;
      } finally {
        await db.end();
      }
    } else {
      const env = getPublicEnv();
      if (env.configured) {
        const response = await fetch(
          new URL(
            "/rest/v1/go_catalog_versions?current_version=eq.true&select=revision,catalog&limit=1",
            env.supabaseUrl,
          ),
          {
            headers: { apikey: env.supabasePublishableKey },
            signal: AbortSignal.timeout(2500),
            redirect: "error",
            cache: "no-store",
          },
        );
        if (response.ok) [row] = await response.json();
      }
    }
    if (Number.isSafeInteger(row?.revision) && row.revision > 0)
      return { revision: row.revision, items: validate(row.catalog, seed) };
  } catch {
    console.warn("Go catalog unavailable: using packaged public edition");
  }
  return { revision: 0, items: seed };
}
