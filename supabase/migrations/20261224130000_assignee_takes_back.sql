-- The assigned editor always gets their rally back by opening it or saving a turn, even while an admin holds it.
-- Before this, an admin who opened someone else's rally locked its editor out for the whole hold (now 48 hours).
-- The admin loses nothing: saving, redacting and verifying already allow an admin on a rally someone else holds.
create or replace function public.vq_rehold(sid uuid)
 returns void language sql security definer set search_path to 'public'
as $function$
  update public.verifications set status = 'in_progress', claimed_by = auth.uid(), claimed_at = now()
  where session_id = sid and assigned_to = auth.uid() and status in ('pending', 'in_progress')
$function$;
revoke all on function public.vq_rehold(uuid) from public, anon, authenticated;
