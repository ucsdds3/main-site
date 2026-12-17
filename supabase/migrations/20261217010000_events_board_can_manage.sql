-- Give Board the same Events write access as Executive (update + delete).
-- Board can already select and insert; this lets them edit events, add the planning-doc
-- link to internal_notes, and soft-delete. Confirm status is enforced in the
-- confirm-event-status Edge Function (updated separately to allow Board).
-- Revert: supabase/migrations/revert/20261217010000_events_board_can_manage.sql

do $$
begin
  if to_regclass('public."Events"') is null then
    raise notice 'events_board_can_manage skipped: Events table missing.';
    return;
  end if;

  if to_regprocedure('public.is_board_or_exec()') is null then
    raise exception 'public.is_board_or_exec() is missing; apply the sprints migration first.';
  end if;

  drop policy if exists events_update_exec on public."Events";
  drop policy if exists events_update_board on public."Events";
  create policy events_update_board on public."Events"
    for update to authenticated
    using (public.is_board_or_exec())
    with check (public.is_board_or_exec());

  drop policy if exists events_delete_exec on public."Events";
  drop policy if exists events_delete_board on public."Events";
  create policy events_delete_board on public."Events"
    for delete to authenticated
    using (public.is_board_or_exec());
end $$;

notify pgrst, 'reload schema';
