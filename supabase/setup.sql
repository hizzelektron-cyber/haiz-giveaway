-- Run only in the intended giveaway Supabase project.
begin;
create schema if not exists giveaway_private;
create table if not exists giveaway_private.admins (user_id uuid primary key references auth.users(id) on delete cascade);
revoke all on schema giveaway_private from public, anon, authenticated;
create or replace function giveaway_private.is_admin() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from giveaway_private.admins where user_id=(select auth.uid())) $$;
revoke all on function giveaway_private.is_admin() from public;
grant usage on schema giveaway_private to authenticated;
grant execute on function giveaway_private.is_admin() to authenticated;
create table if not exists public.giveaway_rounds (id uuid primary key default gen_random_uuid(), name text not null, prize integer not null check(prize>0), starts_at timestamptz not null, ends_at timestamptz not null, status text not null default 'draft' check(status in ('draft','active','closed')), check(ends_at>starts_at));
create table if not exists public.giveaway_missions (id uuid primary key default gen_random_uuid(), round_id uuid not null references public.giveaway_rounds(id) on delete cascade, kind text not null check(kind in ('tiktok','whatsapp_group','whatsapp_channel','share')), title text not null, url text not null check(url like 'https://%'), required boolean not null default true);
create table if not exists public.giveaway_entries (id uuid primary key default gen_random_uuid(), round_id uuid not null references public.giveaway_rounds(id) on delete cascade, roblox_id bigint not null, username text not null, baseline bigint, score bigint, disqualified boolean not null default false, unique(round_id,roblox_id));
alter table public.giveaway_rounds enable row level security;
alter table public.giveaway_missions enable row level security;
alter table public.giveaway_entries enable row level security;
grant select on public.giveaway_rounds, public.giveaway_missions to anon,authenticated;
grant select,insert,update,delete on public.giveaway_rounds,public.giveaway_missions,public.giveaway_entries to authenticated;
create policy rounds_public on public.giveaway_rounds for select to anon,authenticated using(status='active');
create policy missions_public on public.giveaway_missions for select to anon,authenticated using(exists(select 1 from public.giveaway_rounds r where r.id=round_id and r.status='active'));
create policy rounds_admin on public.giveaway_rounds for all to authenticated using(giveaway_private.is_admin()) with check(giveaway_private.is_admin());
create policy missions_admin on public.giveaway_missions for all to authenticated using(giveaway_private.is_admin()) with check(giveaway_private.is_admin());
create policy entries_admin on public.giveaway_entries for all to authenticated using(giveaway_private.is_admin()) with check(giveaway_private.is_admin());
commit;
-- Bootstrap the first admin through the trusted SQL editor only:
-- insert into giveaway_private.admins(user_id) values ('YOUR_AUTH_USER_UUID');
-- Do not expose raw participant records. Add a sanitized leaderboard RPC separately.
