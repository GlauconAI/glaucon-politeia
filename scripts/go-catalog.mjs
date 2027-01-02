import { readFileSync } from "node:fs";
import { validate } from "../lib/go/catalog.ts";
import seed from "../go-assets/catalog.json" with { type: "json" };
// No database credential needed. Send reviewed SQL to the authorized operator only.
const [op, file, base] = process.argv.slice(2);
if (!["check", "publish", "rollback"].includes(op) || !file)
  throw Error(
    "check FILE | publish FILE EXPECTED_REVISION | rollback TARGET EXPECTED_REVISION",
  );
function revision(x) {
  if (!/^(0|[1-9][0-9]{0,8})$/.test(x) || !x) throw Error("invalid revision");
  return Number(x);
}
const rollback = op === "rollback";
const items = rollback
  ? null
  : validate(JSON.parse(readFileSync(file, "utf8")), seed);
if (op === "check") {
  console.log("Validated lessons:", items.length);
} else {
  const current = revision(base);
  if (rollback && (!revision(file) || revision(file) >= current))
    throw Error("choose an earlier published revision");
  const value = rollback
    ? `(select catalog from public.go_catalog_versions where revision=${revision(file)})`
    : `convert_from(decode('${Buffer.from(JSON.stringify(items)).toString("base64")}','base64'),'UTF8')::jsonb`;
  console.log(`begin;
set local lock_timeout='5s';
lock table public.go_catalog_versions in exclusive mode;
do $$ begin
 if coalesce((select revision from public.go_catalog_versions where current_version),0) <> ${current} then raise exception 'stale go catalog'; end if;
end $$;
update public.go_catalog_versions set current_version=false where current_version;
insert into public.go_catalog_versions(revision,catalog,current_version) values (${current + 1},${value},true);
select revision,jsonb_array_length(catalog) as lessons from public.go_catalog_versions where current_version;
commit;`);
}
