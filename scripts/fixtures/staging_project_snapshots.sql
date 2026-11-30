-- Disposable Supabase only. Kept outside application migrations.
create table public.staging_project_snapshots (
  id uuid primary key,
  user_id uuid not null default auth.uid(),
  title text not null check (char_length(title) between 1 and 240),
  revision uuid not null,
  records jsonb not null check (jsonb_typeof(records) = 'object' and octet_length(records::text) <= 2097152),
  updated_at timestamptz not null default now()
);

alter table public.staging_project_snapshots enable row level security;
revoke all on public.staging_project_snapshots from public, anon, authenticated;
grant select, insert, update on public.staging_project_snapshots to authenticated;

create policy staging_snapshot_read on public.staging_project_snapshots
  for select to authenticated using ((select auth.uid()) = user_id);
create policy staging_snapshot_create on public.staging_project_snapshots
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy staging_snapshot_update on public.staging_project_snapshots
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create index staging_snapshot_owner on public.staging_project_snapshots(user_id, updated_at desc, id);
