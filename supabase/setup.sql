-- MCT Setup Assistant: Supabase team collaboration schema
-- Supabase Dashboard > SQL Editor에서 전체 실행하세요.
create extension if not exists pgcrypto;

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  join_code text not null unique default upper(encode(gen_random_bytes(5), 'hex')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key(team_id,user_id)
);
create table if not exists public.mct_setups (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mct_setups_team_updated_idx on public.mct_setups(team_id,updated_at desc);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.mct_setups enable row level security;

drop policy if exists "team members can read their teams" on public.teams;
create policy "team members can read their teams" on public.teams for select to authenticated
using(exists(select 1 from public.team_members tm where tm.team_id=teams.id and tm.user_id=auth.uid()));

drop policy if exists "members can read their memberships" on public.team_members;
create policy "members can read their memberships" on public.team_members for select to authenticated using(user_id=auth.uid());

drop policy if exists "members can read team setups" on public.mct_setups;
create policy "members can read team setups" on public.mct_setups for select to authenticated
using(exists(select 1 from public.team_members tm where tm.team_id=mct_setups.team_id and tm.user_id=auth.uid()));

drop policy if exists "members can add team setups" on public.mct_setups;
create policy "members can add team setups" on public.mct_setups for insert to authenticated
with check(created_by=auth.uid() and exists(select 1 from public.team_members tm where tm.team_id=mct_setups.team_id and tm.user_id=auth.uid()));

drop policy if exists "members can update team setups" on public.mct_setups;
create policy "members can update team setups" on public.mct_setups for update to authenticated
using(exists(select 1 from public.team_members tm where tm.team_id=mct_setups.team_id and tm.user_id=auth.uid()))
with check(exists(select 1 from public.team_members tm where tm.team_id=mct_setups.team_id and tm.user_id=auth.uid()));

drop policy if exists "members can delete team setups" on public.mct_setups;
create policy "members can delete team setups" on public.mct_setups for delete to authenticated
using(exists(select 1 from public.team_members tm where tm.team_id=mct_setups.team_id and tm.user_id=auth.uid()));

create or replace function public.create_team(team_name text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_team_id uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다'; end if;
  insert into public.teams(name,created_by) values(trim(team_name),auth.uid()) returning id into new_team_id;
  insert into public.team_members(team_id,user_id,role) values(new_team_id,auth.uid(),'owner');
  return new_team_id;
end; $$;

create or replace function public.join_team(invite_code text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare target_team_id uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다'; end if;
  select id into target_team_id from public.teams where join_code=upper(trim(invite_code));
  if target_team_id is null then raise exception '초대 코드가 올바르지 않습니다'; end if;
  insert into public.team_members(team_id,user_id,role) values(target_team_id,auth.uid(),'member')
  on conflict(team_id,user_id) do nothing;
  return target_team_id;
end; $$;

revoke all on function public.create_team(text) from public;
revoke all on function public.join_team(text) from public;
grant execute on function public.create_team(text) to authenticated;
grant execute on function public.join_team(text) to authenticated;
grant select on public.teams,public.team_members to authenticated;
grant select,insert,update,delete on public.mct_setups to authenticated;
