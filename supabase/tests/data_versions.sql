-- Data versions tests (counters + get_data_versions()).
-- Plain SQL: run with `psql -v ON_ERROR_STOP=1 -f supabase/tests/data_versions.sql`.
--
-- How it works (for readers new to SQL tests):
--   * The whole file is one transaction that ends in ROLLBACK, so it leaves no data behind.
--     (Counters are not rolled back, but the test only compares before/after numbers.)
--   * `set local role anon` / `authenticated` is what Supabase's API does; `reset role` goes
--     back to the table owner, who is allowed to write rows directly.
--   * A wrong behaviour raises 'FAIL <case>', which stops the run (ON_ERROR_STOP).
--   * "Permission denied" cases use begin ... exception when insufficient_privilege.

begin;

create schema dvtest;
grant usage on schema dvtest to public;

create function dvtest.assert(p_label text, p_ok boolean) returns void
language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FAIL %', p_label; end if;
end $$;

-- Current counter of one table, as the website sees it (-1 if the table has no key).
create function dvtest.v(p_table text) returns bigint
language sql as $$
  select coalesce((public.get_data_versions() ->> p_table)::bigint, -1)
$$;

-- ======================================================================= anon + authenticated
-- Proves: both API roles can call it and get a key for every tracked table that exists.
do $$
declare
  r text;
  t text;
  j jsonb;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    j := public.get_data_versions();
    perform dvtest.assert(r || ': result is a json object', jsonb_typeof(j) = 'object');
    foreach t in array array['Events', 'Members', 'Attendance', 'BoardTeams', 'Items', 'ItemVariants'] loop
      if to_regclass(format('public.%I', t)) is not null then
        perform dvtest.assert(r || ': has key ' || t,
          j ? t and jsonb_typeof(j -> t) = 'number');
      else
        perform dvtest.assert(r || ': no key for missing table ' || t, not (j ? t));
        raise notice 'table % does not exist here, key check skipped', t;
      end if;
    end loop;
    reset role;
  end loop;
end $$;

-- ======================================================================= no direct access
-- Proves: the API roles cannot read or bump the counters themselves, and a role with no
-- explicit grant (i.e. plain PUBLIC) cannot call get_data_versions().
create role dvtest_nobody nologin;
grant usage on schema public to dvtest_nobody;

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    begin
      perform nextval('public.data_version_events');
      raise exception 'FAIL %: can call nextval on data_version_events', r;
    exception when insufficient_privilege then null; end;
    begin
      perform last_value from public.data_version_events;
      raise exception 'FAIL %: can read data_version_events', r;
    exception when insufficient_privilege then null; end;
    begin
      perform public.bump_data_version();
      raise exception 'FAIL %: can call bump_data_version', r;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;

  set local role dvtest_nobody;
  begin
    perform public.get_data_versions();
    raise exception 'FAIL public: can call get_data_versions without a grant';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

-- ======================================================================= Events changes
-- Proves: insert, update and delete on Events each raise the Events counter and leave the
-- Members counter alone; a multi-row insert raises it by exactly 1.
do $$
declare
  e0 bigint;
  m0 bigint;
  id1 bigint;
begin
  e0 := dvtest.v('Events');
  m0 := dvtest.v('Members');
  perform dvtest.assert('Events key exists', e0 >= 0);

  insert into public."Events" (name) values ('dvtest one') returning id into id1;
  perform dvtest.assert('insert raises Events by 1', dvtest.v('Events') = e0 + 1);
  perform dvtest.assert('insert leaves Members', dvtest.v('Members') = m0);

  update public."Events" set name = 'dvtest renamed' where id = id1;
  perform dvtest.assert('update raises Events by 1', dvtest.v('Events') = e0 + 2);
  perform dvtest.assert('update leaves Members', dvtest.v('Members') = m0);

  delete from public."Events" where id = id1;
  perform dvtest.assert('delete raises Events by 1', dvtest.v('Events') = e0 + 3);
  perform dvtest.assert('delete leaves Members', dvtest.v('Members') = m0);

  insert into public."Events" (name) select 'dvtest multi ' || g from generate_series(1, 5) g;
  perform dvtest.assert('multi-row insert raises Events by exactly 1', dvtest.v('Events') = e0 + 4);
  perform dvtest.assert('multi-row insert leaves Members', dvtest.v('Members') = m0);
end $$;

-- ======================================================================= Members changes
-- Proves: Members has its own counter that moves independently.
do $$
declare
  e0 bigint;
  m0 bigint;
begin
  e0 := dvtest.v('Events');
  m0 := dvtest.v('Members');
  insert into public."Members" (email, full_name, admin_level, deleted)
    values ('dvtest-member@ucsd.edu', 'DV Member', 'Member', false);
  perform dvtest.assert('Members insert raises Members by 1', dvtest.v('Members') = m0 + 1);
  perform dvtest.assert('Members insert leaves Events', dvtest.v('Events') = e0);
end $$;

-- ======================================================================= missing trigger
-- Proves: a table whose change trigger is disabled or gone has NO key, so the website stops
-- caching it instead of trusting a counter that would never move again.
do $$
begin
  perform dvtest.assert('Events key present before', public.get_data_versions() ? 'Events');

  alter table public."Events" disable trigger data_version_bump;
  perform dvtest.assert('disabled trigger: Events key gone',
    not (public.get_data_versions() ? 'Events'));
  perform dvtest.assert('disabled trigger: Members key stays', public.get_data_versions() ? 'Members');

  alter table public."Events" enable trigger data_version_bump;
  perform dvtest.assert('re-enabled trigger: Events key back', public.get_data_versions() ? 'Events');

  drop trigger data_version_bump on public."Events";
  perform dvtest.assert('dropped trigger: Events key gone',
    not (public.get_data_versions() ? 'Events'));
  -- (The ROLLBACK at the end brings the trigger back.)
end $$;

do $$ begin raise notice 'data_versions.sql: all checks passed'; end $$;

rollback;
