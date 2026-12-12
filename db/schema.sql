-- AIMCOS AI Hub — Supabase schema (card scanner project)
-- All tables are locked (RLS on, no policies). The app reaches data only through
-- the SECURITY DEFINER functions below, which check a login session token.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.ah_admin (
  id int primary key default 1 check (id = 1),
  username text not null,
  pass_hash text not null,
  updated_at timestamptz default now()
);
create table if not exists public.ah_sessions (
  token text primary key,
  created_at timestamptz default now(),
  expires_at timestamptz not null
);
create table if not exists public.ah_settings (
  key text primary key,
  value text,
  updated_at timestamptz default now()
);
create table if not exists public.ah_records (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists ah_records_kind_idx on public.ah_records(kind, created_at desc);

alter table public.ah_admin enable row level security;
alter table public.ah_sessions enable row level security;
alter table public.ah_settings enable row level security;
alter table public.ah_records enable row level security;

insert into public.ah_admin(id, username, pass_hash)
values (1, 'admin', extensions.crypt('123456', extensions.gen_salt('bf')))
on conflict (id) do nothing;

create or replace function public.ah_valid(t text) returns boolean
language sql security definer set search_path = public as $$
  select exists(select 1 from ah_sessions where token = t and expires_at > now());
$$;

create or replace function public.ah_login(u text, p text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tok text;
begin
  if not exists (select 1 from ah_admin where username = u and pass_hash = extensions.crypt(p, pass_hash)) then
    perform pg_sleep(0.5);
    return null;
  end if;
  delete from ah_sessions where expires_at < now();
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into ah_sessions(token, expires_at) values (tok, now() + interval '30 days');
  return tok;
end $$;

create or replace function public.ah_logout(t text) returns void
language sql security definer set search_path = public as $$
  delete from ah_sessions where token = t;
$$;

create or replace function public.ah_me(t text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not ah_valid(t) then return null; end if;
  return (select username from ah_admin where id = 1);
end $$;

create or replace function public.ah_change_login(t text, old_p text, new_u text, new_p text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not ah_valid(t) then raise exception 'unauthorized'; end if;
  if not exists (select 1 from ah_admin where id = 1 and pass_hash = extensions.crypt(old_p, pass_hash)) then
    return false;
  end if;
  update ah_admin set username = coalesce(nullif(trim(new_u), ''), username),
    pass_hash = case when coalesce(new_p, '') = '' then pass_hash else extensions.crypt(new_p, extensions.gen_salt('bf')) end,
    updated_at = now() where id = 1;
  delete from ah_sessions where token <> t;
  return true;
end $$;

create or replace function public.ah_get_settings(t text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not ah_valid(t) then raise exception 'unauthorized'; end if;
  return coalesce((select jsonb_object_agg(key, value) from ah_settings), '{}'::jsonb);
end $$;

create or replace function public.ah_set_settings(t text, s jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text; v text;
begin
  if not ah_valid(t) then raise exception 'unauthorized'; end if;
  for k, v in select * from jsonb_each_text(s) loop
    insert into ah_settings(key, value, updated_at) values (k, v, now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end loop;
end $$;

create or replace function public.ah_rec_list(t text, k text, lim int default 200) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not ah_valid(t) then raise exception 'unauthorized'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'data', data, 'created_at', created_at, 'updated_at', updated_at) order by created_at desc)
    from (select * from ah_records where kind = k order by created_at desc limit lim) r), '[]'::jsonb);
end $$;

create or replace function public.ah_rec_save(t text, k text, rid uuid, d jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r ah_records;
begin
  if not ah_valid(t) then raise exception 'unauthorized'; end if;
  if rid is null then
    insert into ah_records(kind, data) values (k, d) returning * into r;
  else
    update ah_records set data = d, updated_at = now() where id = rid returning * into r;
    if r.id is null then insert into ah_records(id, kind, data) values (rid, k, d) returning * into r; end if;
  end if;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'data', r.data, 'created_at', r.created_at, 'updated_at', r.updated_at);
end $$;

create or replace function public.ah_rec_delete(t text, rid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not ah_valid(t) then raise exception 'unauthorized'; end if;
  delete from ah_records where id = rid;
end $$;

revoke all on function public.ah_valid(text) from public, anon, authenticated;
grant execute on function public.ah_login(text,text), public.ah_logout(text), public.ah_me(text),
  public.ah_change_login(text,text,text,text), public.ah_get_settings(text), public.ah_set_settings(text,jsonb),
  public.ah_rec_list(text,text,int), public.ah_rec_save(text,text,uuid,jsonb), public.ah_rec_delete(text,uuid) to anon, authenticated;
