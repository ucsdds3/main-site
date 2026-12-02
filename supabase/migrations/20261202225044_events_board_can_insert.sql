-- Allow Board (not only Executive) to create Events rows.
-- Edit / delete / Confirm status remain Executive-only.
-- Revert: supabase/migrations/revert/20261202225000_events_board_can_insert.sql

do $$
begin
  if to_regclass('public."Events"') is null then
    raise notice 'events_board_can_insert skipped: Events table missing.';
    return;
  end if;

  if to_regprocedure('public.is_board_or_exec()') is null then
    raise exception 'public.is_board_or_exec() is missing; apply the sprints migration first.';
  end if;

  -- Replace Exec-only insert with Board+Exec insert. Keep the old name if present so
  -- environments that never applied lock_down still no-op cleanly after drop.
  drop policy if exists events_insert_exec on public."Events";
  drop policy if exists events_insert_board on public."Events";

  create policy events_insert_board on public."Events"
    for insert to authenticated
    with check (public.is_board_or_exec());
end $$;

notify pgrst, 'reload schema';
