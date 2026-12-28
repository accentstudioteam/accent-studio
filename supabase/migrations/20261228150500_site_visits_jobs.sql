-- Run after the visits-digest function is deployed. 07:00 UTC is 7am in London in winter and 8am in summer.
select cron.schedule('site-visits-purge', '30 3 * * *', $cmd$ select public.site_visits_purge(); $cmd$);
select cron.schedule('site-visits-digest', '0 7 * * *', $cmd$
  select net.http_post(
    url := 'https://uazcoxinsnkjjogfovlg.supabase.co/functions/v1/visits-digest',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_secret')),
    body := '{"source":"cron"}'::jsonb,
    timeout_milliseconds := 30000);
$cmd$);
