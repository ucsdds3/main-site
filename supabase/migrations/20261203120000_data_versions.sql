-- Data versions: a cheap "has anything changed?" signal so the website can cache reads.
--
-- Before: the site re-downloads events, members, shop items, etc. on every page view,
-- because it has no way to know whether the data changed since last time.
--
-- After: each cached table has its own counter (a Postgres SEQUENCE) that goes up by one
-- every time rows in that table are inserted, updated, deleted or the table is truncated.
-- One tiny function, get_data_versions(), returns all the counters at once, e.g.
--   {"Events": 12, "Members": 340, "Attendance": 2210, "BoardTeams": 3}
-- The site compares those numbers with the ones saved next to its cached copy and only
-- re-downloads a table whose number moved. A number of 0 means "never changed since this
-- migration ran".
--
-- Why a sequence and not a counter row: sequences never lock rows, so lots of simultaneous
-- writes (for example many check-ins at once) do not wait on each other. The cost is that a
-- write that is rolled back may still move the counter; that only causes one needless
-- re-download, which is harmless.
--
-- Tracked tables (each one only if it exists, so this works on any branch):
--   Events, Members, Attendance, BoardTeams, Items, ItemVariants.
-- The public views (PublicEvents, MemberLeaderboard, BoardMembers, ShopItems, ...) read these
-- tables, so their data changes exactly when these counters move.
--
-- Permissions: the trigger function is SECURITY DEFINER (runs with its owner's rights), so
-- the website's roles (anon / authenticated) need no rights on the sequences themselves and
-- cannot bump them by hand. They may only call get_data_versions().
--
-- Undo with supabase/migrations/revert/20261203120000_data_versions.sql.
-- Safe to run more than once.

-- One counter per tracked table that exists: data_version_<lower case table name>.
do $$
declare
  t text;
begin
  foreach t in array array['Events', 'Members', 'Attendance', 'BoardTeams', 'Items', 'ItemVariants'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('create sequence if not exists public.%I', 'data_version_' || lower(t));
      -- Supabase hands new sequences to the API roles by default; take that back.
      execute format('revoke all on sequence public.%I from public, anon, authenticated',
                     'data_version_' || lower(t));
    end if;
  end loop;
end $$;

-- Trigger function: move the counter of whichever table fired it.
create or replace function public.bump_data_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform nextval(format('public.%I', 'data_version_' || lower(tg_table_name)));
  return null;  -- the return value of an AFTER trigger is ignored
end $$;

-- Only triggers use this; nobody needs to call it directly.
revoke all on function public.bump_data_version() from public, anon, authenticated;

-- Fire once per statement (not per row), so inserting 500 rows still bumps the counter once.
do $$
declare
  t text;
begin
  foreach t in array array['Events', 'Members', 'Attendance', 'BoardTeams', 'Items', 'ItemVariants'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('drop trigger if exists data_version_bump on public.%I', t);
      execute format(
        'create trigger data_version_bump after insert or update or delete or truncate on public.%I '
        'for each statement execute function public.bump_data_version()', t);
    end if;
  end loop;
end $$;

-- The one function the website calls. Returns {"<Table name>": <counter>, ...} with a key for
-- every tracked table whose counter is really being kept up to date: the table exists, its
-- counter exists, AND its data_version_bump trigger is attached and enabled. If a later change
-- ever drops or disables that trigger (e.g. a table is recreated), the key disappears and the
-- website simply stops caching that table, instead of trusting a counter that never moves.
-- (pg_sequences.last_value is empty until a counter is first used, so that shows as 0.)
create or replace function public.get_data_versions()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(t.name, coalesce(s.last_value, 0)), '{}'::jsonb)
  from (values ('Events'), ('Members'), ('Attendance'), ('BoardTeams'), ('Items'), ('ItemVariants'))
         as t(name)
  join pg_sequences s
    on s.schemaname = 'public'
   and s.sequencename = 'data_version_' || lower(t.name)
  where exists (
    select 1
    from pg_trigger tr
    where tr.tgrelid = to_regclass(format('public.%I', t.name))
      and tr.tgname = 'data_version_bump'
      and tr.tgenabled <> 'D'
  );
$$;

revoke all on function public.get_data_versions() from public;
grant execute on function public.get_data_versions() to anon, authenticated;
