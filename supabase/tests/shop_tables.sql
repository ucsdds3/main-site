-- Shop tables tests (item sizes/stock, orders, order lines, ShopItems columns).
-- Plain SQL: run with `psql -v ON_ERROR_STOP=1 -f supabase/tests/shop_tables.sql`.
--
-- Same approach as items.sql: one transaction ending in ROLLBACK; `set local role` + a fake
-- login email to act as someone; 'FAIL <case>' on the first wrong behaviour. Rows are set up
-- directly as the table owner, because the functions that normally write them come in the
-- next migration.

begin;

-- ======================================================================= helpers
create schema tabletest;
grant usage on schema tabletest to public;

create table tabletest.ids (name text primary key, id bigint);
grant all on tabletest.ids to public;

create function tabletest.id(p_name text) returns bigint
language sql stable as $$ select id from tabletest.ids where name = p_name $$;

create procedure tabletest.as_(p_email text)
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_email is null then '' else json_build_object('email', p_email)::text end, true);
end $$;

create function tabletest.assert(p_label text, p_ok boolean) returns void
language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FAIL %', p_label; end if;
end $$;

-- ======================================================================= fixtures
insert into public."Members" (email, full_name, admin_level, points, experience, deleted) values
  ('tabletest-exec@ucsd.edu',   'TT Exec',   'Executive', 0,   0,  false),
  ('tabletest-board@ucsd.edu',  'TT Board',  'Board',     0,   0,  false),
  ('tabletest-member@ucsd.edu', 'TT Member', 'Member',    500, 50, false),
  ('tabletest-other@ucsd.edu',  'TT Other',  'Member',    500, 10, false);

do $$
declare
  live bigint;
  draft bigint;
  archived bigint;
  v bigint;
  o bigint;
begin
  insert into public."Items" (name, price, points_cost, active, category, color, blurb)
    values ('Tabletest tee', 12.50, 50, true, 'tees', 'Navy', 'Soft cotton tee')
    returning id into live;
  insert into public."Items" (name, price, points_cost, active, category, color, blurb)
    values ('Tabletest draft', 12.50, 50, false, 'hats', 'Black', 'Not on sale yet')
    returning id into draft;
  -- Archived: switched on but deleted. Its sizes must stay hidden too.
  insert into public."Items" (name, price, points_cost, active, deleted, category)
    values ('Tabletest archived', 12.50, 50, true, true, 'hoodies')
    returning id into archived;
  insert into tabletest.ids values ('live', live), ('draft', draft), ('archived', archived);

  insert into public."ItemVariants" (item_id, size_label, stock, sort_order)
    values (live, 'S', 5, 1) returning id into v;
  insert into tabletest.ids values ('teeS', v);
  insert into public."ItemVariants" (item_id, size_label, stock, sort_order)
    values (live, 'M', 5, 2) returning id into v;
  insert into tabletest.ids values ('teeM', v);
  insert into public."ItemVariants" (item_id, size_label, stock) values (draft, 'One size', 3) returning id into v;
  insert into tabletest.ids values ('draftV', v);
  insert into public."ItemVariants" (item_id, size_label, stock) values (archived, 'L', 3) returning id into v;
  insert into tabletest.ids values ('archivedV', v);

  -- Two orders written directly (as place_order will later), one per member.
  insert into public."ShopOrders" (member_id, status, total_points, pickup_code)
    select m.id, 'new', 100, 'AAAAAAAAAAAA' from public."Members" m where m.email = 'tabletest-member@ucsd.edu'
    returning id into o;
  insert into tabletest.ids values ('ordMember', o);
  insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, item_color, size_label,
      quantity, unit_cost, line_points)
    values (o, live, tabletest.id('teeS'), 'Tabletest tee', 'Navy', 'S', 2, 50, 100) returning id into v;
  insert into tabletest.ids values ('lineMember', v);

  insert into public."ShopOrders" (member_id, status, total_points, pickup_code)
    select m.id, 'new', 50, 'BBBBBBBBBBBB' from public."Members" m where m.email = 'tabletest-other@ucsd.edu'
    returning id into o;
  insert into tabletest.ids values ('ordOther', o);
  insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, item_color, size_label,
      quantity, unit_cost, line_points)
    values (o, live, tabletest.id('teeM'), 'Tabletest tee', 'Navy', 'M', 1, 50, 50) returning id into v;
  insert into tabletest.ids values ('lineOther', v);
end $$;

-- ======================================================================= table rules
-- Proves: the CHECK and UNIQUE rules reject bad rows, even when written as the owner.
do $$
declare
  member bigint := (select id from public."Members" where email = 'tabletest-member@ucsd.edu');
  live bigint := tabletest.id('live');
  s bigint := tabletest.id('teeS');
  o bigint := tabletest.id('ordMember');
begin
  -- ItemVariants
  begin
    insert into public."ItemVariants" (item_id, size_label, stock) values (live, 'XL', -1);
    raise exception 'FAIL rules: negative stock accepted';
  exception when check_violation then null; end;
  begin
    update public."ItemVariants" set stock = -1 where id = s;
    raise exception 'FAIL rules: stock updated to negative';
  exception when check_violation then null; end;
  begin
    insert into public."ItemVariants" (item_id, size_label) values (live, ' XL');
    raise exception 'FAIL rules: untrimmed size_label (leading space) accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ItemVariants" (item_id, size_label) values (live, 'XL ');
    raise exception 'FAIL rules: untrimmed size_label (trailing space) accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ItemVariants" (item_id, size_label) values (live, '');
    raise exception 'FAIL rules: empty size_label accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ItemVariants" (item_id, size_label) values (live, repeat('x', 21));
    raise exception 'FAIL rules: 21-char size_label accepted';
  exception when check_violation then null; end;
  insert into public."ItemVariants" (item_id, size_label) values (live, repeat('x', 20));  -- 20 is fine
  begin
    insert into public."ItemVariants" (item_id, size_label) values (live, 's');
    raise exception 'FAIL rules: size label differing only in case accepted';
  exception when unique_violation then null; end;
  -- the same label on a different item is fine
  insert into public."ItemVariants" (item_id, size_label) values (tabletest.id('draft'), 'S');

  -- ShopOrders
  begin
    insert into public."ShopOrders" (member_id, status, total_points, pickup_code)
    values (member, 'cancelled', 0, 'CCCCCCCCCCCC');
    raise exception 'FAIL rules: bad order status accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrders" (member_id, status, total_points, pickup_code)
    values (member, 'new', -1, 'CCCCCCCCCCCC');
    raise exception 'FAIL rules: negative total_points accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrders" (member_id, status, total_points, pickup_code)
    values (member, 'picked_up', 0, 'CCCCCCCCCCCC');
    raise exception 'FAIL rules: picked_up without picked_up_at accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrders" (member_id, status, total_points, pickup_code, picked_up_at)
    values (member, 'ready', 0, 'CCCCCCCCCCCC', now());
    raise exception 'FAIL rules: picked_up_at on a non-picked_up order accepted';
  exception when check_violation then null; end;
  insert into public."ShopOrders" (member_id, status, total_points, pickup_code, picked_up_at)
    values (member, 'picked_up', 0, 'CCCCCCCCCCCC', now());  -- the valid combination
  begin
    insert into public."ShopOrders" (member_id, total_points, pickup_code) values (member, 0, 'abcdefabcdef');
    raise exception 'FAIL rules: lower-case pickup_code accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrders" (member_id, total_points, pickup_code) values (member, 0, 'AAAAAAAAAAA');
    raise exception 'FAIL rules: 11-char pickup_code accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrders" (member_id, total_points, pickup_code) values (member, 0, 'GGGGGGGGGGGG');
    raise exception 'FAIL rules: non-hex pickup_code accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrders" (member_id, total_points, pickup_code) values (member, 0, 'AAAAAAAAAAAA');
    raise exception 'FAIL rules: duplicate pickup_code accepted';
  exception when unique_violation then null; end;

  -- ShopOrderItems
  begin
    insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, size_label, quantity, unit_cost, line_points)
    values (o, live, tabletest.id('teeM'), 'x', 'M', 2, 50, 99);
    raise exception 'FAIL rules: line_points <> unit_cost * quantity accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, size_label, quantity, unit_cost, line_points)
    values (o, live, tabletest.id('teeM'), 'x', 'M', 0, 50, 0);
    raise exception 'FAIL rules: quantity 0 accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, size_label, quantity, unit_cost, line_points)
    values (o, live, tabletest.id('teeM'), 'x', 'M', 11, 50, 550);
    raise exception 'FAIL rules: quantity 11 accepted';
  exception when check_violation then null; end;
  begin
    insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, size_label, quantity, unit_cost, line_points)
    values (o, live, s, 'x', 'S', 1, 50, 50);
    raise exception 'FAIL rules: same variant twice in one order accepted';
  exception when unique_violation then null; end;
  insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, size_label, quantity, unit_cost, line_points)
    values (o, live, tabletest.id('teeM'), 'x', 'M', 10, 50, 500);  -- quantity 10 is fine

  -- Items: category, color, blurb
  begin
    insert into public."Items" (name, category) values ('Tabletest bad category', 'shoes');
    raise exception 'FAIL rules: unknown category accepted';
  exception when check_violation then null; end;
  begin
    insert into public."Items" (name, color) values ('Tabletest bad color', repeat('c', 41));
    raise exception 'FAIL rules: 41-char color accepted';
  exception when check_violation then null; end;
  begin
    insert into public."Items" (name, color) values ('Tabletest blank color', '   ');
    raise exception 'FAIL rules: blank color accepted';
  exception when check_violation then null; end;
  begin
    insert into public."Items" (name, blurb) values ('Tabletest bad blurb', repeat('b', 141));
    raise exception 'FAIL rules: 141-char blurb accepted';
  exception when check_violation then null; end;
  insert into public."Items" (name, color, blurb) values ('Tabletest ok limits', repeat('c', 40), repeat('b', 140));
end $$;

-- ======================================================================= catalog: signed out
-- Proves: signed-out visitors browse the sizes of live items only, see no orders or lines, and
-- cannot write.
set local role anon;
call tabletest.as_(null);
do $$
declare
  n int;
begin
  select count(*) into n from public."ItemVariants"
    where id in (tabletest.id('teeS'), tabletest.id('teeM'), tabletest.id('draftV'), tabletest.id('archivedV'));
  perform tabletest.assert('anon: only the sizes of the live item', n = 2
    and not exists (select 1 from public."ItemVariants"
                    where id in (tabletest.id('draftV'), tabletest.id('archivedV'))));

  begin
    perform count(*) from public."ShopOrders";
    raise exception 'FAIL anon: can read ShopOrders';
  exception when insufficient_privilege then null; end;
  begin
    perform count(*) from public."ShopOrderItems";
    raise exception 'FAIL anon: can read ShopOrderItems';
  exception when insufficient_privilege then null; end;

  begin
    insert into public."ItemVariants" (item_id, size_label) values (tabletest.id('live'), 'XXL');
    raise exception 'FAIL anon: can insert ItemVariants';
  exception when insufficient_privilege then null; end;
  begin
    update public."ItemVariants" set stock = 999 where id = tabletest.id('teeS');
    raise exception 'FAIL anon: can update ItemVariants';
  exception when insufficient_privilege then null; end;
  begin
    delete from public."ItemVariants" where id = tabletest.id('teeS');
    raise exception 'FAIL anon: can delete ItemVariants';
  exception when insufficient_privilege then null; end;
  begin
    insert into public."ShopOrders" (member_id, total_points, pickup_code) values (1, 0, 'DDDDDDDDDDDD');
    raise exception 'FAIL anon: can insert ShopOrders';
  exception when insufficient_privilege then null; end;
  begin
    update public."ShopOrders" set status = 'ready';
    raise exception 'FAIL anon: can update ShopOrders';
  exception when insufficient_privilege then null; end;
  begin
    delete from public."ShopOrders";
    raise exception 'FAIL anon: can delete ShopOrders';
  exception when insufficient_privilege then null; end;
  begin
    insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, size_label, quantity, unit_cost, line_points)
    values (tabletest.id('ordMember'), tabletest.id('live'), tabletest.id('teeS'), 'x', 'S', 1, 0, 0);
    raise exception 'FAIL anon: can insert ShopOrderItems';
  exception when insufficient_privilege then null; end;
  begin
    update public."ShopOrderItems" set quantity = 1;
    raise exception 'FAIL anon: can update ShopOrderItems';
  exception when insufficient_privilege then null; end;
  begin
    delete from public."ShopOrderItems";
    raise exception 'FAIL anon: can delete ShopOrderItems';
  exception when insufficient_privilege then null; end;

  begin
    perform public.current_member_id();
    raise exception 'FAIL anon: can call current_member_id';
  exception when insufficient_privilege then null; end;
  perform tabletest.assert('anon: shop_item_is_live works', public.shop_item_is_live(tabletest.id('live'))
    and not public.shop_item_is_live(tabletest.id('draft'))
    and not public.shop_item_is_live(tabletest.id('archived')));
end $$;
reset role;

-- ======================================================================= ShopItems view
-- Proves: the view shows category/color/blurb for live items, and still hides price,
-- archived items and inactive items. Checked as a visitor and as a member.
set local role anon;
call tabletest.as_(null);
do $$
declare
  r record;
  n int;
begin
  select category, color, blurb into r from public."ShopItems" where id = tabletest.id('live');
  perform tabletest.assert('anon: ShopItems shows category/color/blurb',
    r.category = 'tees' and r.color = 'Navy' and r.blurb = 'Soft cotton tee');
  select count(*) into n from public."ShopItems"
    where id in (tabletest.id('draft'), tabletest.id('archived'));
  perform tabletest.assert('anon: ShopItems hides inactive and deleted items', n = 0);
  begin
    perform price from public."ShopItems";
    raise exception 'FAIL anon: ShopItems exposes price';
  exception when undefined_column or insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
call tabletest.as_('tabletest-member@ucsd.edu');
do $$
declare
  r record;
  n int;
begin
  select category, color, blurb into r from public."ShopItems" where id = tabletest.id('live');
  perform tabletest.assert('member: ShopItems shows category/color/blurb',
    r.category = 'tees' and r.color = 'Navy' and r.blurb = 'Soft cotton tee');
  select count(*) into n from public."ShopItems"
    where id in (tabletest.id('draft'), tabletest.id('archived'));
  perform tabletest.assert('member: ShopItems hides inactive and deleted items', n = 0);
  begin
    perform price from public."ShopItems";
    raise exception 'FAIL member: ShopItems exposes price';
  exception when undefined_column or insufficient_privilege then null; end;
end $$;
reset role;

-- ======================================================================= member
-- Proves: a member sees the same sizes, only their own orders and order lines, can find their
-- own id, and cannot write to any shop table.
set local role authenticated;
call tabletest.as_('tabletest-member@ucsd.edu');
do $$
declare
  n int;
begin
  select count(*) into n from public."ItemVariants"
    where id in (tabletest.id('teeS'), tabletest.id('teeM'), tabletest.id('draftV'), tabletest.id('archivedV'));
  perform tabletest.assert('member: only the sizes of the live item', n = 2
    and not exists (select 1 from public."ItemVariants"
                    where id in (tabletest.id('draftV'), tabletest.id('archivedV'))));

  select count(*) into n from public."ShopOrders" where id in (tabletest.id('ordMember'), tabletest.id('ordOther'));
  perform tabletest.assert('member: sees only own order', n = 1
    and exists (select 1 from public."ShopOrders" where id = tabletest.id('ordMember')));
  select count(*) into n from public."ShopOrderItems" where id in (tabletest.id('lineMember'), tabletest.id('lineOther'));
  perform tabletest.assert('member: sees only own order lines', n = 1
    and exists (select 1 from public."ShopOrderItems" where id = tabletest.id('lineMember')));

  perform tabletest.assert('member: current_member_id is self',
    public.current_member_id() = (select member_id from public."ShopOrders" where id = tabletest.id('ordMember')));

  begin
    insert into public."ItemVariants" (item_id, size_label) values (tabletest.id('live'), 'XXL');
    raise exception 'FAIL member: can insert ItemVariants';
  exception when insufficient_privilege then null; end;
  begin
    update public."ItemVariants" set stock = 999 where id = tabletest.id('teeS');
    raise exception 'FAIL member: can update ItemVariants';
  exception when insufficient_privilege then null; end;
  begin
    delete from public."ItemVariants" where id = tabletest.id('teeS');
    raise exception 'FAIL member: can delete ItemVariants';
  exception when insufficient_privilege then null; end;
  begin
    insert into public."ShopOrders" (member_id, total_points, pickup_code)
    values (public.current_member_id(), 0, 'DDDDDDDDDDDD');
    raise exception 'FAIL member: can insert ShopOrders';
  exception when insufficient_privilege then null; end;
  begin
    update public."ShopOrders" set status = 'picked_up', picked_up_at = now() where id = tabletest.id('ordMember');
    raise exception 'FAIL member: can update ShopOrders';
  exception when insufficient_privilege then null; end;
  begin
    delete from public."ShopOrders" where id = tabletest.id('ordMember');
    raise exception 'FAIL member: can delete ShopOrders';
  exception when insufficient_privilege then null; end;
  begin
    insert into public."ShopOrderItems" (order_id, item_id, variant_id, item_name, size_label, quantity, unit_cost, line_points)
    values (tabletest.id('ordMember'), tabletest.id('live'), tabletest.id('teeM'), 'x', 'M', 1, 0, 0);
    raise exception 'FAIL member: can insert ShopOrderItems';
  exception when insufficient_privilege then null; end;
  begin
    update public."ShopOrderItems" set quantity = 1 where id = tabletest.id('lineMember');
    raise exception 'FAIL member: can update ShopOrderItems';
  exception when insufficient_privilege then null; end;
  begin
    delete from public."ShopOrderItems" where id = tabletest.id('lineMember');
    raise exception 'FAIL member: can delete ShopOrderItems';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ======================================================================= unknown login
-- Proves: current_member_id() is null for an email that is not a member.
set local role authenticated;
call tabletest.as_('tabletest-nobody@ucsd.edu');
do $$
declare
  n int;
begin
  perform tabletest.assert('unknown email: current_member_id is null', public.current_member_id() is null);
  select count(*) into n from public."ShopOrders";
  perform tabletest.assert('unknown email: sees no orders', n = 0);
  select count(*) into n from public."ShopOrderItems";
  perform tabletest.assert('unknown email: sees no order lines', n = 0);
end $$;
reset role;

-- ======================================================================= Board and Executive
-- Proves: Board and Executives see every size and order (to run the pickup table) but cannot
-- write directly either.
set local role authenticated;
call tabletest.as_('tabletest-board@ucsd.edu');
do $$
declare
  n int;
begin
  select count(*) into n from public."ItemVariants"
    where id in (tabletest.id('teeS'), tabletest.id('teeM'), tabletest.id('draftV'), tabletest.id('archivedV'));
  perform tabletest.assert('board: sees all sizes', n = 4);
  select count(*) into n from public."ShopOrders" where id in (tabletest.id('ordMember'), tabletest.id('ordOther'));
  perform tabletest.assert('board: sees all orders', n = 2);
  select count(*) into n from public."ShopOrderItems" where id in (tabletest.id('lineMember'), tabletest.id('lineOther'));
  perform tabletest.assert('board: sees all order lines', n = 2);
  begin
    update public."ShopOrders" set status = 'ready' where id = tabletest.id('ordMember');
    raise exception 'FAIL board: can update ShopOrders directly';
  exception when insufficient_privilege then null; end;
  begin
    update public."ItemVariants" set stock = 1 where id = tabletest.id('teeS');
    raise exception 'FAIL board: can update ItemVariants directly';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
call tabletest.as_('tabletest-exec@ucsd.edu');
do $$
declare
  n int;
begin
  select count(*) into n from public."ItemVariants"
    where id in (tabletest.id('teeS'), tabletest.id('teeM'), tabletest.id('draftV'), tabletest.id('archivedV'));
  perform tabletest.assert('exec: sees all sizes', n = 4);
  select count(*) into n from public."ShopOrders" where id in (tabletest.id('ordMember'), tabletest.id('ordOther'));
  perform tabletest.assert('exec: sees all orders', n = 2);
  select count(*) into n from public."ShopOrderItems" where id in (tabletest.id('lineMember'), tabletest.id('lineOther'));
  perform tabletest.assert('exec: sees all order lines', n = 2);
  begin
    delete from public."ShopOrderItems" where id = tabletest.id('lineMember');
    raise exception 'FAIL exec: can delete ShopOrderItems directly';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$ begin raise notice 'shop_tables.sql: all checks passed'; end $$;

rollback;
