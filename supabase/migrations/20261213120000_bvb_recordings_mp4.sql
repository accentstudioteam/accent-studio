-- British Voices Bank: an MP4 audio copy (AAC-LC) next to each original recording.
-- Additive only. The original storage_path and its WebM file are left as they are.
-- Nullable columns with no default, so live inserts from /bvb and /bvb/volunteer are unaffected.

alter table public.bvb_recordings
  add column if not exists mp4_storage_path    text,
  add column if not exists mp4_file_size_bytes integer,
  add column if not exists mp4_converted_at    timestamptz;

alter table public.bvb_recordings
  add constraint bvb_recordings_mp4_path_ext
  check (mp4_storage_path is null or mp4_storage_path like '%.mp4');

comment on column public.bvb_recordings.mp4_storage_path is
  'Path in bucket bvb-recordings of the MP4 audio copy (AAC-LC, original sample rate). Null until converted.';
