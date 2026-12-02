-- Reminder dispatch every 5 minutes, so each user gets their reminder at the time they chose
-- (Vercel's free plan only allows one cron per day).
-- BEFORE RUNNING: replace the two placeholders below.
--   VOTRE-DOMAINE  -> the production domain (e.g. dudukan.vercel.app)
--   VOTRE_CRON_SECRET -> the same value as CRON_SECRET in Vercel
-- Requires the pg_cron and pg_net extensions (Database -> Extensions in Supabase).
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('dudukan-reminder')
where exists (select 1 from cron.job where jobname = 'dudukan-reminder');

select cron.schedule(
  'dudukan-reminder',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := 'https://VOTRE-DOMAINE/api/cron/daily-reminder',
    headers := jsonb_build_object('Authorization', 'Bearer VOTRE_CRON_SECRET'),
    timeout_milliseconds := 55000
  );
  $$
);
