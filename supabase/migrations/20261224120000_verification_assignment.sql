-- Verification queue: assignment and progress (strategist N-039).
-- Before this, the 30 minute hold was the only link between a rally and its editor, so a rally
-- fell back to "nobody" whenever the hold ran out. Now the first claim also assigns the rally.
-- The hold still runs out after claim_minutes, and it only stops two people editing at once.


alter table public.verifications
  add column if not exists assigned_to uuid references public.profiles(id) on delete set null,
  add column if not exists assigned_at timestamptz;

-- Backfill 1: where a claim exists, its holder is the assignee.
update public.verifications set assigned_to = claimed_by, assigned_at = coalesce(claimed_at, now())
  where assigned_to is null and claimed_by is not null and status in ('pending', 'in_progress');

-- Backfill 2: holds already wiped by the old rule. An open rally goes to whoever last saved a turn on it,
-- if that was in the last 7 days.
update public.verifications v set assigned_to = x.editor, assigned_at = x.updated_at
  from (select distinct on (tv.session_id) tv.session_id, tv.editor, tv.updated_at
        from public.turn_verifications tv where tv.editor is not null order by tv.session_id, tv.updated_at desc) x
  where x.session_id = v.session_id and v.assigned_to is null and v.status in ('pending', 'in_progress')
    and x.updated_at > now() - interval '7 days';

-- True when the assignment has gone quiet: assigned over 7 days ago and no turn saved in the last 7 days.
create or replace function public.vq_assignment_stale(v public.verifications)
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select v.assigned_to is not null
    and coalesce(v.assigned_at, '-infinity'::timestamptz) < now() - interval '7 days'
    and coalesce((select max(tv.updated_at) from public.turn_verifications tv where tv.session_id = v.session_id), '-infinity'::timestamptz) < now() - interval '7 days'
$function$;
revoke all on function public.vq_assignment_stale(public.verifications) from public, anon, authenticated;

-- Gives the caller the hold back if the rally is assigned to them and nobody else is holding it.
create or replace function public.vq_rehold(sid uuid)
 returns void language sql security definer set search_path to 'public'
as $function$
  update public.verifications set status = 'in_progress', claimed_by = auth.uid(), claimed_at = now()
  where session_id = sid and assigned_to = auth.uid()
    and (status = 'pending'
      or (status = 'in_progress' and (claimed_by = auth.uid()
        or claimed_at < now() - make_interval(mins => coalesce((public.game_setting('claim_minutes'))::int, 30)))))
$function$;
revoke all on function public.vq_rehold(uuid) from public, anon, authenticated;

create or replace function public.vq_claim(sid uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  me uuid := auth.uid();
  claim_min int := coalesce((public.game_setting('claim_minutes'))::int, 30);
  v public.verifications;
  take boolean;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  insert into public.verifications (session_id)
    select s.id from public.pp_sessions s where s.id = sid and s.status in ('complete','abandoned')
  on conflict (session_id) do nothing;
  select * into v from public.verifications where session_id = sid for update;
  if not found then raise exception 'this rally is not ready for verification'; end if;
  if v.status in ('verified','forfeited') then raise exception 'already verified'; end if;
  take := v.assigned_to is null or (v.assigned_to <> me and public.vq_assignment_stale(v));
  if v.assigned_to <> me and not take and not public.is_admin() then
    raise exception 'assigned to another editor';
  end if;
  if v.status = 'in_progress' and v.claimed_by <> me and v.claimed_at > now() - make_interval(mins => claim_min) and not public.is_admin() then
    raise exception 'held by another editor';
  end if;
  -- An admin can work on someone else's rally without taking it over; vq_assign is the way to move it.
  update public.verifications set status = 'in_progress', claimed_by = me, claimed_at = now(),
    assigned_to = case when take then me else assigned_to end,
    assigned_at = case when take then now() else assigned_at end
    where session_id = sid;
  return jsonb_build_object('ok', true, 'claimed_until', now() + make_interval(mins => claim_min));
end $function$;

-- Admins move a rally to another editor, or free it with a null editor.
create or replace function public.vq_assign(sid uuid, editor text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  v public.verifications;
  target uuid;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  select * into v from public.verifications where session_id = sid for update;
  if not found then raise exception 'no such rally in the queue'; end if;
  if v.status not in ('pending','in_progress') then raise exception 'already verified'; end if;
  if nullif(btrim(vq_assign.editor), '') is not null then
    select p.id into target from public.profiles p where p.editor_id = btrim(vq_assign.editor) and (p.is_admin or p.is_linguist);
    if target is null then raise exception 'no such editor'; end if;
  end if;
  update public.verifications set assigned_to = target, assigned_at = case when target is null then null else now() end,
    -- a hold by anyone but the new assignee ends here
    status = case when claimed_by is not distinct from target and target is not null then status else 'pending' end,
    claimed_at = case when claimed_by is not distinct from target then claimed_at else null end,
    claimed_by = case when claimed_by is not distinct from target then claimed_by else null end
    where session_id = sid;
  return jsonb_build_object('ok', true, 'assigned_editor', (select editor_id from public.profiles where id = target));
end $function$;
revoke all on function public.vq_assign(uuid, text) from public, anon;
grant execute on function public.vq_assign(uuid, text) to authenticated;

create or replace function public.vq_queue()
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  me uuid := auth.uid();
  admin boolean := public.is_admin();
  claim_min int := coalesce((public.game_setting('claim_minutes'))::int, 30);
  items jsonb;
  editors jsonb;
  nverified int;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  insert into public.verifications (session_id)
    select s.id from public.pp_sessions s
    where s.status in ('complete','abandoned') and exists (select 1 from public.pp_turns t where t.session_id = s.id)
  on conflict (session_id) do nothing;
  -- only the hold runs out; assigned_to stays
  update public.verifications set status = 'pending', claimed_by = null, claimed_at = null
    where status = 'in_progress' and claimed_at < now() - make_interval(mins => claim_min);
  select coalesce(jsonb_agg(x order by x->>'ready_since'), '[]'::jsonb) into items from (
    select jsonb_build_object(
      'session_id', s.id, 'status', v.status, 'session_status', s.status, 'mode', s.mode, 'title', c.title, 'language', s.language, 'domain', c.domain,
      'turns', (select count(*) from public.pp_latest_turns(s.id)),
      'seconds', (select coalesce(sum(seconds), 0) from public.pp_latest_turns(s.id)),
      'flags', to_jsonb(s.flags), 'abandoned_reason', s.abandoned_reason,
      'speakers', jsonb_build_array((select speaker_id from public.contributors where id = s.speaker_a), (select speaker_id from public.contributors where id = s.speaker_b)),
      'claimed_by', v.claimed_by, 'claimed_by_me', v.claimed_by = me, 'claimed_at', v.claimed_at,
      'claim_editor', (select editor_id from public.profiles where id = v.claimed_by),
      'assigned_editor', (select editor_id from public.profiles where id = v.assigned_to),
      'assigned_to_me', coalesce(v.assigned_to = me, false), 'assigned_at', v.assigned_at,
      'assignment_stale', public.vq_assignment_stale(v),
      -- the same test vq_verify uses
      'turns_done', (select count(*) from public.pp_latest_turns(s.id) lt join public.turn_verifications tv on tv.turn_id = lt.id where tv.verified_text is not null and tv.confidence is not null),
      'turns_total', (select count(*) from public.pp_latest_turns(s.id)),
      'last_edit', (select max(tv.updated_at) from public.turn_verifications tv where tv.session_id = s.id),
      'ready_since', coalesce(s.completed_at, s.updated_at), 'hold', v.hold
    ) as x
    from public.verifications v
    join public.pp_sessions s on s.id = v.session_id
    join public.scenario_cards c on c.id = s.card_id
    where v.status in ('pending','in_progress')
  ) q;
  if admin then  -- the names for the reassign control
    perform public.editor_id_for(p.id) from public.profiles p where (p.is_admin or p.is_linguist) and p.editor_id is null;
    select coalesce(jsonb_agg(p.editor_id order by p.editor_id), '[]'::jsonb) into editors from public.profiles p where p.is_admin or p.is_linguist;
  end if;
  select count(*) into nverified from public.verifications where status = 'verified';
  return jsonb_build_object('me', me, 'my_editor', public.editor_id_for(me), 'claim_minutes', claim_min, 'sessions', items, 'verified_count', nverified,
    'can_assign', admin, 'editors', coalesce(editors, '[]'::jsonb));
end $function$;

-- Four long functions change by a line or two each. They are edited in place from their live text, so
-- nothing else in them can change; if a line is not found exactly once, the whole migration stops.
do $do$
declare
  edits text[][] := array[
    ['public.vq_session(uuid)',
     'select * into v from public.verifications where session_id = sid;',
     'perform public.vq_rehold(sid);  -- the assignee gets the hold back by opening the rally' || chr(10) || '  select * into v from public.verifications where session_id = sid;'],
    ['public.vq_session(uuid)',
     '''claimed_at'', v.claimed_at,',
     '''claimed_at'', v.claimed_at,' || chr(10) || '        ''assigned_editor'', (select editor_id from public.profiles where id = v.assigned_to), ''assigned_to_me'', coalesce(v.assigned_to = me, false),' || chr(10) || '        ''assigned_at'', v.assigned_at, ''assignment_stale'', public.vq_assignment_stale(v), ''can_assign'', public.is_admin(),'],
    ['public.vq_save_turn(uuid,text,text,text,numeric,text[],numeric,text,jsonb)',
     'select * into v from public.verifications where session_id = t.session_id;',
     'perform public.vq_rehold(t.session_id);  -- a hold that ran out mid-turn does not refuse the save' || chr(10) || '  select * into v from public.verifications where session_id = t.session_id;'],
    ['public.vq_save_pii(uuid,jsonb)',
     'select * into v from public.verifications where session_id = t.session_id;',
     'perform public.vq_rehold(t.session_id);' || chr(10) || '  select * into v from public.verifications where session_id = t.session_id;'],
    ['public.vq_verify(uuid,numeric,text)',
     'select * into v from public.verifications where session_id = sid for update;',
     'perform public.vq_rehold(sid);' || chr(10) || '  select * into v from public.verifications where session_id = sid for update;']
  ];
  i int;
  def text;
begin
  for i in 1 .. array_length(edits, 1) loop
    def := pg_get_functiondef(edits[i][1]::regprocedure);
    if (length(def) - length(replace(def, edits[i][2], ''))) <> length(edits[i][2]) then
      raise exception 'edit % on %: the line was not found exactly once', i, edits[i][1];
    end if;
    execute replace(def, edits[i][2], edits[i][3]);
  end loop;
end $do$;

