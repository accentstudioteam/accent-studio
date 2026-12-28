-- Part 2 of the Pidgin voice study: studio menus, payments, emails and data promises. Applied 28 December 2026.
-- The full text of this migration was applied through the Supabase connector; it is reproduced here for the record.
alter table public.study_participants add column if not exists email text;
insert into public.study_config (key, value) values ('test_emails', '[]'), ('emails_open', 'false'), ('company_notice_on', 'false'), ('clip_max_seconds', '20') on conflict (key) do nothing;
create table public.study_payments (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null unique references public.study_participants(id) on delete cascade,
  status text not null default 'waiting_bank' check (status in ('ready', 'waiting_bank', 'needs_decision', 'on_hold', 'paid', 'failed')),
  seconds int not null default 0, naira int not null default 0, decided_naira int,
  reason text, hold_reason text, reply_due timestamptz,
  reference text, paid_at timestamptz, paid_by uuid, failed_at timestamptz,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.study_emails (id uuid primary key default gen_random_uuid(), participant_id uuid references public.study_participants(id) on delete cascade, kind text not null, to_email text not null, subject text, status text not null default 'sent', detail text, sent_at timestamptz not null default now());
create table public.study_privacy_log (id uuid primary key default gen_random_uuid(), participant_id uuid references public.study_participants(id) on delete set null, kind text not null check (kind in ('withdraw_all', 'withdraw_licensing', 'withdraw_clips', 'complaint', 'data_request', 'deletion', 'company_notice')), at timestamptz not null default now(), due_at timestamptz, done_at timestamptz, note text, data jsonb);
create table public.study_transcripts (segment_id uuid primary key references public.study_segments(id) on delete cascade, text text, gloss text, pii jsonb not null default '[]'::jsonb, spans jsonb not null default '[]'::jsonb, alignment jsonb, status text not null default 'draft' check (status in ('draft', 'verified')), updated_by uuid, updated_at timestamptz not null default now(), verified_at timestamptz);
create table public.study_services (name text primary key, purpose text not null, status text not null check (status in ('allowed', 'blocked')), terms text not null, updated_at timestamptz not null default now());
-- Functions: study_payment_refresh, study_bank_confirm (settles the payment row), study_call_check, study_scene_end,
-- study_withdraw, study_permissions, study_admin_sessions, study_admin_transcript_save, study_admin_payments,
-- study_admin_payment_set, study_admin_link_cancel, study_admin_participant_set, study_admin_privacy,
-- study_admin_privacy_set, study_services_public. All revoked from anon and authenticated; the admin ones are
-- granted to authenticated and check is_admin() or is_staff() themselves. See the connector migration
-- "pidgin_voice_study_part2" for the bodies.
