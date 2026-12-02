-- Durcissement securite non destructif.
-- Objectif: renforcer RLS et les fonctions SECURITY DEFINER sans modifier les flux applicatifs.

alter table if exists public.admin_users force row level security;
alter table if exists public.admin_audit_logs force row level security;
alter table if exists public.app_settings force row level security;
alter table if exists public.user_data force row level security;
alter table if exists public.transactions force row level security;
alter table if exists public.debts force row level security;
alter table if exists public.profiles force row level security;
alter table if exists public.projects force row level security;
alter table if exists public.milestones force row level security;
alter table if exists public.project_contributions force row level security;
alter table if exists public.premium_transactions force row level security;
alter table if exists public.premium_purchases force row level security;
alter table if exists public.user_activity_events force row level security;

alter function if exists public.update_updated_at() set search_path = public;
alter function if exists public.handle_new_user() set search_path = public, auth;
alter function if exists public.has_premium_access(uuid) set search_path = public;
alter function if exists public.admin_delete_user_cascade(uuid) set search_path = public, auth;

revoke all on function public.admin_delete_user_cascade(uuid) from public;
revoke all on function public.admin_delete_user_cascade(uuid) from anon;
revoke all on function public.admin_delete_user_cascade(uuid) from authenticated;
grant execute on function public.admin_delete_user_cascade(uuid) to service_role;
