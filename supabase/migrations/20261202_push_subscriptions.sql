-- Web Push subscriptions for the daily evening reminder.
-- Written only by the API (service role); users never read or write this table directly.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  timezone text,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;
-- No policy: only the service role (server) can access it.

-- If the table was already created without it.
alter table public.push_subscriptions add column if not exists timezone text;
