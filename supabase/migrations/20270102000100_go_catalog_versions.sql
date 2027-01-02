-- Only vetted public catalog snapshots belong here. Drafts never enter this table.
create table public.go_catalog_versions (
 revision integer primary key check (revision>0),
 catalog jsonb not null check(jsonb_typeof(catalog)='array' and jsonb_array_length(catalog) between 28 and 800 and octet_length(catalog::text)<=4000000),
 created_at timestamptz not null default now()
);
alter table public.go_catalog_versions enable row level security;
revoke all on table public.go_catalog_versions from public,anon,authenticated,service_role;
grant select on table public.go_catalog_versions to anon,authenticated;
alter table public.go_catalog_versions add column current_version boolean not null default true;
create unique index one_go_catalog on public.go_catalog_versions(current_version) where current_version;
create policy go_public_catalog on public.go_catalog_versions for select to anon, authenticated using(current_version);
