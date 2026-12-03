-- Budget familial: one shared budget per family, every member adds expenses.
-- New tables only: nothing existing is changed.

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  monthly_budget numeric not null default 0 check (monthly_budget >= 0),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
-- One family per account.
create unique index if not exists family_members_one_per_user on public.family_members(user_id);

create table if not exists public.family_invites (
  code text primary key,
  family_id uuid not null references public.families(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);

create table if not exists public.family_expenses (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount numeric not null check (amount > 0),
  category text not null default 'other',
  note text not null default '',
  spent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists family_expenses_family_date on public.family_expenses(family_id, spent_at desc);

-- Helper: is the current user a member of this family? (security definer avoids RLS recursion)
create or replace function public.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_members where family_id = fid and user_id = auth.uid());
$$;

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
alter table public.family_expenses enable row level security;

drop policy if exists families_read on public.families;
create policy families_read on public.families for select using (public.is_family_member(id));
drop policy if exists families_owner_update on public.families;
create policy families_owner_update on public.families for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists family_members_read on public.family_members;
create policy family_members_read on public.family_members for select using (public.is_family_member(family_id));

drop policy if exists family_invites_read on public.family_invites;
create policy family_invites_read on public.family_invites for select using (public.is_family_member(family_id));

drop policy if exists family_expenses_read on public.family_expenses;
create policy family_expenses_read on public.family_expenses for select using (public.is_family_member(family_id));
drop policy if exists family_expenses_insert on public.family_expenses;
create policy family_expenses_insert on public.family_expenses for insert
  with check (user_id = auth.uid() and public.is_family_member(family_id));
-- Each member removes their own lines; the owner can remove any line.
drop policy if exists family_expenses_delete on public.family_expenses;
create policy family_expenses_delete on public.family_expenses for delete using (
  user_id = auth.uid() or exists (select 1 from public.families f where f.id = family_id and f.owner_id = auth.uid())
);

-- Create a family (the creator becomes its owner).
create or replace function public.create_family(family_name text, budget numeric, member_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.family_members where user_id = auth.uid()) then raise exception 'already_in_family'; end if;
  insert into public.families(name, monthly_budget, owner_id) values (trim(family_name), greatest(0, coalesce(budget, 0)), auth.uid()) returning id into fid;
  insert into public.family_members(family_id, user_id, display_name, role) values (fid, auth.uid(), coalesce(nullif(trim(member_name), ''), 'Moi'), 'owner');
  return fid;
end $$;

-- New 6-character invite code, valid 7 days.
create or replace function public.create_family_invite()
returns text language plpgsql security definer set search_path = public as $$
declare fid uuid; c text;
begin
  select family_id into fid from public.family_members where user_id = auth.uid();
  if fid is null then raise exception 'no_family'; end if;
  loop
    -- No 0/O/1/I/L: easy to read out loud.
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') into c from generate_series(1, 6);
    exit when not exists (select 1 from public.family_invites where code = c);
  end loop;
  insert into public.family_invites(code, family_id, created_by) values (c, fid, auth.uid());
  return c;
end $$;

create or replace function public.join_family(invite_code text, member_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.family_members where user_id = auth.uid()) then raise exception 'already_in_family'; end if;
  select family_id into fid from public.family_invites where code = upper(trim(invite_code)) and expires_at > now();
  if fid is null then raise exception 'invalid_code'; end if;
  if (select count(*) from public.family_members where family_id = fid) >= 12 then raise exception 'family_full'; end if;
  insert into public.family_members(family_id, user_id, display_name) values (fid, auth.uid(), coalesce(nullif(trim(member_name), ''), 'Membre'));
  return fid;
end $$;

-- Leave the family. If the owner leaves, the oldest member becomes owner; the last one out deletes it.
create or replace function public.leave_family()
returns void language plpgsql security definer set search_path = public as $$
declare fid uuid; was_owner boolean; heir uuid;
begin
  select family_id, role = 'owner' into fid, was_owner from public.family_members where user_id = auth.uid();
  if fid is null then return; end if;
  delete from public.family_members where family_id = fid and user_id = auth.uid();
  select user_id into heir from public.family_members where family_id = fid order by joined_at limit 1;
  if heir is null then
    delete from public.families where id = fid;
  elsif was_owner then
    update public.family_members set role = 'owner' where family_id = fid and user_id = heir;
    update public.families set owner_id = heir where id = fid;
  end if;
end $$;

revoke all on function public.create_family(text, numeric, text) from public, anon;
revoke all on function public.create_family_invite() from public, anon;
revoke all on function public.join_family(text, text) from public, anon;
revoke all on function public.leave_family() from public, anon;
grant execute on function public.create_family(text, numeric, text) to authenticated;
grant execute on function public.create_family_invite() to authenticated;
grant execute on function public.join_family(text, text) to authenticated;
grant execute on function public.leave_family() to authenticated;
grant execute on function public.is_family_member(uuid) to authenticated;
grant select, update on public.families to authenticated;
grant select on public.family_members, public.family_invites to authenticated;
grant select, insert, delete on public.family_expenses to authenticated;
