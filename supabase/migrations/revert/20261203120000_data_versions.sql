-- Undo 20261203120000_data_versions.sql: remove the triggers, the two functions and the
-- counters. Nothing else depends on them, and the site falls back to uncached reads.
-- Safe to run more than once.

do $$
declare
  t text;
begin
  foreach t in array array['Events', 'Members', 'Attendance', 'BoardTeams', 'Items', 'ItemVariants'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('drop trigger if exists data_version_bump on public.%I', t);
    end if;
  end loop;
end $$;

drop function if exists public.get_data_versions();
drop function if exists public.bump_data_version();

do $$
declare
  t text;
begin
  foreach t in array array['Events', 'Members', 'Attendance', 'BoardTeams', 'Items', 'ItemVariants'] loop
    execute format('drop sequence if exists public.%I', 'data_version_' || lower(t));
  end loop;
end $$;
