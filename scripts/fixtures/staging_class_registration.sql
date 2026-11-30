begin;
create schema if not exists vertice_private;
revoke all on schema vertice_private from public, anon, authenticated;
create table vertice_private.class_registration_config (
  secret_hash bytea primary key
);
create table public.class_registrations (
  submitted_at timestamptz not null default now(),
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text primary key check (email = lower(email) and char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
);
alter table public.class_registrations enable row level security;
revoke all on public.class_registrations from public, anon, authenticated;
revoke all on vertice_private.class_registration_config from public, anon, authenticated;

create function public.register_vertice_class(registration_secret text, full_name text, email_address text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if registration_secret is null or char_length(registration_secret) <> 64
     or not exists (
      select 1 from vertice_private.class_registration_config
      where secret_hash = sha256(convert_to(registration_secret, 'UTF8'))
    ) then
    raise insufficient_privilege using message = 'Registration is unavailable';
  end if;
  insert into public.class_registrations (full_name, email)
  values (trim(full_name), lower(trim(email_address)))
  on conflict (email) do nothing;
end;
$$;
revoke all on function public.register_vertice_class(text, text, text) from public, anon, authenticated;
grant execute on function public.register_vertice_class(text, text, text) to anon;
commit;
