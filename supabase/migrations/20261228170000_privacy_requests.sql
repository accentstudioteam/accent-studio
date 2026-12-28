-- Requests made through the privacy form at /privacy-request. The person confirms by a link sent to the
-- address, so nobody can ask for someone else's data. A copy or a deletion for someone without an account
-- then completes on its own; account holders and other questions wait for an admin in the studio.
create table public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null,
  kind text not null check (kind in ('copy', 'delete', 'other')),
  message text,
  token uuid not null default gen_random_uuid(),
  status text not null default 'sent_link' check (status in ('sent_link', 'expired', 'confirmed', 'done', 'review')),
  confirmed_at timestamptz,
  done_at timestamptz,
  held jsonb,
  outcome text,
  note text,
  handled_by uuid,
  handled_at timestamptz
);
create index privacy_requests_email on public.privacy_requests (email, created_at desc);
alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from public, anon, authenticated;

-- A new request. Returns the token for the confirmation link, or null when this address has sent too many today.
create or replace function public.privacy_request_create(p_email text, p_kind text, p_message text)
returns uuid language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(p_email)); t uuid;
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' or p_kind not in ('copy', 'delete', 'other') then return null; end if;
  if (select count(*) from privacy_requests where email = e and created_at > now() - interval '1 day') >= 3 then return null; end if;
  if (select count(*) from privacy_requests where created_at > now() - interval '1 day') >= 300 then return null; end if;
  insert into privacy_requests (email, kind, message) values (e, p_kind, nullif(left(trim(coalesce(p_message, '')), 2000), ''))
    returning token into t;
  return t;
end $$;

-- The link was pressed. Marks the request confirmed and returns everything we hold for the address.
create or replace function public.privacy_request_confirm(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r privacy_requests; d jsonb; acct boolean;
begin
  select * into r from privacy_requests where token = p_token;
  if not found then return jsonb_build_object('error', 'unknown'); end if;
  if r.status <> 'sent_link' then return jsonb_build_object('error', 'used'); end if;
  if r.created_at < now() - interval '48 hours' then
    update privacy_requests set status = 'expired' where id = r.id;
    return jsonb_build_object('error', 'expired');
  end if;
  acct := exists (select 1 from auth.users u where lower(u.email) = r.email);
  d := jsonb_build_object(
    'account', acct,
    'applications', coalesce((select jsonb_agg(jsonb_build_object(
        'created_at', a.created_at, 'full_name', a.full_name, 'phone', a.phone, 'country', a.country, 'city', a.city,
        'languages', to_jsonb(a.languages), 'primary_language', a.primary_language, 'other_language', a.other_language,
        'age_band', a.age_band, 'gender', a.gender, 'device', a.device, 'hours_per_week', a.hours_per_week,
        'motivation', a.motivation, 'referral', a.referral, 'payout_pref', a.payout_pref, 'sample_seconds', a.sample_seconds,
        'sample_path', a.sample_path, 'status', a.status, 'consent_contact', a.consent_contact, 'consent_sample', a.consent_sample,
        'consent_privacy', a.consent_privacy) order by a.created_at) from applications a where lower(trim(a.email)) = r.email), '[]'::jsonb),
    'bvb_registrations', coalesce((select jsonb_agg(jsonb_build_object('created_at', b.created_at, 'name', b.name, 'organisation', b.organisation,
        'audience_type', b.audience_type, 'status', b.status) order by b.created_at) from bvb_registrations b where lower(trim(b.email)) = r.email), '[]'::jsonb),
    'lab_inquiries', coalesce((select jsonb_agg(jsonb_build_object('created_at', l.created_at, 'name', l.name, 'org', l.org, 'message', l.message,
        'status', l.status) order by l.created_at) from lab_inquiries l where lower(trim(l.email)) = r.email), '[]'::jsonb),
    'invitations', (select count(*) from invitations i where lower(i.email) = r.email),
    'allowlisted', exists (select 1 from email_allowlist x where lower(x.email) = r.email),
    'notice_sent', exists (select 1 from policy_notice_sends s where s.email = r.email and s.status = 'sent'));
  update privacy_requests set status = 'confirmed', confirmed_at = now(), held = jsonb_build_object(
      'account', acct, 'applications', jsonb_array_length(d->'applications'), 'bvb_registrations', jsonb_array_length(d->'bvb_registrations'),
      'lab_inquiries', jsonb_array_length(d->'lab_inquiries'), 'invitations', d->'invitations', 'allowlisted', d->'allowlisted', 'notice_sent', d->'notice_sent')
    where id = r.id;
  return jsonb_build_object('id', r.id, 'email', r.email, 'kind', r.kind, 'message', r.message, 'data', d);
end $$;

-- Deletes everything we hold for a confirmed deletion request from someone without an account.
-- Returns the counts and the voice sample paths for the caller to remove from storage.
create or replace function public.privacy_request_erase(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r privacy_requests; paths text[]; na int; nb int; nl int; ni int; ne int;
begin
  select * into r from privacy_requests where id = p_id;
  if not found or r.kind <> 'delete' or r.status <> 'confirmed' then return null; end if;
  if exists (select 1 from auth.users u where lower(u.email) = r.email) then return null; end if;
  select array_agg(p) into paths from (
    select a.sample_path as p from applications a where lower(trim(a.email)) = r.email and a.sample_path is not null
    union select s->>'path' from applications a, jsonb_array_elements(case when jsonb_typeof(a.samples) = 'array' then a.samples else '[]'::jsonb end) s
      where lower(trim(a.email)) = r.email and s->>'path' is not null) x;
  delete from invitations where lower(email) = r.email and accepted_at is null; get diagnostics ni = row_count;
  delete from applications where lower(trim(email)) = r.email; get diagnostics na = row_count;
  delete from bvb_registrations where lower(trim(email)) = r.email; get diagnostics nb = row_count;
  delete from lab_inquiries where lower(trim(email)) = r.email; get diagnostics nl = row_count;
  delete from email_allowlist where lower(email) = r.email; get diagnostics ne = row_count;
  delete from policy_notice_sends where email = r.email;
  update privacy_requests set status = 'done', done_at = now(), outcome = 'deleted' where id = r.id;
  return jsonb_build_object('applications', na, 'bvb_registrations', nb, 'lab_inquiries', nl, 'invitations', ni, 'allowlisted', ne,
    'paths', coalesce(to_jsonb(paths), '[]'::jsonb));
end $$;

create or replace function public.privacy_request_finish(p_id uuid, p_status text, p_outcome text)
returns void language sql security definer set search_path = public as $$
  update privacy_requests set status = p_status, outcome = p_outcome, done_at = case when p_status = 'done' then now() else done_at end where id = p_id;
$$;

-- The studio's list, admins only. The token is never returned.
create or replace function public.admin_privacy_requests()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'email', r.email, 'kind', r.kind, 'message', r.message,
      'status', r.status, 'confirmed_at', r.confirmed_at, 'done_at', r.done_at, 'held', r.held, 'outcome', r.outcome, 'note', r.note, 'handled_at', r.handled_at) order by r.created_at desc)
    from (select * from privacy_requests order by created_at desc limit 500) r), '[]'::jsonb);
end $$;

-- An admin closes a request that waited for them.
create or replace function public.admin_privacy_request_done(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update privacy_requests set status = 'done', done_at = now(), note = nullif(left(trim(coalesce(p_note, '')), 2000), ''), handled_by = auth.uid(), handled_at = now()
    where id = p_id and status = 'review';
end $$;

revoke all on function public.privacy_request_create(text, text, text), public.privacy_request_confirm(uuid), public.privacy_request_erase(uuid),
  public.privacy_request_finish(uuid, text, text), public.admin_privacy_requests(), public.admin_privacy_request_done(uuid, text) from public, anon, authenticated;
grant execute on function public.privacy_request_create(text, text, text), public.privacy_request_confirm(uuid), public.privacy_request_erase(uuid),
  public.privacy_request_finish(uuid, text, text) to service_role;
grant execute on function public.admin_privacy_requests(), public.admin_privacy_request_done(uuid, text) to authenticated;
