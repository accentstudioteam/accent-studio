-- The server's clock, for the app to time its sign-in renewals by instead of the device's clock.
create or replace function public.server_now() returns timestamptz language sql stable as $$ select now() $$;
grant execute on function public.server_now() to anon, authenticated;
