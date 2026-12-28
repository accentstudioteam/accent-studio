-- The paid Pidgin voice study. People without accounts join one call through a personal link, play two scenes
-- and are paid by the minute. Everything lives in its own tables: nothing here touches pp_sessions, pp_turns,
-- verifications, earnings, payouts or contributors. Only the service role (the edge functions) can reach these
-- tables; admins read through functions that check is_admin().

create table public.study_config (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into public.study_config (key, value) values
  ('participants_open', 'false'), ('no_partner_naira', 'null'), ('cards', '[]'), ('scene_seconds', '300'), ('break_seconds', '30'),
  ('consent_version', '"pidgin-study-1.0"'), ('full_naira', '5000'), ('per_minute_naira', '500'), ('full_seconds', '600');

create sequence public.study_code_seq;
create table public.study_participants (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('PS-' || lpad(nextval('public.study_code_seq')::text, 4, '0')),
  created_at timestamptz not null default now(),
  link_type text not null check (link_type in ('participant', 'host', 'test')),
  is_test boolean not null default false,
  application_id uuid references public.applications(id) on delete set null,
  stage text not null default 'invited' check (stage in ('invited', 'evening_chosen', 'consented', 'declined', 'waiting', 'in_call', 'finished', 'stopped_early', 'no_partner', 'withdrawn')),
  evening date,
  device text, browser text, ua text,
  first_seen_at timestamptz, last_seen_at timestamptz, declined_at timestamptz, withdrawn_at timestamptz,
  label text
);
create table public.study_links (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.study_participants(id) on delete cascade,
  token_hash text not null unique,
  purpose text not null default 'study' check (purpose in ('study', 'bank')),
  created_at timestamptz not null default now(), expires_at timestamptz, revoked_at timestamptz,
  first_used_at timestamptz, last_used_at timestamptz, uses int not null default 0
);
create table public.study_consent_versions (
  version text primary key, text text not null, sha256 text not null, active boolean not null default false, created_at timestamptz not null default now()
);
create table public.study_consents (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.study_participants(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('consent', 'decline', 'withdraw_all', 'withdraw_licensing', 'withdraw_clips', 'change')),
  version text, text_sha256 text, full_name text, answers jsonb not null default '{}'::jsonb, ua text
);
create index study_consents_participant on public.study_consents (participant_id, at desc);
-- Bank details stay apart from everything else. Only admins read them, through study_admin_bank().
create table public.study_bank_details (
  participant_id uuid primary key references public.study_participants(id) on delete cascade,
  bank_name text not null, account_number text not null check (account_number ~ '^[0-9]{10}$'), account_name text not null,
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz, confirmed_seconds int, confirmed_naira int
);
create table public.study_waiting (
  participant_id uuid primary key references public.study_participants(id) on delete cascade,
  since timestamptz not null default now(), last_seen timestamptz not null default now(),
  is_host boolean not null default false, flagged_at timestamptz
);
create table public.study_calls (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  a_id uuid not null references public.study_participants(id), b_id uuid not null references public.study_participants(id),
  is_test boolean not null default false,
  status text not null default 'open' check (status in ('open', 'finished', 'abandoned')),
  ended_at timestamptz, end_reason text,
  a_connection text, b_connection text, drops int not null default 0
);
create index study_calls_a on public.study_calls (a_id); create index study_calls_b on public.study_calls (b_id);
create table public.study_scenes (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.study_calls(id) on delete cascade,
  scene_no int not null, card_id uuid references public.scenario_cards(id),
  customer text not null check (customer in ('a', 'b')),
  scene_seconds int not null default 300,
  a_ready_at timestamptz, b_ready_at timestamptz, started_at timestamptz, ended_at timestamptz, end_reason text,
  connected_seconds numeric not null default 0, last_accum_at timestamptz,
  a_tick_at timestamptz, b_tick_at timestamptz, a_connected boolean not null default false, b_connected boolean not null default false,
  a_offset_ms int, b_offset_ms int,
  unique (call_id, scene_no)
);
create table public.study_segments (
  id uuid primary key default gen_random_uuid(),
  scene_id uuid not null references public.study_scenes(id) on delete cascade,
  participant_id uuid not null references public.study_participants(id),
  seq int not null, path text not null unique, mime text, bytes bigint, seconds numeric, offset_ms int,
  created_at timestamptz not null default now(), received_at timestamptz,
  unique (scene_id, participant_id, seq)
);
create table public.study_events (
  id bigserial primary key, at timestamptz not null default now(),
  participant_id uuid, call_id uuid, scene_id uuid, kind text not null, data jsonb
);
create index study_events_call on public.study_events (call_id, at);

insert into storage.buckets (id, name, public) values ('study-recordings', 'study-recordings', false);

do $$ declare t text; begin
  foreach t in array array['study_config','study_participants','study_links','study_consent_versions','study_consents','study_bank_details','study_waiting','study_calls','study_scenes','study_segments','study_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence public.study_code_seq, public.study_events_id_seq from public, anon, authenticated;

create or replace function public.study_setting(k text) returns jsonb language sql stable security definer set search_path = public as $$
  select value from study_config where key = k;
$$;

-- What a participant is owed, in naira, for the seconds both people were connected.
create or replace function public.study_naira(p_seconds numeric) returns int language sql stable security definer set search_path = public as $$
  select least((study_setting('full_naira'))::int, ceil(greatest(p_seconds, 0) / 60.0)::int * (study_setting('per_minute_naira'))::int);
$$;

-- Seconds both people were connected, over every scene and every partner.
create or replace function public.study_connected_seconds(p_participant uuid) returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(s.connected_seconds), 0) from study_scenes s join study_calls c on c.id = s.call_id where c.a_id = p_participant or c.b_id = p_participant;
$$;

create or replace function public.study_event(p_participant uuid, p_call uuid, p_scene uuid, p_kind text, p_data jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into study_events (participant_id, call_id, scene_id, kind, data) values (p_participant, p_call, p_scene, p_kind, p_data);
  if p_kind = 'drop' and p_call is not null then update study_calls set drops = drops + 1 where id = p_call; end if;
end $$;

-- A link is pressed. The raw token never reaches the database: the edge function hashes it first.
create or replace function public.study_open(p_hash text, p_purpose text, p_ua text, p_device text, p_browser text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l study_links; p study_participants;
begin
  select * into l from study_links where token_hash = p_hash and purpose = p_purpose;
  if not found then return jsonb_build_object('error', 'unknown'); end if;
  if l.revoked_at is not null then return jsonb_build_object('error', 'revoked'); end if;
  if l.expires_at is not null and l.expires_at < now() then return jsonb_build_object('error', 'expired'); end if;
  update study_links set first_used_at = coalesce(first_used_at, now()), last_used_at = now(), uses = uses + 1 where id = l.id;
  update study_participants set first_seen_at = coalesce(first_seen_at, now()), last_seen_at = now(),
    ua = coalesce(p_ua, ua), device = coalesce(p_device, device), browser = coalesce(p_browser, browser) where id = l.participant_id returning * into p;
  if p.link_type = 'participant' and not coalesce((study_setting('participants_open'))::boolean, false) then return jsonb_build_object('error', 'closed'); end if;
  return jsonb_build_object('participant_id', p.id);
end $$;

-- One card as the page shows it. The study's own list says which persona is the customer.
create or replace function public.study_card_for(p_card uuid, p_customer boolean) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('title', k.title, 'situation', k.situation,
    'persona', case when p_customer = (coalesce(e->>'customer', 'a') = 'a') then k.persona_a else k.persona_b end,
    'partner_persona', case when p_customer = (coalesce(e->>'customer', 'a') = 'a') then k.persona_b else k.persona_a end)
  from scenario_cards k left join lateral (select e from jsonb_array_elements(study_setting('cards')) e where (e->>'id')::uuid = k.id limit 1) x on true where k.id = p_card;
$$;

-- Everything the page needs to draw the person's current step.
create or replace function public.study_state(p_participant uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare p study_participants; c study_calls; w study_waiting; cons study_consents; bank study_bank_details; v study_consent_versions;
  secs numeric; side text; scenes jsonb; partner uuid;
begin
  select * into p from study_participants where id = p_participant;
  select * into cons from study_consents where participant_id = p.id and kind in ('consent', 'decline') order by at desc limit 1;
  select * into bank from study_bank_details where participant_id = p.id;
  select * into w from study_waiting where participant_id = p.id;
  select * into v from study_consent_versions where active limit 1;
  select * into c from study_calls where (a_id = p.id or b_id = p.id) and status = 'open' order by created_at desc limit 1;
  if found then
    side := case when c.a_id = p.id then 'a' else 'b' end;
    partner := case when c.a_id = p.id then c.b_id else c.a_id end;
    scenes := (select jsonb_agg(jsonb_build_object('id', s.id, 'scene_no', s.scene_no, 'scene_seconds', s.scene_seconds, 'started_at', s.started_at, 'ended_at', s.ended_at,
        'end_reason', s.end_reason, 'connected_seconds', s.connected_seconds, 'my_role', case when s.customer = side then 'customer' else 'agent' end,
        'card', study_card_for(s.card_id, s.customer = side, p.is_test),
        'segments', (select coalesce(jsonb_agg(jsonb_build_object('seq', g.seq, 'received', g.received_at is not null) order by g.seq), '[]'::jsonb) from study_segments g where g.scene_id = s.id and g.participant_id = p.id))
      order by s.scene_no) from study_scenes s where s.call_id = c.id);
  end if;
  secs := study_connected_seconds(p.id);
  return jsonb_build_object(
    'participant', jsonb_build_object('id', p.id, 'code', p.code, 'link_type', p.link_type, 'is_test', p.is_test, 'stage', p.stage),
    'consent', case when cons.id is null then null else jsonb_build_object('kind', cons.kind, 'at', cons.at, 'answers', cons.answers, 'full_name', cons.full_name) end,
    'bank', case when bank.participant_id is null then null else jsonb_build_object('bank_name', bank.bank_name, 'account_name', bank.account_name, 'last4', right(bank.account_number, 4), 'confirmed_at', bank.confirmed_at) end,
    'waiting', case when w.participant_id is null then null else jsonb_build_object('since', w.since, 'flagged', w.flagged_at is not null) end,
    'call', case when c.id is null then null else jsonb_build_object('id', c.id, 'side', side, 'partner_code', (select code from study_participants where id = partner), 'is_test', c.is_test, 'scenes', scenes) end,
    'connected_seconds', secs, 'naira', study_naira(secs),
    'received_segments', (select count(*) from study_segments g where g.participant_id = p.id and g.received_at is not null),
    'all_segments', (select count(*) from study_segments g where g.participant_id = p.id),
    'form', case when v.version is null then null else jsonb_build_object('version', v.version, 'text', v.text, 'sha256', v.sha256) end,
    'config', jsonb_build_object('scene_seconds', study_setting('scene_seconds'), 'break_seconds', study_setting('break_seconds'), 'no_partner_set', (study_setting('no_partner_naira')) <> 'null'::jsonb),
    'server_now', now());
end $$;

-- A consent record is never overwritten: every answer is a new row.
create or replace function public.study_consent(p_participant uuid, p_kind text, p_version text, p_sha text, p_name text, p_answers jsonb, p_ua text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v study_consent_versions; ok boolean;
begin
  select * into v from study_consent_versions where active limit 1;
  if p_kind = 'consent' then
    if v.version is null or p_version <> v.version or p_sha <> v.sha256 then return jsonb_build_object('error', 'form_changed'); end if;
    ok := coalesce((p_answers->>'age')::boolean, false) and coalesce((p_answers->>'voice')::boolean, false) and coalesce((p_answers->>'countries')::boolean, false) and coalesce((p_answers->>'own_voice')::boolean, false)
      and p_answers->>'licensing' in ('yes', 'no') and p_answers->>'clips' in ('yes', 'no') and length(trim(coalesce(p_name, ''))) >= 2;
    if not ok then return jsonb_build_object('error', 'incomplete'); end if;
  end if;
  insert into study_consents (participant_id, kind, version, text_sha256, full_name, answers, ua) values (p_participant, p_kind, p_version, p_sha, nullif(trim(coalesce(p_name, '')), ''), coalesce(p_answers, '{}'::jsonb), p_ua);
  if p_kind = 'consent' then update study_participants set stage = 'consented' where id = p_participant and stage in ('invited', 'evening_chosen', 'declined');
  elsif p_kind = 'decline' then update study_participants set stage = 'declined', declined_at = now() where id = p_participant and stage in ('invited', 'evening_chosen');
  elsif p_kind = 'withdraw_all' then update study_participants set stage = 'withdrawn', withdrawn_at = now() where id = p_participant; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.study_bank_save(p_participant uuid, p_bank text, p_number text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_number !~ '^[0-9]{10}$' or length(trim(p_bank)) < 2 or length(trim(p_name)) < 2 then return jsonb_build_object('error', 'fields'); end if;
  insert into study_bank_details (participant_id, bank_name, account_number, account_name) values (p_participant, trim(p_bank), p_number, trim(p_name))
    on conflict (participant_id) do update set bank_name = excluded.bank_name, account_number = excluded.account_number, account_name = excluded.account_name, updated_at = now(), confirmed_at = null;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.study_bank_confirm(p_participant uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare secs numeric := study_connected_seconds(p_participant);
begin
  update study_bank_details set confirmed_at = now(), confirmed_seconds = ceil(secs), confirmed_naira = study_naira(secs) where participant_id = p_participant;
  if not found then return jsonb_build_object('error', 'no_bank'); end if;
  return jsonb_build_object('ok', true, 'naira', study_naira(secs));
end $$;

-- The waiting room. The page checks in every few seconds; the first two people waiting are matched, in one transaction.
create or replace function public.study_wait(p_participant uuid, p_leave boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me study_participants; w study_waiting; other study_waiting; cid uuid; cards jsonb; c1 jsonb; c2 jsonb; n int; rem_me numeric; rem_other numeric; s1 int; s2 int; full_s int := (study_setting('full_seconds'))::int; scene_s int := (study_setting('scene_seconds'))::int; a uuid; b uuid;
begin
  select * into me from study_participants where id = p_participant for update;
  if p_leave then delete from study_waiting where participant_id = me.id; update study_participants set stage = case when stage = 'waiting' then 'consented' else stage end where id = me.id; return jsonb_build_object('ok', true); end if;
  if me.stage not in ('consented', 'waiting', 'stopped_early', 'no_partner') then return jsonb_build_object('error', 'not_ready'); end if;
  -- an open call already? the page should be in it
  select id into cid from study_calls where (a_id = me.id or b_id = me.id) and status = 'open' limit 1;
  if cid is not null then return jsonb_build_object('call_id', cid); end if;
  delete from study_waiting where last_seen < now() - interval '20 seconds';
  insert into study_waiting (participant_id, is_host) values (me.id, me.link_type = 'host') on conflict (participant_id) do update set last_seen = now();
  update study_participants set stage = 'waiting' where id = me.id and stage <> 'waiting';
  select * into w from study_waiting where participant_id = me.id;
  -- hosts take the person who has waited longest; everyone else takes the oldest other person
  select * into other from study_waiting x where x.participant_id <> me.id and x.last_seen > now() - interval '20 seconds'
    and not (w.is_host and x.is_host)
    order by x.is_host, x.since limit 1 for update skip locked;
  if not found then
    if w.since < now() - interval '3 minutes' and w.flagged_at is null then update study_waiting set flagged_at = now() where participant_id = me.id; end if;
    return jsonb_build_object('waiting', true, 'since', w.since, 'flagged', w.flagged_at is not null or w.since < now() - interval '3 minutes');
  end if;
  cards := study_setting('cards'); n := jsonb_array_length(cards);
  if n < 2 then return jsonb_build_object('error', 'no_cards'); end if;
  c1 := cards -> (floor(random() * n)::int);
  loop c2 := cards -> (floor(random() * n)::int); exit when c2->>'id' <> c1->>'id'; end loop;
  rem_me := greatest(0, full_s - study_connected_seconds(me.id)); rem_other := greatest(0, full_s - study_connected_seconds(other.participant_id));
  if me.link_type = 'host' then rem_me := full_s; end if; if other.is_host then rem_other := full_s; end if;
  s1 := least(scene_s, rem_me, rem_other)::int; s2 := least(scene_s, rem_me - s1, rem_other - s1)::int;
  if s1 < 30 then return jsonb_build_object('error', 'no_time_left'); end if;
  -- the person who waited longer is side a and plays the customer first
  if other.since <= w.since then a := other.participant_id; b := me.id; else a := me.id; b := other.participant_id; end if;
  insert into study_calls (a_id, b_id, is_test) values (a, b, me.is_test or (select is_test from study_participants where id = other.participant_id)) returning id into cid;
  insert into study_scenes (call_id, scene_no, card_id, customer, scene_seconds) values (cid, 1, (c1->>'id')::uuid, 'a', s1);
  if s2 >= 30 then insert into study_scenes (call_id, scene_no, card_id, customer, scene_seconds) values (cid, 2, (c2->>'id')::uuid, 'b', s2); end if;
  delete from study_waiting where participant_id in (a, b);
  update study_participants set stage = 'in_call' where id in (a, b);
  perform study_event(me.id, cid, null, 'paired', jsonb_build_object('a', a, 'b', b, 's1', s1, 's2', s2));
  return jsonb_build_object('call_id', cid);
end $$;

-- A check-in from inside the call, every few seconds. The server, not the browser, decides the connected time.
create or replace function public.study_tick(p_participant uuid, p_scene uuid, p_connected boolean, p_receiving boolean, p_offset_ms int, p_connection text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s study_scenes; c study_calls; side text; both_on boolean; d numeric;
begin
  select * into s from study_scenes where id = p_scene for update;
  if not found then return jsonb_build_object('error', 'no_scene'); end if;
  select * into c from study_calls where id = s.call_id;
  if c.a_id <> p_participant and c.b_id <> p_participant then return jsonb_build_object('error', 'not_yours'); end if;
  side := case when c.a_id = p_participant then 'a' else 'b' end;
  if side = 'a' then
    update study_scenes set a_tick_at = now(), a_connected = p_connected and p_receiving, a_ready_at = coalesce(a_ready_at, case when p_connected and p_receiving then now() end), a_offset_ms = coalesce(p_offset_ms, a_offset_ms) where id = s.id;
    if p_connection is not null then update study_calls set a_connection = p_connection where id = c.id; end if;
  else
    update study_scenes set b_tick_at = now(), b_connected = p_connected and p_receiving, b_ready_at = coalesce(b_ready_at, case when p_connected and p_receiving then now() end), b_offset_ms = coalesce(p_offset_ms, b_offset_ms) where id = s.id;
    if p_connection is not null then update study_calls set b_connection = p_connection where id = c.id; end if;
  end if;
  select * into s from study_scenes where id = s.id;
  if s.started_at is null and s.a_ready_at is not null and s.b_ready_at is not null then
    update study_scenes set started_at = now(), last_accum_at = now() where id = s.id; select * into s from study_scenes where id = s.id;
  end if;
  if s.started_at is not null and s.ended_at is null then
    both_on := s.a_connected and s.b_connected and s.a_tick_at > now() - interval '12 seconds' and s.b_tick_at > now() - interval '12 seconds';
    if both_on then d := least(extract(epoch from (now() - coalesce(s.last_accum_at, now()))), 12); else d := 0; end if;
    update study_scenes set connected_seconds = least(scene_seconds, connected_seconds + d), last_accum_at = now() where id = s.id;
    select * into s from study_scenes where id = s.id;
    if s.connected_seconds >= s.scene_seconds then update study_scenes set ended_at = now(), end_reason = 'time' where id = s.id; select * into s from study_scenes where id = s.id; perform study_call_check(c.id); end if;
  end if;
  return jsonb_build_object('started_at', s.started_at, 'ended_at', s.ended_at, 'end_reason', s.end_reason, 'connected_seconds', s.connected_seconds, 'scene_seconds', s.scene_seconds,
    'partner_connected', case when side = 'a' then s.b_connected and s.b_tick_at > now() - interval '12 seconds' else s.a_connected and s.a_tick_at > now() - interval '12 seconds' end,
    'partner_seen_ago', extract(epoch from (now() - coalesce(case when side = 'a' then s.b_tick_at else s.a_tick_at end, c.created_at))),
    'server_now', now());
end $$;

-- A scene ends early: the person left, or the partner never came back.
create or replace function public.study_scene_end(p_participant uuid, p_scene uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s study_scenes; c study_calls;
begin
  select * into s from study_scenes where id = p_scene for update;
  if not found then return jsonb_build_object('error', 'no_scene'); end if;
  select * into c from study_calls where id = s.call_id;
  if c.a_id <> p_participant and c.b_id <> p_participant then return jsonb_build_object('error', 'not_yours'); end if;
  if s.ended_at is null then update study_scenes set ended_at = now(), end_reason = p_reason where id = s.id; end if;
  if p_reason in ('left', 'partner_gone') then
    -- the call is over for both; whoever has time left can look for a new partner
    update study_scenes set ended_at = now(), end_reason = p_reason where call_id = c.id and ended_at is null;
    update study_calls set status = 'abandoned', ended_at = now(), end_reason = p_reason where id = c.id and status = 'open';
    update study_participants set stage = 'stopped_early' where id in (c.a_id, c.b_id) and stage = 'in_call';
    perform study_event(p_participant, c.id, s.id, 'scene_end', jsonb_build_object('reason', p_reason));
  else
    perform study_call_check(c.id);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Finishes the call when every scene is over.
create or replace function public.study_call_check(p_call uuid) returns void language plpgsql security definer set search_path = public as $$
declare c study_calls; left_n int;
begin
  select * into c from study_calls where id = p_call for update;
  if c.status <> 'open' then return; end if;
  select count(*) into left_n from study_scenes where call_id = c.id and ended_at is null;
  if left_n = 0 then
    update study_calls set status = 'finished', ended_at = now(), end_reason = 'done' where id = c.id;
    -- a host goes back to the start and can wait for the next person; everyone else is finished
    update study_participants set stage = case when link_type = 'host' then 'consented' else 'finished' end where id in (c.a_id, c.b_id);
  end if;
end $$;

-- A new recording segment: the server chooses the path, so no name or device detail ever lands in a file name.
create or replace function public.study_segment_new(p_participant uuid, p_scene uuid, p_seq int, p_mime text, p_offset_ms int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s study_scenes; c study_calls; side text; ext text; pth text; sid uuid;
begin
  select * into s from study_scenes where id = p_scene; if not found then return jsonb_build_object('error', 'no_scene'); end if;
  select * into c from study_calls where id = s.call_id;
  if c.a_id <> p_participant and c.b_id <> p_participant then return jsonb_build_object('error', 'not_yours'); end if;
  side := case when c.a_id = p_participant then 'a' else 'b' end;
  ext := case when p_mime like 'audio/mp4%' then 'mp4' when p_mime like 'audio/ogg%' then 'ogg' when p_mime like 'audio/wav%' then 'wav' else 'webm' end;
  pth := format('%s/%s/scene-%s/%s-%s.%s', case when c.is_test then 'test' else 'calls' end, c.id, s.scene_no, side, lpad(p_seq::text, 2, '0'), ext);
  insert into study_segments (scene_id, participant_id, seq, path, mime, offset_ms) values (s.id, p_participant, p_seq, pth, p_mime, p_offset_ms)
    on conflict (scene_id, participant_id, seq) do update set mime = excluded.mime, offset_ms = coalesce(excluded.offset_ms, study_segments.offset_ms) returning id into sid;
  return jsonb_build_object('id', sid, 'path', pth, 'received', (select received_at is not null from study_segments where id = sid));
end $$;

create or replace function public.study_segment_done(p_participant uuid, p_segment uuid, p_bytes bigint, p_seconds numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g study_segments;
begin
  select * into g from study_segments where id = p_segment and participant_id = p_participant; if not found then return jsonb_build_object('error', 'no_segment'); end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'study-recordings' and o.name = g.path) then return jsonb_build_object('error', 'not_in_storage'); end if;
  update study_segments set received_at = coalesce(received_at, now()), bytes = p_bytes, seconds = p_seconds where id = g.id;
  return jsonb_build_object('ok', true);
end $$;

-- Links. The edge function makes the token and hands over only its hash.
create or replace function public.study_link_add(p_participant uuid, p_hash text, p_purpose text, p_expires timestamptz) returns uuid language sql security definer set search_path = public as $$
  insert into study_links (participant_id, token_hash, purpose, expires_at) values (p_participant, p_hash, p_purpose, p_expires) returning id;
$$;
create or replace function public.study_participant_new(p_type text, p_application uuid, p_label text) returns jsonb language sql security definer set search_path = public as $$
  insert into study_participants (link_type, is_test, application_id, label) values (p_type, p_type in ('test', 'host'), p_application, p_label) returning jsonb_build_object('id', id, 'code', code);
$$;

-- Admins only: the lists the studio shows. Linguists never see names, emails or bank details.
create or replace function public.study_admin_bank(p_participant uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return (select jsonb_build_object('bank_name', bank_name, 'account_number', account_number, 'account_name', account_name, 'confirmed_at', confirmed_at, 'confirmed_naira', confirmed_naira) from study_bank_details where participant_id = p_participant);
end $$;

do $$ declare f text; begin
  foreach f in array array['study_setting(text)','study_card_for(uuid,boolean)','study_naira(numeric)','study_connected_seconds(uuid)','study_event(uuid,uuid,uuid,text,jsonb)','study_open(text,text,text,text,text)','study_state(uuid)',
    'study_consent(uuid,text,text,text,text,jsonb,text)','study_bank_save(uuid,text,text,text)','study_bank_confirm(uuid)','study_wait(uuid,boolean)','study_tick(uuid,uuid,boolean,boolean,int,text)',
    'study_scene_end(uuid,uuid,text)','study_call_check(uuid)','study_segment_new(uuid,uuid,int,text,int)','study_segment_done(uuid,uuid,bigint,numeric)','study_link_add(uuid,text,text,timestamptz)',
    'study_participant_new(text,uuid,text)','study_admin_bank(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
grant execute on function public.study_admin_bank(uuid) to authenticated;

-- Calls where both pages have stopped checking in for two minutes are closed, so nobody stays "in a call" forever
-- and the minutes recorded so far are what gets paid.
create or replace function public.study_sweep() returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; c record;
begin
  for c in
    select k.id, k.a_id, k.b_id from study_calls k where k.status = 'open'
      and not exists (select 1 from study_scenes s where s.call_id = k.id and (coalesce(s.a_tick_at, s.b_tick_at, k.created_at) > now() - interval '2 minutes' or coalesce(s.b_tick_at, s.a_tick_at, k.created_at) > now() - interval '2 minutes'))
      and k.created_at < now() - interval '2 minutes'
  loop
    update study_scenes set ended_at = now(), end_reason = 'abandoned' where call_id = c.id and ended_at is null;
    update study_calls set status = 'abandoned', ended_at = now(), end_reason = 'abandoned' where id = c.id;
    update study_participants set stage = case when link_type = 'host' then 'consented' else 'stopped_early' end where id in (c.a_id, c.b_id) and stage = 'in_call';
    perform study_event(null, c.id, null, 'swept', null);
    n := n + 1;
  end loop;
  delete from study_waiting where last_seen < now() - interval '20 seconds';
  return n;
end $$;
revoke all on function public.study_sweep() from public, anon, authenticated;
select cron.schedule('study-sweep', '* * * * *', $$select public.study_sweep()$$);

-- Props for the study scenes: records the company side can open (a customer record, a price list), cue cards that
-- arrive for one side at a set moment, and events both see. Drafted by the model that writes the cards, reviewed
-- by staff. The rally cards themselves are untouched.
create table public.study_card_props (
  card_id uuid primary key references public.scenario_cards(id) on delete cascade,
  props jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'approved', 'rejected')),
  model text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), approved_at timestamptz, approved_by uuid
);
alter table public.study_card_props enable row level security;
revoke all on public.study_card_props from public, anon, authenticated;

create or replace function public.study_props_save(p_card uuid, p_props jsonb, p_model text) returns void language sql security definer set search_path = public as $$
  insert into study_card_props (card_id, props, model) values (p_card, replace(replace(p_props::text, ' — ', ', '), '—', ',')::jsonb, p_model)
    on conflict (card_id) do update set props = excluded.props, model = excluded.model, status = 'draft', updated_at = now(), approved_at = null, approved_by = null;
$$;

drop function if exists public.study_card_for(uuid, boolean);
-- One card as the page shows it, with the props for this person's role. Test and host links see draft props;
-- participants see only approved ones.
create or replace function public.study_card_for(p_card uuid, p_customer boolean, p_test boolean default true) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('title', k.title, 'situation', k.situation,
    'persona', case when p_customer = (coalesce(e->>'customer', 'a') = 'a') then k.persona_a else k.persona_b end,
    'partner_persona', case when p_customer = (coalesce(e->>'customer', 'a') = 'a') then k.persona_b else k.persona_a end,
    'props', case when pr.card_id is null or (pr.status <> 'approved' and not p_test) then null else jsonb_build_object(
      'records', (select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(coalesce(pr.props->'records', '[]'::jsonb)) r where r->>'for' = case when p_customer then 'customer' else 'agent' end),
      'cues', (select coalesce(jsonb_agg(c order by (c->>'at_seconds')::int), '[]'::jsonb) from jsonb_array_elements(coalesce(pr.props->'cues', '[]'::jsonb)) c where (c->>'for') in (case when p_customer then 'customer' else 'agent' end, 'both'))) end)
  from scenario_cards k
  left join lateral (select e from jsonb_array_elements(study_setting('cards')) e where (e->>'id')::uuid = k.id limit 1) x on true
  left join study_card_props pr on pr.card_id = k.id
  where k.id = p_card;
$$;

-- Staff: the list for review, and approval.
create or replace function public.study_admin_props() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('card_id', k.id, 'title', k.title, 'situation', k.situation, 'persona_a', k.persona_a, 'persona_b', k.persona_b, 'english_note', k.english_note,
      'customer', coalesce(e->>'customer', 'a'), 'props', pr.props, 'status', pr.status, 'model', pr.model, 'updated_at', pr.updated_at) order by k.title), '[]'::jsonb)
    from jsonb_array_elements(study_setting('cards')) e join scenario_cards k on k.id = (e->>'id')::uuid left join study_card_props pr on pr.card_id = k.id);
end $$;
create or replace function public.study_admin_props_set(p_card uuid, p_status text, p_props jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update study_card_props set status = coalesce(p_status, status), props = coalesce(p_props, props), updated_at = now(),
    approved_at = case when p_status = 'approved' then now() else approved_at end, approved_by = case when p_status = 'approved' then auth.uid() else approved_by end
    where card_id = p_card;
end $$;
revoke all on function public.study_props_save(uuid, jsonb, text), public.study_card_for(uuid, boolean, boolean), public.study_admin_props(), public.study_admin_props_set(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.study_props_save(uuid, jsonb, text), public.study_card_for(uuid, boolean, boolean) to service_role;
grant execute on function public.study_admin_props(), public.study_admin_props_set(uuid, text, jsonb) to authenticated, service_role;

-- Part 2 (studio menus, payments, emails, data promises) is in supabase/migrations/20261228220000_pidgin_voice_study_part2.sql
