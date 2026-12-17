-- Restore Executive-only Events update + delete (undo Board edit access).
-- Board keeps select + insert (see 20261202225044_events_board_can_insert).

do $$
begin
  if to_regclass('public."Events"') is null then
    return;
  end if;

  if to_regprocedure('public.is_executive()') is null then
    raise exception 'public.is_executive() is missing.';
  end if;

  drop policy if exists events_update_board on public."Events";
  drop policy if exists events_update_exec on public."Events";
  create policy events_update_exec on public."Events"
    for update to authenticated
    using (public.is_executive())
    with check (public.is_executive());

  drop policy if exists events_delete_board on public."Events";
  drop policy if exists events_delete_exec on public."Events";
  create policy events_delete_exec on public."Events"
    for delete to authenticated
    using (public.is_executive());
end $$;

notify pgrst, 'reload schema';
