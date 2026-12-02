-- Points shop function tests (place_order, set_order_status and the item admin functions).
-- Plain SQL: run with `psql -v ON_ERROR_STOP=1 -f supabase/tests/shop_functions.sql`.
-- Table access rules are tested in items.sql and shop_tables.sql; this file re-checks them
-- only around real checkouts.
--
-- How it works (for readers new to SQL tests):
--   * The whole file is one transaction that ends in ROLLBACK, so it leaves no data behind.
--   * Fixtures (members, catalog) are created first, then each section calls the shop
--     functions "as" someone. `set local role authenticated` + a fake JWT email is exactly
--     what Supabase's API does for a signed-in user; `reset role` goes back to the owner.
--   * Every check calls shoptest.assert / shoptest.expect / shoptest.chk. A wrong behaviour
--     raises 'FAIL <case>: ...', which stops the run at the first problem (ON_ERROR_STOP).
--   * "Nothing changes on failure" is proved with shoptest.snap(): a one-line fingerprint of
--     every stock number, every member balance, the order tables and the Items rows. Take it
--     before a call that should fail and compare it afterwards.
--   * Expected "permission denied" cases use begin ... exception when insufficient_privilege.

begin;

-- ======================================================================= helpers
-- Throwaway schema with small helpers; vanishes at rollback.
create schema shoptest;
grant usage on schema shoptest to public;

create table shoptest.ids (name text primary key, id bigint);
grant all on shoptest.ids to public;

create function shoptest.id(p_name text) returns bigint
language sql stable as $$ select id from shoptest.ids where name = p_name $$;

create procedure shoptest.put(p_name text, p_id bigint)
language sql as $$
  insert into shoptest.ids values (p_name, p_id)
  on conflict (name) do update set id = excluded.id
$$;

-- Pretend to be a signed-in user (null email = signed out). Lasts until end of transaction.
create procedure shoptest.as_(p_email text)
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_email is null then '' else json_build_object('email', p_email)::text end, true);
end $$;

create function shoptest.assert(p_label text, p_ok boolean) returns void
language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FAIL %', p_label; end if;
end $$;

-- Check a function result's "status" field. Returns the result so callers can look closer.
create function shoptest.expect(p_label text, p_got jsonb, p_want text) returns jsonb
language plpgsql as $$
begin
  if p_got ->> 'status' is distinct from p_want then
    raise exception 'FAIL %: % expected, got %', p_label, p_want, p_got;
  end if;
  return p_got;
end $$;

-- Owner-level peeks (SECURITY DEFINER so they ignore RLS whichever role is active).
create function shoptest.member_id(p_email text) returns bigint
language sql stable security definer set search_path = public as
$$ select id from public."Members" where email = p_email $$;

create function shoptest.points(p_email text) returns integer
language sql stable security definer set search_path = public as
$$ select points from public."Members" where email = p_email $$;

create function shoptest.experience(p_email text) returns integer
language sql stable security definer set search_path = public as
$$ select experience from public."Members" where email = p_email $$;

create function shoptest.stock(p_variant text) returns integer
language sql stable security definer set search_path = public as
$$ select stock from public."ItemVariants" where id = shoptest.id(p_variant) $$;

-- Fingerprint of everything a failed call must not change.
create function shoptest.snap() returns text
language sql stable security definer set search_path = public as
$$ select format('stock=%s | points=%s | orders=%s | lines=%s | variants=%s | items=%s',
     (select string_agg(v.id || ':' || v.stock, ',' order by v.id) from public."ItemVariants" v),
     (select string_agg(m.id || ':' || coalesce(m.points::text, 'null'), ',' order by m.id) from public."Members" m),
     (select count(*) from public."ShopOrders"),
     (select count(*) from public."ShopOrderItems"),
     (select md5(coalesce(string_agg(v::text, '|' order by v.id), '')) from public."ItemVariants" v),
     (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from public."Items" i)) $$;

-- Expect a status AND no change to anything since p_before (a shoptest.snap() value).
create function shoptest.chk(p_label text, p_got jsonb, p_want text, p_before text) returns jsonb
language plpgsql as $$
begin
  perform shoptest.expect(p_label, p_got, p_want);
  if shoptest.snap() is distinct from p_before then
    raise exception 'FAIL %: a failed call changed data', p_label;
  end if;
  return p_got;
end $$;

-- Expect an "invalid" result for one field, with nothing changed.
create function shoptest.bad(p_label text, p_got jsonb, p_field text, p_before text) returns void
language plpgsql as $$
begin
  perform shoptest.chk(p_label, p_got, 'invalid', p_before);
  if p_got ->> 'field' is distinct from p_field then
    raise exception 'FAIL %: field % expected, got %', p_label, p_field, p_got;
  end if;
end $$;

-- One cart line as JSON. qty / cost are JSON text so tests can pass '1.5', '"2"', 'true', 'null'.
create function shoptest.line(p_variant bigint, p_qty text, p_cost text) returns jsonb
language sql immutable as
$$ select ('{"variant_id": ' || p_variant || ', "quantity": ' || p_qty || ', "unit_cost": ' || p_cost || '}')::jsonb $$;

create function shoptest.arr(variadic p_items jsonb[]) returns jsonb
language sql immutable as $$ select to_jsonb(p_items) $$;

create function shoptest.order_status(p_order text) returns text
language sql stable security definer set search_path = public as
$$ select status from public."ShopOrders" where id = shoptest.id(p_order) $$;

create function shoptest.pickup_code(p_order text) returns text
language sql stable security definer set search_path = public as
$$ select pickup_code from public."ShopOrders" where id = shoptest.id(p_order) $$;

-- ======================================================================= fixtures
-- Members (inserted as owner). In the real database `points` may be empty (null) for old
-- rows, so the "no balance" case needs the column to allow null; this change is rolled back.
alter table public."Members" alter column points drop not null;
insert into public."Members" (email, full_name, admin_level, points, experience, deleted) values
  ('shoptest-exec@ucsd.edu',    'ST Exec',    'Executive', 0,    0,  false),
  ('shoptest-board@ucsd.edu',   'ST Board',   'Board',     0,    0,  false),
  ('shoptest-member@ucsd.edu',  'ST Member',  'Member',    1000, 50, false),
  ('shoptest-other@ucsd.edu',   'ST Other',   'Member',    1000, 10, false),
  ('shoptest-poor@ucsd.edu',    'ST Poor',    'Member',    5,    0,  false),
  ('shoptest-exact@ucsd.edu',   'ST Exact',   'Member',    30,   0,  false),
  ('shoptest-nobal@ucsd.edu',   'ST NoBal',   'Member',    null, 0,  false),
  ('shoptest-deleted@ucsd.edu', 'ST Deleted', 'Member',    1000, 0,  true);

-- ======================================================================= catalog
-- Builds a catalog with create_item (also proves its happy path); items start inactive.
set local role authenticated;
call shoptest.as_('shoptest-exec@ucsd.edu');
do $$
declare
  r jsonb;
  s text;
begin
  -- Hoodie: blank slug and blurb are filled / emptied, text is trimmed.
  r := shoptest.expect('create_item hoodie',
    public.create_item('  shoptest hoodie  ', '  ', 'A warm hoodie', '  ', 'hoodies', ' Navy ', 50, null, 1,
      '[{"size_label":"S","stock":5},{"size_label":" M ","stock":5}]'::jsonb), 'ok');
  perform shoptest.assert('create_item auto slug', r ->> 'slug' = 'shoptest-hoodie');
  call shoptest.put('hoodie', (r ->> 'item_id')::bigint);
  perform shoptest.assert('create_item returns 2 variants', jsonb_array_length(r -> 'variants') = 2);
  perform shoptest.assert('create_item variants in input order, trimmed',
    r #>> '{variants,0,size_label}' = 'S' and r #>> '{variants,1,size_label}' = 'M');
  call shoptest.put('hoS', (r #>> '{variants,0,variant_id}')::bigint);
  call shoptest.put('hoM', (r #>> '{variants,1,variant_id}')::bigint);
  perform shoptest.assert('create_item inserts inactive',
    (select not active from public."Items" where id = shoptest.id('hoodie')));
  perform shoptest.assert('create_item stored trimmed name/color, null blurb',
    (select name = 'shoptest hoodie' and color = 'Navy' and blurb is null and category = 'hoodies'
            and description = 'A warm hoodie' and image_path is null and sort_order = 1
            and points_cost = 50
     from public."Items" where id = shoptest.id('hoodie')));
  perform shoptest.assert('create_item variant rows',
    (select count(*) = 2 and bool_and(stock = 5)
     from public."ItemVariants" where item_id = shoptest.id('hoodie')));
  perform shoptest.assert('variant sort_order is 1-based position',
    (select sort_order from public."ItemVariants" where id = shoptest.id('hoS')) = 1
    and (select sort_order from public."ItemVariants" where id = shoptest.id('hoM')) = 2);
  perform shoptest.assert('variant label trimmed',
    (select size_label from public."ItemVariants" where id = shoptest.id('hoM')) = 'M');

  -- Cap: a single "One size", no colour, explicit slug, image and a 140-character blurb.
  r := shoptest.expect('create_item cap',
    public.create_item('shoptest cap', 'shoptest-cap', null, repeat('b', 140), 'hats', null, 40,
      ' caps/cap.png ', null, '[{"size_label":"One size","stock":3}]'::jsonb), 'ok');
  perform shoptest.assert('create_item keeps explicit slug', r ->> 'slug' = 'shoptest-cap');
  call shoptest.put('cap', (r ->> 'item_id')::bigint);
  call shoptest.put('capOne', (r #>> '{variants,0,variant_id}')::bigint);
  perform shoptest.assert('create_item image trimmed, sort_order defaults to 0, no colour',
    (select image_path = 'caps/cap.png' and sort_order = 0 and color is null and length(blurb) = 140
     from public."Items" where id = shoptest.id('cap')));

  -- Tee: three sizes to show the order of the returned variants follows the input.
  r := shoptest.expect('create_item tee',
    public.create_item('shoptest tee', 'shoptest-tee', null, null, 'tees', 'White', 30, null, 2,
      '[{"size_label":"L","stock":3},{"size_label":"S","stock":3},{"size_label":"M","stock":0}]'::jsonb), 'ok');
  call shoptest.put('tee', (r ->> 'item_id')::bigint);
  perform shoptest.assert('tee variants returned in input order',
    r #>> '{variants,0,size_label}' = 'L' and r #>> '{variants,1,size_label}' = 'S'
    and r #>> '{variants,2,size_label}' = 'M');
  call shoptest.put('teeL', (r #>> '{variants,0,variant_id}')::bigint);
  call shoptest.put('teeS', (r #>> '{variants,1,variant_id}')::bigint);
  call shoptest.put('teeM', (r #>> '{variants,2,variant_id}')::bigint);
  perform shoptest.assert('tee sort_order follows input position',
    (select string_agg(size_label, ',' order by sort_order) from public."ItemVariants"
     where item_id = shoptest.id('tee')) = 'L,S,M');

  -- Draft item: never switched on.
  r := shoptest.expect('create_item draft',
    public.create_item('shoptest draft', 'shoptest-draft', null, null, 'tees', null, 10, null, null,
      '[{"size_label":"S","stock":5}]'::jsonb), 'ok');
  call shoptest.put('draft', (r ->> 'item_id')::bigint);
  call shoptest.put('draftV', (r #>> '{variants,0,variant_id}')::bigint);

  -- Item that will be archived (active + deleted) for the "unavailable" case.
  r := shoptest.expect('create_item archived',
    public.create_item('shoptest archived', 'shoptest-archived', null, null, 'tees', null, 10, null, null,
      '[{"size_label":"S","stock":5}]'::jsonb), 'ok');
  call shoptest.put('arch', (r ->> 'item_id')::bigint);
  call shoptest.put('archV', (r #>> '{variants,0,variant_id}')::bigint);

  -- Bulk item with 20 one-unit sizes (the biggest cart place_order accepts).
  r := shoptest.expect('create_item bulk',
    public.create_item('shoptest bulk', 'shoptest-bulk', null, null, 'accessories', null, 1, null, null,
      (select jsonb_agg(jsonb_build_object('size_label', 's' || n, 'stock', 1) order by n)
       from generate_series(1, 20) n)), 'ok');
  call shoptest.put('bulk', (r ->> 'item_id')::bigint);

  -- A second hoodie whose name makes the same auto slug: it gets a different one.
  r := shoptest.expect('create_item colliding auto slug',
    public.create_item('shoptest-hoodie', '', null, null, 'hoodies', 'Grey', 50, null, null,
      '[{"size_label":"S","stock":1}]'::jsonb), 'ok');
  perform shoptest.assert('colliding auto slug is made unique', r ->> 'slug' <> 'shoptest-hoodie');
  call shoptest.put('hoodieGrey', (r ->> 'item_id')::bigint);

  -- Activate the ones that should be for sale.
  perform shoptest.expect('activate hoodie', public.set_item_active(shoptest.id('hoodie'), true), 'ok');
  perform shoptest.expect('activate cap', public.set_item_active(shoptest.id('cap'), true), 'ok');
  perform shoptest.expect('activate tee', public.set_item_active(shoptest.id('tee'), true), 'ok');
  perform shoptest.expect('activate arch', public.set_item_active(shoptest.id('arch'), true), 'ok');
  perform shoptest.expect('activate bulk', public.set_item_active(shoptest.id('bulk'), true), 'ok');
  perform shoptest.assert('activate persisted',
    (select active from public."Items" where id = shoptest.id('hoodie')));
  perform shoptest.assert('draft stays inactive',
    (select not active from public."Items" where id = shoptest.id('draft')));
end $$;
reset role;
update public."Items" set deleted = true where id = shoptest.id('arch');

-- ======================================================================= place_order: errors
-- Proves: each place_order status code, in check order, and that a failure changes nothing.
set local role authenticated;

-- not_authenticated: signed out.
call shoptest.as_(null);
do $$ begin
  perform shoptest.expect('place_order signed out',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '40'))), 'not_authenticated');
  -- ...and the sign-in check comes before the cart check.
  perform shoptest.expect('place_order signed out, bad cart', public.place_order(null), 'not_authenticated');
end $$;

call shoptest.as_('shoptest-member@ucsd.edu');
do $$
declare
  s text := shoptest.snap();
  one jsonb := shoptest.line(shoptest.id('capOne'), '1', '40');
  big jsonb;
begin
  -- invalid: the cart itself is malformed.
  perform shoptest.bad('lines null', public.place_order(null), 'lines', s);
  perform shoptest.bad('lines not an array', public.place_order('{"a":1}'::jsonb), 'lines', s);
  perform shoptest.bad('lines a string', public.place_order('"abc"'::jsonb), 'lines', s);
  perform shoptest.bad('lines empty', public.place_order('[]'::jsonb), 'lines', s);
  select jsonb_agg(one) into big from generate_series(1, 21);
  perform shoptest.bad('lines 21 elements', public.place_order(big), 'lines', s);
  perform shoptest.bad('line is a number', public.place_order('[1]'::jsonb), 'lines', s);
  perform shoptest.bad('line is a string', public.place_order('["x"]'::jsonb), 'lines', s);
  perform shoptest.bad('line is null', public.place_order('[null]'::jsonb), 'lines', s);
  perform shoptest.bad('line is an array', public.place_order('[[1]]'::jsonb), 'lines', s);
  perform shoptest.bad('quantity 0',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '0', '40'))), 'lines', s);
  perform shoptest.bad('quantity 11',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '11', '40'))), 'lines', s);
  perform shoptest.bad('quantity 1.5',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1.5', '40'))), 'lines', s);
  perform shoptest.bad('quantity "2" (a string)',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '"2"', '40'))), 'lines', s);
  perform shoptest.bad('quantity true',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), 'true', '40'))), 'lines', s);
  perform shoptest.bad('quantity null',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), 'null', '40'))), 'lines', s);
  perform shoptest.bad('quantity -1',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '-1', '40'))), 'lines', s);
  perform shoptest.bad('quantity missing',
    public.place_order(format('[{"variant_id": %s, "unit_cost": 40}]', shoptest.id('capOne'))::jsonb), 'lines', s);
  perform shoptest.bad('unit_cost -1',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '-1'))), 'lines', s);
  perform shoptest.bad('unit_cost 1.5',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '1.5'))), 'lines', s);
  perform shoptest.bad('unit_cost "40" (a string)',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '"40"'))), 'lines', s);
  perform shoptest.bad('unit_cost null',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', 'null'))), 'lines', s);
  perform shoptest.bad('unit_cost missing',
    public.place_order(format('[{"variant_id": %s, "quantity": 1}]', shoptest.id('capOne'))::jsonb), 'lines', s);
  perform shoptest.bad('variant_id 0',
    public.place_order(shoptest.arr(shoptest.line(0, '1', '40'))), 'lines', s);
  perform shoptest.bad('variant_id negative',
    public.place_order(shoptest.arr(shoptest.line(-5, '1', '40'))), 'lines', s);
  perform shoptest.bad('variant_id a string',
    public.place_order(format('[{"variant_id": "%s", "quantity": 1, "unit_cost": 40}]', shoptest.id('capOne'))::jsonb), 'lines', s);
  perform shoptest.bad('variant_id 1.5',
    public.place_order('[{"variant_id": 1.5, "quantity": 1, "unit_cost": 40}]'::jsonb), 'lines', s);
  perform shoptest.bad('variant_id null',
    public.place_order('[{"variant_id": null, "quantity": 1, "unit_cost": 40}]'::jsonb), 'lines', s);
  perform shoptest.bad('variant_id missing',
    public.place_order('[{"quantity": 1, "unit_cost": 40}]'::jsonb), 'lines', s);
  perform shoptest.bad('duplicate variant',
    public.place_order(shoptest.arr(one, one)), 'lines', s);
  -- A bad line anywhere makes the whole cart invalid (even after a good one).
  perform shoptest.bad('good line then bad line',
    public.place_order(shoptest.arr(one, shoptest.line(shoptest.id('hoS'), '0', '50'))), 'lines', s);
end $$;

-- member_not_found: signed in with an email that is not a member, and a deleted member.
call shoptest.as_('shoptest-ghost@ucsd.edu');
do $$
declare s text := shoptest.snap();
begin
  perform shoptest.chk('member_not_found unknown email',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '40'))), 'member_not_found', s);
end $$;
call shoptest.as_('shoptest-deleted@ucsd.edu');
do $$
declare s text := shoptest.snap();
begin
  perform shoptest.chk('member_not_found deleted member',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '40'))), 'member_not_found', s);
  -- Cart validation still comes before the member lookup.
  perform shoptest.bad('invalid cart before member lookup', public.place_order('[]'::jsonb), 'lines', s);
end $$;

call shoptest.as_('shoptest-member@ucsd.edu');
do $$
declare
  s text := shoptest.snap();
  r jsonb;
begin
  -- unavailable: inactive item, archived item, variant that does not exist.
  r := shoptest.chk('unavailable inactive item',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('draftV'), '1', '10'))), 'unavailable', s);
  perform shoptest.assert('unavailable names the variant', (r ->> 'variant_id')::bigint = shoptest.id('draftV'));
  r := shoptest.chk('unavailable deleted item',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('archV'), '1', '10'))), 'unavailable', s);
  perform shoptest.assert('unavailable names the archived variant', (r ->> 'variant_id')::bigint = shoptest.id('archV'));
  r := shoptest.chk('unavailable missing variant',
    public.place_order(shoptest.arr(shoptest.line(999999999, '1', '10'))), 'unavailable', s);
  perform shoptest.assert('unavailable names the missing variant', (r ->> 'variant_id')::bigint = 999999999);
  -- A good first line is not bought when the second line is unavailable.
  perform shoptest.chk('unavailable second line',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('hoS'), '1', '50'),
                                    shoptest.line(shoptest.id('draftV'), '1', '10'))), 'unavailable', s);

  -- price_changed: the member saw an old price. Reports the current one.
  r := shoptest.chk('price_changed',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('hoS'), '1', '49'))), 'price_changed', s);
  perform shoptest.assert('price_changed reports current price and variant',
    (r ->> 'unit_cost')::int = 50 and (r ->> 'variant_id')::bigint = shoptest.id('hoS'));
  r := shoptest.chk('price_changed higher',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('hoS'), '1', '51'))), 'price_changed', s);

  -- out_of_stock: reports the current stock.
  r := shoptest.chk('out_of_stock',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '4', '40'))), 'out_of_stock', s);
  perform shoptest.assert('out_of_stock reports stock and variant',
    (r ->> 'stock')::int = 3 and (r ->> 'variant_id')::bigint = shoptest.id('capOne'));
  r := shoptest.chk('out_of_stock zero stock',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('teeM'), '1', '30'))), 'out_of_stock', s);
  perform shoptest.assert('out_of_stock reports 0', (r ->> 'stock')::int = 0);

  -- All or nothing: the first line (hoodie S) is fine, the second is out of stock; the
  -- hoodie's stock must be untouched, and no order or points change.
  r := shoptest.chk('out_of_stock second line leaves first untouched',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('hoS'), '2', '50'),
                                    shoptest.line(shoptest.id('capOne'), '4', '40'))), 'out_of_stock', s);
  perform shoptest.assert('first line stock untouched', shoptest.stock('hoS') = 5);
  perform shoptest.assert('points untouched', shoptest.points('shoptest-member@ucsd.edu') = 1000);

  -- Lines are checked lowest variant id first, whatever order the cart lists them in.
  r := shoptest.chk('lowest variant id is reported first',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '4', '40'),
                                    shoptest.line(shoptest.id('hoS'), '1', '49'))), 'price_changed', s);
  perform shoptest.assert('price_changed names the lower variant', (r ->> 'variant_id')::bigint = shoptest.id('hoS'));

end $$;

call shoptest.as_('shoptest-poor@ucsd.edu');
do $$
declare
  s text := shoptest.snap();
  r jsonb;
begin
  r := shoptest.chk('insufficient_points',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '40'))), 'insufficient_points', s);
  perform shoptest.assert('insufficient_points reports balance and total',
    (r ->> 'points')::int = 5 and (r ->> 'total')::int = 40);
  r := shoptest.chk('insufficient_points sums all lines',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '40'),
                                    shoptest.line(shoptest.id('hoS'), '2', '50'))), 'insufficient_points', s);
  perform shoptest.assert('total is the sum over all lines', (r ->> 'total')::int = 140);
end $$;

-- A member with no balance at all (null) can buy nothing.
call shoptest.as_('shoptest-nobal@ucsd.edu');
do $$
declare
  s text := shoptest.snap();
  r jsonb;
begin
  r := shoptest.chk('insufficient_points with null balance',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '40'))), 'insufficient_points', s);
  perform shoptest.assert('null balance reported as null', r -> 'points' = 'null'::jsonb);
  perform shoptest.assert('null balance still null', shoptest.points('shoptest-nobal@ucsd.edu') is null);
end $$;

-- ======================================================================= place_order: happy path
-- Proves: a 2-line cart deducts the total, decrements each variant, writes one order and two
-- copied lines, returns a pickup code and the new balance, and leaves experience alone.
call shoptest.as_('shoptest-member@ucsd.edu');
do $$
declare
  r jsonb;
  oid bigint;
begin
  r := shoptest.expect('place_order 2 lines',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('capOne'), '1', '40'),
                                    shoptest.line(shoptest.id('hoS'), '2', '50'))), 'ok');
  oid := (r ->> 'order_id')::bigint;
  call shoptest.put('order1', oid);
  perform shoptest.assert('returned total_points', (r ->> 'total_points')::int = 140);
  perform shoptest.assert('returned balance', (r ->> 'points')::int = 860);
  perform shoptest.assert('returned pickup_code format', r ->> 'pickup_code' ~ '^[0-9A-F]{12}$');
  perform shoptest.assert('points deducted by the total', shoptest.points('shoptest-member@ucsd.edu') = 860);
  perform shoptest.assert('experience unchanged', shoptest.experience('shoptest-member@ucsd.edu') = 50);
  perform shoptest.assert('hoodie stock decremented by quantity', shoptest.stock('hoS') = 3);
  perform shoptest.assert('cap stock decremented', shoptest.stock('capOne') = 2);
  perform shoptest.assert('other variants untouched', shoptest.stock('hoM') = 5 and shoptest.stock('teeS') = 3);
  perform shoptest.assert('one order written',
    (select count(*) from public."ShopOrders" where member_id = shoptest.member_id('shoptest-member@ucsd.edu')) = 1);
  perform shoptest.assert('order row correct',
    (select status = 'new' and total_points = 140 and pickup_code = r ->> 'pickup_code'
            and status_changed_at is null and status_changed_by is null and picked_up_at is null
            and receipt_emailed_at is null and ready_emailed_at is null
     from public."ShopOrders" where id = oid));
  perform shoptest.assert('two lines written',
    (select count(*) from public."ShopOrderItems" where order_id = oid) = 2);
  perform shoptest.assert('hoodie line copied name, colour, size, price',
    exists (select 1 from public."ShopOrderItems"
            where order_id = oid and variant_id = shoptest.id('hoS') and item_id = shoptest.id('hoodie')
              and item_name = 'shoptest hoodie' and item_color = 'Navy' and size_label = 'S'
              and quantity = 2 and unit_cost = 50 and line_points = 100));
  perform shoptest.assert('cap line copied name, null colour, size',
    exists (select 1 from public."ShopOrderItems"
            where order_id = oid and variant_id = shoptest.id('capOne') and item_id = shoptest.id('cap')
              and item_name = 'shoptest cap' and item_color is null and size_label = 'One size'
              and quantity = 1 and unit_cost = 40 and line_points = 40));
end $$;

-- A member can read their own order and lines through the API role, nobody else's.
do $$ begin
  perform shoptest.assert('member sees own order and 2 lines',
    (select count(*) from public."ShopOrders") = 1 and (select count(*) from public."ShopOrderItems") = 2);
end $$;
call shoptest.as_('shoptest-other@ucsd.edu');
do $$ begin
  perform shoptest.assert('other member does not see it',
    (select count(*) from public."ShopOrders") = 0 and (select count(*) from public."ShopOrderItems") = 0);
end $$;

-- Exactly enough points and exactly the last unit both succeed (boundaries).
call shoptest.as_('shoptest-exact@ucsd.edu');
do $$
declare r jsonb;
begin
  r := shoptest.expect('exact balance',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('teeS'), '1', '30'))), 'ok');
  perform shoptest.assert('balance now 0', (r ->> 'points')::int = 0 and shoptest.points('shoptest-exact@ucsd.edu') = 0);
  perform shoptest.assert('stock decremented', shoptest.stock('teeS') = 2);
  perform shoptest.assert('codes differ between orders',
    (r ->> 'pickup_code') <> shoptest.pickup_code('order1'));
end $$;

-- 20 lines is the biggest cart allowed.
call shoptest.as_('shoptest-other@ucsd.edu');
do $$
declare r jsonb;
begin
  r := shoptest.expect('20 line cart',
    public.place_order((select jsonb_agg(shoptest.line(v.id, '1', '1') order by v.id)
                        from public."ItemVariants" v where v.item_id = shoptest.id('bulk'))), 'ok');
  perform shoptest.assert('20 line cart total', (r ->> 'total_points')::int = 20 and shoptest.points('shoptest-other@ucsd.edu') = 980);
  perform shoptest.assert('20 lines written',
    (select count(*) from public."ShopOrderItems" where order_id = (r ->> 'order_id')::bigint) = 20);
  perform shoptest.assert('bulk stock all 0',
    (select bool_and(stock = 0) from public."ItemVariants" where item_id = shoptest.id('bulk')));
end $$;
reset role;

-- ======================================================================= signed out / anon
-- Proves: signed-out API users get not_authenticated from every function, and the anon role
-- cannot even execute them.
set local role authenticated;
call shoptest.as_(null);
do $$
declare s text := shoptest.snap();
begin
  perform shoptest.chk('set_order_status signed out', public.set_order_status(shoptest.id('order1'), 'ready', 'new'), 'not_authenticated', s);
  perform shoptest.chk('create_item signed out',
    public.create_item('x', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":1}]'::jsonb), 'not_authenticated', s);
  perform shoptest.chk('update_item signed out',
    public.update_item(shoptest.id('hoodie'), 'x', 'x', null, null, 'tees', null, null, null), 'not_authenticated', s);
  perform shoptest.chk('set_item_price signed out', public.set_item_price(shoptest.id('hoodie'), 1), 'not_authenticated', s);
  perform shoptest.chk('set_item_active signed out', public.set_item_active(shoptest.id('hoodie'), false), 'not_authenticated', s);
  perform shoptest.chk('add_item_size signed out', public.add_item_size(shoptest.id('hoodie'), 'XL', 1), 'not_authenticated', s);
  perform shoptest.chk('set_variant_stock signed out', public.set_variant_stock(shoptest.id('hoS'), 1, 3), 'not_authenticated', s);
end $$;
reset role;

set local role anon;
call shoptest.as_(null);
do $$ begin
  begin
    perform public.place_order('[]'::jsonb);
    raise exception 'FAIL anon: can call place_order';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_order_status(1, 'ready', 'new');
    raise exception 'FAIL anon: can call set_order_status';
  exception when insufficient_privilege then null; end;
  begin
    perform public.create_item('x', null, null, null, 'tees', null, 1, null, null, '[]'::jsonb);
    raise exception 'FAIL anon: can call create_item';
  exception when insufficient_privilege then null; end;
  begin
    perform public.update_item(1, 'x', 'x', null, null, 'tees', null, null, null);
    raise exception 'FAIL anon: can call update_item';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_item_price(1, 1);
    raise exception 'FAIL anon: can call set_item_price';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_item_active(1, true);
    raise exception 'FAIL anon: can call set_item_active';
  exception when insufficient_privilege then null; end;
  begin
    perform public.add_item_size(1, 'S', 1);
    raise exception 'FAIL anon: can call add_item_size';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_variant_stock(1, 1, 1);
    raise exception 'FAIL anon: can call set_variant_stock';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ======================================================================= set_order_status
-- Proves: Board/Exec can move an order in any direction, the expected-status guard, the
-- invalid codes, who may call it, and that points and stock are never touched.
set local role authenticated;
call shoptest.as_('shoptest-member@ucsd.edu');
do $$
declare s text := shoptest.snap();
begin
  perform shoptest.chk('plain member forbidden', public.set_order_status(shoptest.id('order1'), 'ready', 'new'), 'forbidden', s);
  -- forbidden comes before invalid
  perform shoptest.chk('plain member forbidden before invalid', public.set_order_status(shoptest.id('order1'), 'nope', 'new'), 'forbidden', s);
  perform shoptest.assert('order still new', shoptest.order_status('order1') = 'new');
end $$;

call shoptest.as_('shoptest-board@ucsd.edu');
do $$
declare
  s text := shoptest.snap();
  o bigint := shoptest.id('order1');
  r jsonb;
  t timestamptz;
begin
  -- invalid
  perform shoptest.bad('status unknown', public.set_order_status(o, 'cancelled', 'new'), 'status', s);
  perform shoptest.bad('status null', public.set_order_status(o, null, 'new'), 'status', s);
  perform shoptest.bad('status wrong case', public.set_order_status(o, 'Ready', 'new'), 'status', s);
  perform shoptest.bad('expected_status unknown', public.set_order_status(o, 'ready', 'bogus'), 'expected_status', s);
  perform shoptest.bad('expected_status null', public.set_order_status(o, 'ready', null), 'expected_status', s);
  -- invalid comes before not_found
  perform shoptest.bad('invalid before not_found', public.set_order_status(0, 'bogus', 'new'), 'status', s);
  perform shoptest.chk('not_found', public.set_order_status(0, 'ready', 'new'), 'not_found', s);
  perform shoptest.chk('not_found huge id', public.set_order_status(999999999, 'ready', 'new'), 'not_found', s);

  -- status_changed: the screen was stale. Nothing changes.
  r := shoptest.chk('status_changed', public.set_order_status(o, 'ready', 'ready'), 'status_changed', s);
  perform shoptest.assert('status_changed reports current status', r ->> 'order_status' = 'new');
  perform shoptest.assert('status_changed leaves order alone', shoptest.order_status('order1') = 'new');

  -- forward: new -> ready
  r := shoptest.expect('new to ready', public.set_order_status(o, 'ready', 'new'), 'ok');
  perform shoptest.assert('ok reports new status', r ->> 'order_status' = 'ready');
  perform shoptest.assert('ready recorded with who and when',
    (select status = 'ready' and status_changed_at is not null and picked_up_at is null
            and status_changed_by = shoptest.member_id('shoptest-board@ucsd.edu')
     from public."ShopOrders" where id = o));

  -- forward: ready -> picked_up sets picked_up_at (table rule)
  perform shoptest.expect('ready to picked_up', public.set_order_status(o, 'picked_up', 'ready'), 'ok');
  perform shoptest.assert('picked_up sets picked_up_at',
    (select status = 'picked_up' and picked_up_at is not null from public."ShopOrders" where id = o));
  -- a stale form that still thinks it is "ready" is refused
  r := shoptest.chk('stale expected after picked_up', public.set_order_status(o, 'new', 'ready'), 'status_changed', shoptest.snap());
  perform shoptest.assert('stale form told the real status', r ->> 'order_status' = 'picked_up');
end $$;

-- Exec can move it too, and backwards.
call shoptest.as_('shoptest-exec@ucsd.edu');
do $$
declare
  o bigint := shoptest.id('order1');
  s text := shoptest.snap();
  t timestamptz;
  x_before text;
  c_before text;
begin
  -- backward: picked_up -> ready clears picked_up_at
  perform shoptest.expect('picked_up back to ready', public.set_order_status(o, 'ready', 'picked_up'), 'ok');
  perform shoptest.assert('backward clears picked_up_at and records exec',
    (select status = 'ready' and picked_up_at is null
            and status_changed_by = shoptest.member_id('shoptest-exec@ucsd.edu')
     from public."ShopOrders" where id = o));
  perform shoptest.expect('ready to picked_up again', public.set_order_status(o, 'picked_up', 'ready'), 'ok');
  -- backward all the way: picked_up -> new
  perform shoptest.expect('picked_up back to new', public.set_order_status(o, 'new', 'picked_up'), 'ok');
  perform shoptest.assert('new again, picked_up_at cleared',
    (select status = 'new' and picked_up_at is null from public."ShopOrders" where id = o));
  -- skipping ahead: new -> picked_up directly
  perform shoptest.expect('new straight to picked_up', public.set_order_status(o, 'picked_up', 'new'), 'ok');
  perform shoptest.expect('picked_up to ready', public.set_order_status(o, 'ready', 'picked_up'), 'ok');
  perform shoptest.expect('ready back to new', public.set_order_status(o, 'new', 'ready'), 'ok');

  -- same status: ok, nothing written (status_changed_at stays put)
  -- (now() never changes inside one transaction, so compare the row's xmin = the id of the
  -- transaction that last wrote it, and ctid = its physical spot: an UPDATE changes both.)
  select status_changed_at into t from public."ShopOrders" where id = o;
  perform shoptest.assert('moves recorded a time', t is not null);
  select xmin::text, ctid::text into x_before, c_before from public."ShopOrders" where id = o;
  perform shoptest.expect('same status is ok', public.set_order_status(o, 'new', 'new'), 'ok');
  perform shoptest.assert('same status writes nothing',
    (select xmin::text = x_before and ctid::text = c_before and status_changed_at = t
     from public."ShopOrders" where id = o));

  -- Through all of that, no points or stock moved.
  perform shoptest.assert('status moves never touch points or stock', shoptest.snap() = s);
end $$;
reset role;

-- ======================================================================= Board: orders yes, items no
-- Proves: Board may call set_order_status (done above) but every item function is forbidden.
set local role authenticated;
call shoptest.as_('shoptest-board@ucsd.edu');
do $$
declare s text := shoptest.snap();
begin
  perform shoptest.chk('board create_item',
    public.create_item('shoptest board item', null, null, null, 'tees', null, 1, null, null,
      '[{"size_label":"S","stock":1}]'::jsonb), 'forbidden', s);
  perform shoptest.chk('board update_item',
    public.update_item(shoptest.id('hoodie'), 'x', 'shoptest-hoodie', null, null, 'tees', null, null, null), 'forbidden', s);
  perform shoptest.chk('board set_item_price', public.set_item_price(shoptest.id('hoodie'), 1), 'forbidden', s);
  perform shoptest.chk('board set_item_active', public.set_item_active(shoptest.id('hoodie'), false), 'forbidden', s);
  perform shoptest.chk('board add_item_size', public.add_item_size(shoptest.id('hoodie'), 'XL', 1), 'forbidden', s);
  perform shoptest.chk('board set_variant_stock', public.set_variant_stock(shoptest.id('hoS'), 1, 3), 'forbidden', s);
end $$;
call shoptest.as_('shoptest-member@ucsd.edu');
do $$
declare s text := shoptest.snap();
begin
  perform shoptest.chk('member create_item',
    public.create_item('shoptest member item', null, null, null, 'tees', null, 1, null, null,
      '[{"size_label":"S","stock":1}]'::jsonb), 'forbidden', s);
  perform shoptest.chk('member update_item',
    public.update_item(shoptest.id('hoodie'), 'x', 'shoptest-hoodie', null, null, 'tees', null, null, null), 'forbidden', s);
  perform shoptest.chk('member set_item_price', public.set_item_price(shoptest.id('hoodie'), 1), 'forbidden', s);
  perform shoptest.chk('member set_item_active', public.set_item_active(shoptest.id('hoodie'), false), 'forbidden', s);
  perform shoptest.chk('member add_item_size', public.add_item_size(shoptest.id('hoodie'), 'XL', 1), 'forbidden', s);
  perform shoptest.chk('member set_variant_stock', public.set_variant_stock(shoptest.id('hoS'), 1, 3), 'forbidden', s);
end $$;

-- ======================================================================= create_item: errors
set local role authenticated;
call shoptest.as_('shoptest-exec@ucsd.edu');
do $$
declare
  s text := shoptest.snap();
  ok_sizes jsonb := '[{"size_label":"S","stock":1}]'::jsonb;
  r jsonb;
begin
  -- name
  perform shoptest.bad('create name null', public.create_item(null, null, null, null, 'tees', null, 1, null, null, ok_sizes), 'name', s);
  perform shoptest.bad('create name blank', public.create_item('   ', null, null, null, 'tees', null, 1, null, null, ok_sizes), 'name', s);
  perform shoptest.bad('create name 121 chars', public.create_item(repeat('n', 121), null, null, null, 'tees', null, 1, null, null, ok_sizes), 'name', s);
  -- slug
  perform shoptest.bad('create slug uppercase', public.create_item('n', 'Bad', null, null, 'tees', null, 1, null, null, ok_sizes), 'slug', s);
  perform shoptest.bad('create slug with space', public.create_item('n', 'bad slug', null, null, 'tees', null, 1, null, null, ok_sizes), 'slug', s);
  perform shoptest.bad('create slug trailing dash', public.create_item('n', 'bad-', null, null, 'tees', null, 1, null, null, ok_sizes), 'slug', s);
  perform shoptest.bad('create slug double dash', public.create_item('n', 'bad--slug', null, null, 'tees', null, 1, null, null, ok_sizes), 'slug', s);
  perform shoptest.bad('create slug 81 chars', public.create_item('n', repeat('a', 81), null, null, 'tees', null, 1, null, null, ok_sizes), 'slug', s);
  -- blurb
  perform shoptest.bad('create blurb 141 chars', public.create_item('n', null, null, repeat('b', 141), 'tees', null, 1, null, null, ok_sizes), 'blurb', s);
  -- category (required)
  perform shoptest.bad('create category null', public.create_item('n', null, null, null, null, null, 1, null, null, ok_sizes), 'category', s);
  perform shoptest.bad('create category unknown', public.create_item('n', null, null, null, 'shoes', null, 1, null, null, ok_sizes), 'category', s);
  perform shoptest.bad('create category wrong case', public.create_item('n', null, null, null, 'Tees', null, 1, null, null, ok_sizes), 'category', s);
  -- colour
  perform shoptest.bad('create color 41 chars', public.create_item('n', null, null, null, 'tees', repeat('c', 41), 1, null, null, ok_sizes), 'color', s);
  -- points_cost
  perform shoptest.bad('create points_cost null', public.create_item('n', null, null, null, 'tees', null, null, null, null, ok_sizes), 'points_cost', s);
  perform shoptest.bad('create points_cost negative', public.create_item('n', null, null, null, 'tees', null, -1, null, null, ok_sizes), 'points_cost', s);
  -- sizes
  perform shoptest.bad('create sizes null', public.create_item('n', null, null, null, 'tees', null, 1, null, null, null), 'sizes', s);
  perform shoptest.bad('create sizes not an array', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '{"size_label":"S","stock":1}'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes empty', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes 31 entries',
    public.create_item('n', null, null, null, 'tees', null, 1, null, null,
      (select jsonb_agg(jsonb_build_object('size_label', 's' || n, 'stock', 1)) from generate_series(1, 31) n)), 'sizes', s);
  perform shoptest.bad('create sizes element not an object', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '["S"]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes label missing', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"stock":1}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes label a number', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":5,"stock":1}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes label null', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":null,"stock":1}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes label empty', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"","stock":1}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes label blank', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"   ","stock":1}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes label 21 chars',
    public.create_item('n', null, null, null, 'tees', null, 1, null, null, jsonb_build_array(jsonb_build_object('size_label', repeat('x', 21), 'stock', 1))), 'sizes', s);
  perform shoptest.bad('create sizes stock missing', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S"}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes stock null', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":null}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes stock negative', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":-1}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes stock 1.5', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":1.5}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes stock a string', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":"3"}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes stock true', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":true}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes duplicate label', public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":1},{"size_label":"S","stock":2}]'::jsonb), 'sizes', s);
  perform shoptest.bad('create sizes duplicate ignoring case and spaces',
    public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":1},{"size_label":" s ","stock":2}]'::jsonb), 'sizes', s);
  -- A bad second size means the item and its good first size are not created either.
  perform shoptest.bad('create sizes second bad, nothing created',
    public.create_item('n', null, null, null, 'tees', null, 1, null, null, '[{"size_label":"S","stock":1},{"size_label":"","stock":2}]'::jsonb), 'sizes', s);

  -- slug_taken
  perform shoptest.chk('create slug_taken', public.create_item('n', 'shoptest-hoodie', null, null, 'tees', null, 1, null, null, ok_sizes), 'slug_taken', s);
  -- zero cost and zero stock are allowed
  r := shoptest.expect('create free item with 0 stock',
    public.create_item('shoptest free', null, null, null, 'accessories', null, 0, null, null, '[{"size_label":"One size","stock":0}]'::jsonb), 'ok');
  call shoptest.put('free', (r ->> 'item_id')::bigint);
end $$;

-- ======================================================================= non-slug unique clashes
-- create_item / update_item answer slug_taken ONLY for a clash on the slug's unique index.
-- Any other unique clash must come out as a real error (not be mislabelled as slug_taken).
-- To get such a clash we add a temporary unique index on Items(name); the whole test is
-- rolled back at the end, so the index disappears too. Names are unique to this test.
reset role;
create unique index shoptest_items_name_key on public."Items" (name);
set local role authenticated;
call shoptest.as_('shoptest-exec@ucsd.edu');
do $$
declare
  r jsonb;
  other bigint;
  got_state text;
  got_constraint text;
  c text;
begin
  r := shoptest.expect('uniq setup: first item',
    public.create_item('shoptest uniq alpha', 'shoptest-uniq-alpha', null, null, 'tees', null, 1, null, null,
      '[{"size_label":"S","stock":1}]'::jsonb), 'ok');
  r := shoptest.expect('uniq setup: second item',
    public.create_item('shoptest uniq beta', 'shoptest-uniq-beta', null, null, 'tees', null, 1, null, null,
      '[{"size_label":"S","stock":1}]'::jsonb), 'ok');
  other := (r ->> 'item_id')::bigint;

  -- create_item: same name, different slug -> must raise unique_violation on the name index.
  begin
    r := public.create_item('shoptest uniq alpha', 'shoptest-uniq-gamma', null, null, 'tees', null, 1, null, null,
      '[{"size_label":"S","stock":1}]'::jsonb);
    raise exception 'FAIL create_item name clash: no error raised, got %', r;
  exception when unique_violation then
    get stacked diagnostics c = constraint_name;
    perform shoptest.assert('create_item name clash is not slug_taken, names the name index',
      c = 'shoptest_items_name_key');
  end;

  -- update_item: rename the beta item to alpha's name (slug unchanged) -> same rule.
  begin
    r := public.update_item(other, 'shoptest uniq alpha', 'shoptest-uniq-beta', null, null, 'tees', null, null, null);
    raise exception 'FAIL update_item name clash: no error raised, got %', r;
  exception when unique_violation then
    get stacked diagnostics c = constraint_name;
    perform shoptest.assert('update_item name clash is not slug_taken, names the name index',
      c = 'shoptest_items_name_key');
  end;
end $$;
reset role;
drop index public.shoptest_items_name_key;
set local role authenticated;
call shoptest.as_('shoptest-exec@ucsd.edu');

-- ======================================================================= update_item
-- Proves: details change, price/active/stock do not; slug required; not_found; slug_taken.
do $$
declare
  s text := shoptest.snap();
  h bigint := shoptest.id('hoodie');
  r jsonb;
  before_price integer;
  before_active boolean;
  before_stock text;
begin
  perform shoptest.bad('update name blank', public.update_item(h, ' ', 'shoptest-hoodie', null, null, 'hoodies', null, null, null), 'name', s);
  perform shoptest.bad('update name 121', public.update_item(h, repeat('n', 121), 'shoptest-hoodie', null, null, 'hoodies', null, null, null), 'name', s);
  perform shoptest.bad('update slug null (required)', public.update_item(h, 'n', null, null, null, 'hoodies', null, null, null), 'slug', s);
  perform shoptest.bad('update slug blank (required)', public.update_item(h, 'n', '  ', null, null, 'hoodies', null, null, null), 'slug', s);
  perform shoptest.bad('update slug malformed', public.update_item(h, 'n', 'Bad Slug', null, null, 'hoodies', null, null, null), 'slug', s);
  perform shoptest.bad('update slug 81', public.update_item(h, 'n', repeat('a', 81), null, null, 'hoodies', null, null, null), 'slug', s);
  perform shoptest.bad('update blurb 141', public.update_item(h, 'n', 'shoptest-hoodie', null, repeat('b', 141), 'hoodies', null, null, null), 'blurb', s);
  perform shoptest.bad('update category null', public.update_item(h, 'n', 'shoptest-hoodie', null, null, null, null, null, null), 'category', s);
  perform shoptest.bad('update category unknown', public.update_item(h, 'n', 'shoptest-hoodie', null, null, 'shoes', null, null, null), 'category', s);
  perform shoptest.bad('update color 41', public.update_item(h, 'n', 'shoptest-hoodie', null, null, 'hoodies', repeat('c', 41), null, null), 'color', s);
  perform shoptest.chk('update not_found', public.update_item(999999999, 'n', 'shoptest-nf', null, null, 'hoodies', null, null, null), 'not_found', s);
  -- invalid comes before not_found
  perform shoptest.bad('update invalid before not_found', public.update_item(999999999, '', 'shoptest-nf', null, null, 'hoodies', null, null, null), 'name', s);
  perform shoptest.chk('update slug_taken (another item)', public.update_item(h, 'n', 'shoptest-cap', null, null, 'hoodies', null, null, null), 'slug_taken', s);

  select points_cost, active into before_price, before_active from public."Items" where id = h;
  select string_agg(id || ':' || stock, ',' order by id) into before_stock from public."ItemVariants" where item_id = h;

  r := shoptest.expect('update_item ok',
    public.update_item(h, '  shoptest hoodie v2  ', 'shoptest-hoodie', 'New text', ' Warm and soft ', 'hoodies', ' Grey ', ' hoodie/v2.png ', 7), 'ok');
  perform shoptest.assert('update_item changed details (own slug is fine)',
    (select name = 'shoptest hoodie v2' and slug = 'shoptest-hoodie' and description = 'New text'
            and blurb = 'Warm and soft' and category = 'hoodies' and color = 'Grey'
            and image_path = 'hoodie/v2.png' and sort_order = 7
     from public."Items" where id = h));
  perform shoptest.assert('update_item left price and active alone',
    (select points_cost = before_price and active = before_active from public."Items" where id = h));
  perform shoptest.assert('update_item left stock alone',
    (select string_agg(id || ':' || stock, ',' order by id) from public."ItemVariants" where item_id = h) = before_stock);
  perform shoptest.assert('placed order keeps the old copied name',
    (select item_name = 'shoptest hoodie' and item_color = 'Navy'
     from public."ShopOrderItems" where order_id = shoptest.id('order1') and variant_id = shoptest.id('hoS')));

  -- Blank blurb/colour/image become null; null sort order becomes 0; slug can change.
  perform shoptest.expect('update_item clears optional fields',
    public.update_item(h, 'shoptest hoodie v2', 'shoptest-hoodie-v2', null, '  ', 'hoodies', '', '', null), 'ok');
  perform shoptest.assert('optional fields cleared',
    (select blurb is null and color is null and image_path is null and sort_order = 0 and slug = 'shoptest-hoodie-v2'
            and description is null
     from public."Items" where id = h));
  perform shoptest.expect('update_item slug back',
    public.update_item(h, 'shoptest hoodie v2', 'shoptest-hoodie', null, null, 'hoodies', 'Navy', null, 1), 'ok');
  -- Archived items can still be edited (their rows are just hidden).
  perform shoptest.expect('update_item on an archived item',
    public.update_item(shoptest.id('arch'), 'shoptest archived', 'shoptest-archived', null, null, 'tees', null, null, null), 'ok');
end $$;

-- ======================================================================= set_item_price
do $$
declare
  s text := shoptest.snap();
  h bigint := shoptest.id('hoodie');
begin
  perform shoptest.bad('price null', public.set_item_price(h, null), 'points_cost', s);
  perform shoptest.bad('price negative', public.set_item_price(h, -1), 'points_cost', s);
  perform shoptest.chk('price not_found', public.set_item_price(999999999, 10), 'not_found', s);
  -- invalid comes before not_found
  perform shoptest.bad('price invalid before not_found', public.set_item_price(999999999, -1), 'points_cost', s);

  perform shoptest.expect('price ok', public.set_item_price(h, 60), 'ok');
  perform shoptest.assert('price persisted', (select points_cost = 60 from public."Items" where id = h));
  -- A member who still has the old price in their cart is told (price_changed).
  call shoptest.as_('shoptest-member@ucsd.edu');
  perform shoptest.expect('old price now rejected',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('hoM'), '1', '50'))), 'price_changed');
  call shoptest.as_('shoptest-exec@ucsd.edu');
  perform shoptest.expect('price 0 is allowed', public.set_item_price(h, 0), 'ok');
  perform shoptest.expect('price back', public.set_item_price(h, 50), 'ok');
  perform shoptest.assert('price restored', (select points_cost = 50 from public."Items" where id = h));
end $$;

-- ======================================================================= set_item_active
-- Rows the API cannot create: an item without a category, one without sizes, and a deleted
-- one that also has no category. Inserted as owner for this test only.
reset role;
do $$
declare
  no_cat bigint;
  no_sizes bigint;
  del_nocat bigint;
begin
  insert into public."Items" (name, slug, points_cost, active) values ('shoptest nocat', 'shoptest-nocat', 5, false)
    returning id into no_cat;
  insert into public."ItemVariants" (item_id, size_label, stock) values (no_cat, 'S', 1);
  insert into public."Items" (name, slug, points_cost, active, category) values ('shoptest nosizes', 'shoptest-nosizes', 5, false, 'tees')
    returning id into no_sizes;
  insert into public."Items" (name, slug, points_cost, active, deleted) values ('shoptest delnocat', 'shoptest-delnocat', 5, false, true)
    returning id into del_nocat;
  call shoptest.put('nocat', no_cat);
  call shoptest.put('nosizes', no_sizes);
  call shoptest.put('delnocat', del_nocat);
end $$;
set local role authenticated;
call shoptest.as_('shoptest-exec@ucsd.edu');

do $$
declare
  s text := shoptest.snap();
  no_cat bigint := shoptest.id('nocat');
  no_sizes bigint := shoptest.id('nosizes');
  del_nocat bigint := shoptest.id('delnocat');
begin

  perform shoptest.bad('active null', public.set_item_active(shoptest.id('hoodie'), null), 'active', s);
  perform shoptest.chk('active not_found', public.set_item_active(999999999, true), 'not_found', s);
  perform shoptest.bad('active invalid before not_found', public.set_item_active(999999999, null), 'active', s);
  perform shoptest.chk('activate archived', public.set_item_active(shoptest.id('arch'), true), 'archived', s);
  perform shoptest.chk('archived checked before category', public.set_item_active(del_nocat, true), 'archived', s);
  perform shoptest.chk('activate without category', public.set_item_active(no_cat, true), 'no_category', s);
  perform shoptest.chk('activate without sizes', public.set_item_active(no_sizes, true), 'no_sizes', s);

  -- Deactivating is always allowed: normal item, archived item, item without sizes, already inactive.
  perform shoptest.expect('deactivate draft (already off)', public.set_item_active(shoptest.id('draft'), false), 'ok');
  perform shoptest.expect('deactivate archived item', public.set_item_active(shoptest.id('arch'), false), 'ok');
  perform shoptest.expect('deactivate item without sizes', public.set_item_active(no_sizes, false), 'ok');
  perform shoptest.expect('deactivate item without category', public.set_item_active(no_cat, false), 'ok');

  -- activate then deactivate a normal item
  perform shoptest.expect('activate draft', public.set_item_active(shoptest.id('draft'), true), 'ok');
  perform shoptest.assert('draft active', (select active from public."Items" where id = shoptest.id('draft')));
  -- ...and a member can then buy it
  call shoptest.as_('shoptest-other@ucsd.edu');
  perform shoptest.expect('buy the just-activated draft',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('draftV'), '1', '10'))), 'ok');
  call shoptest.as_('shoptest-exec@ucsd.edu');
  perform shoptest.expect('deactivate draft', public.set_item_active(shoptest.id('draft'), false), 'ok');
  perform shoptest.assert('draft inactive', (select not active from public."Items" where id = shoptest.id('draft')));
  call shoptest.as_('shoptest-other@ucsd.edu');
  perform shoptest.expect('inactive again means unavailable',
    public.place_order(shoptest.arr(shoptest.line(shoptest.id('draftV'), '1', '10'))), 'unavailable');
  call shoptest.as_('shoptest-exec@ucsd.edu');
end $$;

-- ======================================================================= add_item_size
do $$
declare
  s text := shoptest.snap();
  h bigint := shoptest.id('hoodie');
  r jsonb;
  v bigint;
begin
  perform shoptest.bad('size label null', public.add_item_size(h, null, 1), 'size_label', s);
  perform shoptest.bad('size label empty', public.add_item_size(h, '', 1), 'size_label', s);
  perform shoptest.bad('size label blank', public.add_item_size(h, '   ', 1), 'size_label', s);
  perform shoptest.bad('size label 21 chars', public.add_item_size(h, repeat('x', 21), 1), 'size_label', s);
  perform shoptest.bad('size stock null', public.add_item_size(h, 'XL', null), 'stock', s);
  perform shoptest.bad('size stock negative', public.add_item_size(h, 'XL', -1), 'stock', s);
  perform shoptest.chk('size item not_found', public.add_item_size(999999999, 'XL', 1), 'not_found', s);
  perform shoptest.bad('size invalid before not_found', public.add_item_size(999999999, '', 1), 'size_label', s);
  perform shoptest.chk('duplicate_size same label', public.add_item_size(h, 'S', 1), 'duplicate_size', s);
  perform shoptest.chk('duplicate_size ignoring case', public.add_item_size(h, 's', 1), 'duplicate_size', s);
  perform shoptest.chk('duplicate_size ignoring spaces and case', public.add_item_size(h, ' m ', 1), 'duplicate_size', s);

  -- ok: goes after the current highest sort_order (hoodie has 1 and 2).
  r := shoptest.expect('add_item_size XL', public.add_item_size(h, ' XL ', 4), 'ok');
  v := (r ->> 'variant_id')::bigint;
  call shoptest.put('hoXL', v);
  perform shoptest.assert('new size row',
    (select item_id = h and size_label = 'XL' and stock = 4 and sort_order = 3
     from public."ItemVariants" where id = v));
  r := shoptest.expect('add_item_size second', public.add_item_size(h, 'XXL', 0), 'ok');
  perform shoptest.assert('sort_order keeps counting',
    (select sort_order = 4 and stock = 0 from public."ItemVariants" where id = (r ->> 'variant_id')::bigint));
  -- the same label may exist on a different item
  perform shoptest.expect('same label on another item', public.add_item_size(shoptest.id('tee'), 'XL', 1), 'ok');
  -- an item without any size starts at sort_order 1
  r := shoptest.expect('add first size', public.add_item_size(shoptest.id('nosizes'), 'One size', 2), 'ok');
  perform shoptest.assert('first size has sort_order 1',
    (select sort_order = 1 from public."ItemVariants" where id = (r ->> 'variant_id')::bigint));
  -- the new size can be bought once the item is active
  perform shoptest.expect('activate item that got a size', public.set_item_active(shoptest.id('nosizes'), true), 'ok');
  call shoptest.as_('shoptest-other@ucsd.edu');
  perform shoptest.expect('buy the new size',
    public.place_order(shoptest.arr(shoptest.line(v, '2', '50'))), 'ok');
  perform shoptest.assert('new size stock used', shoptest.stock('hoXL') = 2);
  call shoptest.as_('shoptest-exec@ucsd.edu');
end $$;

-- ======================================================================= set_variant_stock
do $$
declare
  s text := shoptest.snap();
  v bigint := shoptest.id('hoS');
  r jsonb;
  cur integer := shoptest.stock('hoS');
begin
  perform shoptest.assert('hoodie S stock is 3 after the order', cur = 3);
  perform shoptest.bad('stock null', public.set_variant_stock(v, null, cur), 'stock', s);
  perform shoptest.bad('stock negative', public.set_variant_stock(v, -1, cur), 'stock', s);
  perform shoptest.bad('expected_stock null', public.set_variant_stock(v, 5, null), 'expected_stock', s);
  perform shoptest.bad('expected_stock negative', public.set_variant_stock(v, 5, -1), 'expected_stock', s);
  perform shoptest.chk('variant not_found', public.set_variant_stock(999999999, 5, 3), 'not_found', s);
  perform shoptest.bad('stock invalid before not_found', public.set_variant_stock(999999999, -1, 3), 'stock', s);

  -- stale form: it thinks stock is 5 (what it was before the checkout took 2).
  r := shoptest.chk('stock_changed', public.set_variant_stock(v, 20, 5), 'stock_changed', s);
  perform shoptest.assert('stock_changed reports the current stock', (r ->> 'stock')::int = 3);
  perform shoptest.assert('stock unchanged', shoptest.stock('hoS') = 3);

  r := shoptest.expect('set_variant_stock ok', public.set_variant_stock(v, 20, 3), 'ok');
  perform shoptest.assert('ok reports the new stock', (r ->> 'stock')::int = 20);
  perform shoptest.assert('stock updated', shoptest.stock('hoS') = 20);
  -- the same stale form again is now refused
  r := shoptest.chk('second stale submit', public.set_variant_stock(v, 99, 3), 'stock_changed', shoptest.snap());
  perform shoptest.assert('stale form told 20', (r ->> 'stock')::int = 20);
  -- same value is fine; zero is fine
  perform shoptest.expect('same value ok', public.set_variant_stock(v, 20, 20), 'ok');
  perform shoptest.expect('set to 0', public.set_variant_stock(v, 0, 20), 'ok');
  perform shoptest.assert('stock is 0', shoptest.stock('hoS') = 0);
  -- sold out now means out_of_stock at checkout
  call shoptest.as_('shoptest-other@ucsd.edu');
  r := shoptest.expect('sold out size',
    public.place_order(shoptest.arr(shoptest.line(v, '1', '50'))), 'out_of_stock');
  perform shoptest.assert('sold out reports 0', (r ->> 'stock')::int = 0);
  call shoptest.as_('shoptest-exec@ucsd.edu');
  perform shoptest.expect('restock', public.set_variant_stock(v, 5, 0), 'ok');
end $$;
reset role;

-- ======================================================================= revoked from public
-- Proves: authenticated can execute every function, anon cannot, and all are security definer.
do $$
declare
  f text;
begin
  foreach f in array array[
    'place_order(jsonb)', 'set_order_status(bigint,text,text)',
    'create_item(text,text,text,text,text,text,integer,text,integer,jsonb)',
    'update_item(bigint,text,text,text,text,text,text,text,integer)',
    'set_item_price(bigint,integer)', 'set_item_active(bigint,boolean)',
    'add_item_size(bigint,text,integer)', 'set_variant_stock(bigint,integer,integer)'
  ] loop
    perform shoptest.assert('authenticated can execute ' || f,
      has_function_privilege('authenticated', 'public.' || f, 'execute'));
    perform shoptest.assert('anon cannot execute ' || f,
      not has_function_privilege('anon', 'public.' || f, 'execute'));
    perform shoptest.assert('every function is security definer ' || f,
      (select p.prosecdef from pg_proc p where p.oid = ('public.' || f)::regprocedure));
  end loop;
end $$;

do $$ begin raise notice 'shop_functions.sql: all checks passed'; end $$;

rollback;
