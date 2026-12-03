-- Dudukan Plus: 7-day free trial + 500 XOF monthly subscription.
-- Existing lifetime purchases (plan_code 'lifetime_%') keep their access forever.

alter table public.premium_purchases add column if not exists access_until timestamptz;

-- A monthly payment adds 30 days, starting from the end of the current access if it is still running.
create or replace function public.premium_purchases_set_access_until()
returns trigger language plpgsql security definer set search_path = public as $$
declare current_end timestamptz;
begin
  if new.status = 'approved' and new.plan_code like 'monthly%' and new.access_until is null then
    select max(access_until) into current_end from public.premium_purchases
      where user_id = new.user_id and status = 'approved' and id <> new.id;
    new.access_until := greatest(now(), coalesce(current_end, now())) + interval '30 days';
  end if;
  return new;
end $$;

drop trigger if exists premium_purchases_access_until on public.premium_purchases;
create trigger premium_purchases_access_until before insert or update on public.premium_purchases
  for each row execute function public.premium_purchases_set_access_until();

create or replace function public.has_premium_access(target_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() = target_user_id and exists (
    select 1 from public.premium_purchases
    where user_id = target_user_id
      and provider in ('fedapay', 'admin', 'trial')
      and status = 'approved'
      and (plan_code like 'lifetime%' or access_until > now())
  );
$$;

-- What the app shows: lifetime, end of access, whether the trial was already used.
create or replace function public.plus_access_status()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'lifetime', exists (select 1 from public.premium_purchases where user_id = auth.uid() and status = 'approved' and plan_code like 'lifetime%'),
    'access_until', (select max(access_until) from public.premium_purchases where user_id = auth.uid() and status = 'approved'),
    'trial_used', exists (select 1 from public.premium_purchases where user_id = auth.uid() and provider = 'trial'),
    'on_trial', exists (select 1 from public.premium_purchases where user_id = auth.uid() and provider = 'trial' and status = 'approved' and access_until > now())
      and not exists (select 1 from public.premium_purchases where user_id = auth.uid() and provider <> 'trial' and status = 'approved')
  );
$$;

-- One free trial per account (the unique provider_transaction_id enforces it).
create or replace function public.start_plus_trial()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from public.premium_purchases where user_id = auth.uid() and (provider = 'trial' or status = 'approved')) then
    return false;
  end if;
  insert into public.premium_purchases (user_id, provider, provider_transaction_id, amount, currency, status, plan_code, approved_at, access_until, raw_event)
  values (auth.uid(), 'trial', 'trial-' || auth.uid(), 0, 'XOF', 'approved', 'trial_7d', now(), now() + interval '7 days', '{"source":"trial"}'::jsonb)
  on conflict (provider_transaction_id) do nothing;
  return found;
end $$;

revoke all on function public.start_plus_trial() from public, anon;
grant execute on function public.start_plus_trial() to authenticated;
grant execute on function public.plus_access_status() to authenticated;

