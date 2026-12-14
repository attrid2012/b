-- Run AFTER deploying the functions. Replace the two placeholders first.
-- In Supabase: Database > Extensions, turn ON "pg_cron" and "pg_net".

select cron.schedule(
  'automax-send-due',
  '*/5 * * * *',                               -- every 5 minutes
  $$
  select net.http_post(
    url     := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/send-due',
    headers := jsonb_build_object('Content-Type','application/json','x-api-key','YOUR-AUTOMAX-KEY'),
    body    := '{}'::jsonb
  );
  $$
);

-- To stop it later:  select cron.unschedule('automax-send-due');
