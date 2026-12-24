-- Rally turns: accept a take that ran to the cap, and show takes that got stuck.
--
-- What happened (22 December 2026): a contributor's two-minute take reached the bucket, but
-- pp_submit_turn never wrote the pp_turns row. The likely cause is the duration check: the
-- browser clocks a capped take at a little over the cap (the stop event arrives after the
-- timer fires), and anything above max_turn_seconds + 2 was refused as 'bad duration'. Each
-- later Send rebuilt the same path, so the bucket answered "already exists" and the person was
-- stuck. The client now clamps a capped take and registers a file that is already there; this
-- migration makes the server lenient about the overrun and stores the cap, never more.
--
-- Nothing is widened: the same callers, the same path check, the same row.

create or replace function public.pp_submit_turn(sid uuid, path text, secs numeric)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  me uuid := auth.uid();
  s public.pp_sessions;
  st jsonb;
  no int; att int;
  partner uuid;
  window_h int := coalesce((public.game_setting('reply_window_hours'))::int, 24);
  max_s int := coalesce((public.game_setting('max_turn_seconds'))::int, 30);
begin
  perform public.pp_heartbeat();
  select * into s from public.pp_sessions where id = sid and (speaker_a = me or speaker_b = me) for update;
  if not found then raise exception 'not your rally'; end if;
  st := public.pp_session(sid);
  if not (st->>'my_turn')::boolean then raise exception 'not your turn'; end if;
  no := (st->>'next_turn_no')::int; att := (st->>'next_attempt')::int;
  if path !~ ('^' || sid::text || '/turn-' || no || '-a' || att || '-' || (st->>'my_speaker_id') || '\.(webm|mp4|m4a|ogg|wav)$') then raise exception 'unexpected audio path'; end if;
  -- A take the recorder stopped at the cap can be clocked a few seconds over it. Take it, and
  -- store the cap: the recording is not longer than the cap in any way that matters.
  if secs <= 0 or secs > max_s + 5 then raise exception 'bad duration'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'sessions' and o.name = path) then raise exception 'audio not uploaded'; end if;
  insert into public.pp_turns (session_id, turn_no, attempt, speaker, audio_path, seconds) values (sid, no, att, me, path, least(secs, max_s));
  partner := case when s.speaker_a = me then s.speaker_b else s.speaker_a end;
  update public.pp_sessions set
    turn_count = greatest(turn_count, no),
    next_speaker = partner,
    due_at = case when partner is null then null else now() + make_interval(hours => window_h) end,
    status = case when speaker_b is null then 'waiting' else 'active' end,
    updated_at = now()
  where id = sid;
  return jsonb_build_object('ok', true, 'turn_no', no, 'attempt', att);
end $function$;

-- The Studio's overview now counts takes in the sessions bucket that no pp_turns row names,
-- for rallies that still exist. Admin-only like the rest of admin_overview; the Home screen
-- shows it under "Stuck uploads" so the next one is seen the same day.
create or replace function public.admin_overview()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return jsonb_build_object(
    'contributors', jsonb_build_object(
      'active', (select count(*) from public.contributors where closed_at is null and withdrawn_at is null and (paused_until is null or paused_until <= now())),
      'paused', (select count(*) from public.contributors where closed_at is null and withdrawn_at is null and paused_until > now()),
      'closed', (select count(*) from public.contributors where closed_at is not null),
      'active_7d', (select count(*) from public.contributors where last_active_at > now() - interval '7 days'),
      'identity_pending', (select count(*) from public.identity_checks where status = 'pending'),
      'data_requests_open', (select count(*) from public.data_requests where status = 'open')),
    'pipeline', jsonb_build_object(
      'applications_new', (select count(*) from public.applications where status = 'submitted'),
      'invitations_open', (select count(*) from public.invitations where accepted_at is null and revoked_at is null and expires_at > now())),
    'play', jsonb_build_object(
      'rallies_7d', (select count(*) from public.pp_sessions where mode = 'async' and status = 'complete' and completed_at > now() - interval '7 days'),
      'scenes_7d', (select count(*) from public.pp_sessions where mode = 'live' and status = 'complete' and completed_at > now() - interval '7 days'),
      'active_now', (select count(*) from public.pp_sessions where status in ('waiting', 'active')),
      'bookings_upcoming', (select count(*) from public.arena_slots where status in ('open', 'paired') and starts_at > now()),
      'stuck_uploads', (select count(*) from storage.objects o
                          where o.bucket_id = 'sessions'
                            and o.name ~ '^[0-9a-f-]{36}/'
                            and exists (select 1 from public.pp_sessions s where s.id::text = split_part(o.name, '/', 1))
                            and not exists (select 1 from public.pp_turns t where t.audio_path = o.name))),
    'cutting_room', jsonb_build_object(
      'queue', (select count(*) from public.pp_sessions s where s.status in ('complete', 'abandoned') and s.turn_count > 0
                  and not exists (select 1 from public.verifications v where v.session_id = s.id and v.status in ('verified', 'forfeited'))),
      'verified_total', (select count(*) from public.verifications where status = 'verified'),
      'verified_hours', (select round(coalesce(sum(verified_seconds), 0) / 3600, 2) from public.verifications where status = 'verified'),
      'audit_pending', (select count(*) from public.verifications where status = 'verified' and audit_pick and audit_outcome is null),
      'cases_open', (select count(*) from public.integrity_cases where status <> 'decided')),
    'money', jsonb_build_object(
      'requested_usd', (select coalesce(sum(amount_usd), 0) from public.payouts where status = 'requested'),
      'requested_count', (select count(*) from public.payouts where status = 'requested'),
      'cleared_usd', (select coalesce(sum(amount_usd), 0) from public.earnings where status = 'cleared'),
      'held_usd', (select coalesce(sum(amount_usd), 0) from public.earnings where status = 'held'),
      'paid_usd', (select coalesce(sum(amount_usd), 0) from public.earnings where status = 'paid')),
    'labs', jsonb_build_object(
      'projects_open', (select count(*) from public.projects where status <> 'closed'),
      'deliveries_ready', (select count(*) from public.deliveries where status = 'ready'),
      'inquiries_new', (select count(*) from public.lab_inquiries where status = 'new')));
end $function$;
