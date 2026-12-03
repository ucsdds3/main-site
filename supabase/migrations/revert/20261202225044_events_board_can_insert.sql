-- Restore Executive-only Events insert (undo Board create access).

do $$
begin
  if to_regclass('public."Events"') is null then
    return;
  end if;

  if to_regprocedure('public.is_executive()') is null then
    raise exception 'public.is_executive() is missing.';
  end if;

  drop policy if exists events_insert_board on public."Events";
  drop policy if exists events_insert_exec on public."Events";

  create policy events_insert_exec on public."Events"
    for insert to authenticated
    with check (public.is_executive());
end $$;

notify pgrst, 'reload schema';
