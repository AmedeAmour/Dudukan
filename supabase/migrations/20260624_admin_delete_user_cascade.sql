create or replace function public.admin_delete_user_cascade(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if target_user_id is null then
    raise exception 'target_user_id is required';
  end if;

  if to_regclass('public.user_activity_events') is not null then
    execute 'delete from public.user_activity_events where user_id = $1' using target_user_id;
  end if;

  if to_regclass('public.project_contributions') is not null then
    delete from public.project_contributions where user_id = target_user_id;
  end if;

  if to_regclass('public.milestones') is not null then
    delete from public.milestones where user_id = target_user_id;
  end if;

  if to_regclass('public.projects') is not null then
    delete from public.projects where user_id = target_user_id;
  end if;

  if to_regclass('public.premium_transactions') is not null then
    delete from public.premium_transactions where user_id = target_user_id;
  end if;

  if to_regclass('public.premium_purchases') is not null then
    delete from public.premium_purchases where user_id = target_user_id;
  end if;

  if to_regclass('public.transactions') is not null then
    delete from public.transactions where user_id = target_user_id;
  end if;

  if to_regclass('public.debts') is not null then
    delete from public.debts where user_id = target_user_id;
  end if;

  if to_regclass('public.profiles') is not null then
    delete from public.profiles where id = target_user_id;
  end if;

  if to_regclass('public.user_data') is not null then
    delete from public.user_data where id = target_user_id;
  end if;

  if to_regclass('public.admin_users') is not null then
    delete from public.admin_users where id = target_user_id;
  end if;

  delete from auth.users where id = target_user_id;
end;
$$;

revoke all on function public.admin_delete_user_cascade(uuid) from public;
grant execute on function public.admin_delete_user_cascade(uuid) to service_role;
