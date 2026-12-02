-- The client no longer trusts user_metadata.is_premium (editable by the user).
-- One-time copy of the existing flag into app_metadata (server-only) so that legacy
-- Plus users without a premium_purchases row keep their access.
-- Review the list first with:
--   select id, email from auth.users
--   where raw_user_meta_data ->> 'is_premium' = 'true'
--     and not exists (select 1 from public.premium_purchases p where p.user_id = auth.users.id and p.status = 'approved');
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('is_premium', true)
where raw_user_meta_data ->> 'is_premium' = 'true'
  and coalesce(raw_app_meta_data ->> 'is_premium', 'false') <> 'true';
