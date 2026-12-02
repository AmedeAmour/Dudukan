create table if not exists public.user_activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null default 'app_open',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists user_activity_events_user_time_idx
on public.user_activity_events (user_id, occurred_at desc);

alter table public.user_activity_events enable row level security;

drop policy if exists "user_activity_events_no_client_access" on public.user_activity_events;
create policy "user_activity_events_no_client_access"
on public.user_activity_events
for all
to authenticated
using (false)
with check (false);
