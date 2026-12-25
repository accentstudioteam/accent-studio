-- Study recording has stopped. Removes the public write access the old recording pages used.
-- Admin and staff access, participants' read access to their own rows, and the register-interest form are unchanged.
drop policy "Anon can create a participant" on public.bvb_participants;
drop policy "Participant can update own row" on public.bvb_participants;
drop policy "Anon can insert recordings" on public.bvb_recordings;
drop policy "Participant can insert own progress" on public.bvb_sessions_progress;
drop policy "Participant can update own progress" on public.bvb_sessions_progress;
drop policy "BVB anon upload" on storage.objects;
revoke execute on function public.bvb_increment_uploaded(uuid) from public, anon, authenticated;

