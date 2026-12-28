-- Visits to the public site, for the admin-only Visits page in the studio.
-- Written only for people who pressed "Accept all" on the notice that describes it.
-- No IP address, name or email is stored. The visitor id is a random number kept in the
-- visitor's own browser. Visits are deleted after 90 days.

create table public.site_visitors (
  id uuid primary key,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  visits int not null default 0
);
create table public.site_visits (
  id uuid primary key,
  visitor_id uuid not null references public.site_visitors(id) on delete cascade,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  visit_no int not null,
  country text,
  device text,
  referrer text
);
create index site_visits_visitor on public.site_visits (visitor_id, started_at desc);
create index site_visits_started on public.site_visits (started_at desc);
create table public.site_views (
  id uuid primary key,
  visit_id uuid not null references public.site_visits(id) on delete cascade,
  page text not null,
  started_at timestamptz not null default now(),
  seconds int not null default 0,
  sections jsonb not null default '{}'::jsonb,
  actions jsonb not null default '{}'::jsonb
);
create index site_views_visit on public.site_views (visit_id, started_at);

-- Nobody reads or writes these directly. The functions below are the only way in.
alter table public.site_visitors enable row level security;
alter table public.site_visits enable row level security;
alter table public.site_views enable row level security;
revoke all on public.site_visitors, public.site_visits, public.site_views from public, anon, authenticated;

-- One page view, sent again every so often with its running totals. The collector calls this.
create or replace function public.site_view_record(p jsonb, p_country text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_visitor uuid := (p->>'visitor')::uuid;
  v_visit uuid := (p->>'visit')::uuid;
  v_view uuid := (p->>'view')::uuid;
  n int;
begin
  if p->>'page' not in ('home', 'labs', 'bank') then return false; end if;
  if not exists (select 1 from site_visits where id = v_visit) then
    -- a ceiling, so a script cannot fill the table
    if (select count(*) from site_visits where started_at > now() - interval '1 day') >= 5000 then return false; end if;
    insert into site_visitors (id) values (v_visitor) on conflict (id) do nothing;
    -- taken before the visit number is chosen, so two tabs opening together count properly
    perform 1 from site_visitors where id = v_visitor for update;
    select visits + 1 into n from site_visitors where id = v_visitor;
    insert into site_visits (id, visitor_id, visit_no, country, device, referrer)
      values (v_visit, v_visitor, n, p_country, p->>'device', p->>'referrer')
      on conflict (id) do nothing;
    if found then update site_visitors set visits = n where id = v_visitor; end if;
  end if;
  if not exists (select 1 from site_visits where id = v_visit and visitor_id = v_visitor) then return false; end if;
  if not exists (select 1 from site_views where id = v_view)
     and (select count(*) from site_views where visit_id = v_visit) >= 60 then return false; end if;
  insert into site_views as w (id, visit_id, page, seconds, sections, actions)
    values (v_view, v_visit, p->>'page', (p->>'seconds')::int, p->'sections', p->'actions')
    on conflict (id) do update set seconds = excluded.seconds, sections = excluded.sections, actions = excluded.actions
      where w.visit_id = excluded.visit_id and excluded.seconds >= w.seconds;
  update site_visits set last_at = now() where id = v_visit;
  update site_visitors set last_seen = now() where id = v_visitor;
  return true;
end $$;

-- Someone took back their consent: everything under their id goes.
create or replace function public.site_visitor_forget(p_visitor uuid)
returns void language sql security definer set search_path = public as $$
  delete from site_visitors where id = p_visitor;
$$;

create or replace function public.site_visit_json(v public.site_visits)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', v.id, 'visitor_id', v.visitor_id, 'visit_no', v.visit_no, 'started_at', v.started_at, 'last_at', v.last_at,
    'country', v.country, 'device', v.device, 'referrer', v.referrer,
    'seconds', coalesce((select sum(w.seconds) from site_views w where w.visit_id = v.id), 0),
    'views', coalesce((select jsonb_agg(jsonb_build_object('page', w.page, 'seconds', w.seconds, 'sections', w.sections, 'actions', w.actions) order by w.started_at)
                       from site_views w where w.visit_id = v.id), '[]'::jsonb));
$$;

-- The Visits page: every visitor from the last 90 days with their visits. Admins only.
create or replace function public.admin_site_visits()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'first_seen', x.first_seen, 'last_seen', x.last_seen, 'visits', x.visits,
      'list', coalesce((select jsonb_agg(public.site_visit_json(v) order by v.started_at desc) from site_visits v where v.visitor_id = x.id), '[]'::jsonb)) order by x.last_seen desc)
    from (select * from site_visitors order by last_seen desc limit 1000) x), '[]'::jsonb);
end $$;

-- Everything that started on one London day, for the morning email.
create or replace function public.site_visits_on(p_day date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.site_visit_json(v) order by v.started_at), '[]'::jsonb) from site_visits v
  where v.started_at >= (p_day::timestamp at time zone 'Europe/London')
    and v.started_at < ((p_day + 1)::timestamp at time zone 'Europe/London');
$$;

create or replace function public.site_visits_purge()
returns void language sql security definer set search_path = public as $$
  delete from site_visits where started_at < now() - interval '90 days';
  delete from site_visitors where last_seen < now() - interval '90 days';
$$;

revoke all on function public.site_view_record(jsonb, text), public.site_visitor_forget(uuid), public.site_visit_json(public.site_visits),
  public.admin_site_visits(), public.site_visits_on(date), public.site_visits_purge() from public, anon, authenticated;
grant execute on function public.site_view_record(jsonb, text), public.site_visitor_forget(uuid), public.site_visits_on(date) to service_role;
grant execute on function public.admin_site_visits() to authenticated;
