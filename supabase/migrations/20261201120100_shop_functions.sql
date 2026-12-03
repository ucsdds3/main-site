-- Points shop, part 2: the eight functions that do all writing for the shop.
--
-- Members and admins never write to the shop tables directly (the tables have
-- no insert/update/delete grants). Instead the app calls these functions with
-- supabase.rpc(...). Each one:
--   * runs as the table owner (security definer), so it can write, but first
--     checks who the caller is from the login token (JWT email);
--   * returns jsonb like {"status": "ok", ...} or {"status": "<code>", ...}
--     instead of raising an error, so the frontend can show a friendly message;
--   * is only executable by logged-in users (anon and public are revoked).
-- A function either does everything it promises or nothing: the checks all run
-- first, the writes come last, and any failure returns before the first write.
--
-- Locking rule (avoids deadlocks): whenever a function locks several rows it
-- does so in the same order everywhere: member row, then variant rows (lowest
-- id first), then order row. Two requests that need the same rows then queue up
-- behind each other instead of waiting on each other in a circle.
-- Member and variant rows are locked "for no key update", not "for update":
-- it still makes checkouts queue up, but it doesn't block the small "key share"
-- lock Postgres takes on a member row when an order points at it (member_id,
-- status_changed_by). With "for update", a Board member moving an order while
-- someone checks out in another tab could deadlock. Order rows use "for update"
-- because the status really is rewritten there.
--
-- Needs the tables from 20261201120000_shop_tables.sql (checked only when a
-- function runs, not when it is created).

-- place_order: any logged-in member checks out a whole cart.
-- p_lines looks like [{"variant_id": 12, "quantity": 2, "unit_cost": 1200}, ...]
-- (unit_cost is the price the member saw; it must still match).
-- Codes, checked in this order (the first failure wins, nothing is changed):
--   not_authenticated,
--   invalid (+field "lines": the JSON is not 1..20 distinct lines of whole numbers),
--   member_not_found,
--   unavailable (+variant_id), price_changed (+variant_id, unit_cost),
--   out_of_stock (+variant_id, stock),
--   insufficient_points (+points, total),
--   ok (+order_id, pickup_code, total_points, points = new balance).
-- Experience is never touched.
create or replace function public.place_order(p_lines jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_el jsonb;
  v_n integer;
  v_ids bigint[] := '{}';
  v_vid bigint;
  v_member_id bigint;
  v_balance integer;
  v_total bigint := 0;
  v_order_id bigint;
  v_code text;
  v_try integer;
  r record;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return jsonb_build_object('status', 'not_authenticated');
  end if;

  -- Validate the whole cart before locking anything. JSON numbers must be real
  -- whole numbers: 1.5, "2", true and null are all rejected. (Digits only, with a
  -- length cap, so a huge number cannot overflow when cast below.)
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    return jsonb_build_object('status', 'invalid', 'field', 'lines');
  end if;
  v_n := jsonb_array_length(p_lines);
  if v_n < 1 or v_n > 20 then
    return jsonb_build_object('status', 'invalid', 'field', 'lines');
  end if;

  for v_el in select e from jsonb_array_elements(p_lines) as t(e) loop
    if jsonb_typeof(v_el) <> 'object' then
      return jsonb_build_object('status', 'invalid', 'field', 'lines');
    end if;
    if not coalesce(jsonb_typeof(v_el -> 'variant_id') = 'number'
                    and (v_el -> 'variant_id' #>> '{}') ~ '^[0-9]{1,18}$', false)
       or not coalesce(jsonb_typeof(v_el -> 'quantity') = 'number'
                       and (v_el -> 'quantity' #>> '{}') ~ '^[0-9]{1,2}$', false)
       or not coalesce(jsonb_typeof(v_el -> 'unit_cost') = 'number'
                       and (v_el -> 'unit_cost' #>> '{}') ~ '^[0-9]{1,9}$', false) then
      return jsonb_build_object('status', 'invalid', 'field', 'lines');
    end if;
    -- The shapes are fine, so the casts below cannot fail.
    if (v_el ->> 'variant_id')::bigint < 1
       or (v_el ->> 'quantity')::integer not between 1 and 10 then
      return jsonb_build_object('status', 'invalid', 'field', 'lines');
    end if;
    v_ids := v_ids || (v_el ->> 'variant_id')::bigint;
  end loop;

  -- The same variant twice is an invalid cart (send one line with a bigger quantity).
  if (select count(distinct x) from unnest(v_ids) as u(x)) <> v_n then
    return jsonb_build_object('status', 'invalid', 'field', 'lines');
  end if;

  -- Lock 1: the member (so one member's checkouts happen one at a time).
  select m.id, m.points into v_member_id, v_balance
  from public."Members" m
  where lower(m.email) = v_email
    and coalesce(m.deleted, false) = false
  order by m.id   -- if two rows share an email, always pick the same (lowest id) one
  limit 1
  for no key update;
  if v_member_id is null then
    return jsonb_build_object('status', 'member_not_found');
  end if;

  -- Lock 2: every requested variant, lowest id first (so two buyers cannot both
  -- take the last item, and two carts never wait on each other in a circle).
  perform 1
  from public."ItemVariants" v
  where v.id = any (v_ids)
  order by v.id
  for no key update;

  -- Check every line against the now-locked rows, lowest variant id first.
  for r in
    select (e ->> 'variant_id')::bigint as vid,
           (e ->> 'quantity')::integer as qty,
           (e ->> 'unit_cost')::integer as cost,
           v.id as found_variant, v.stock,
           i.points_cost, coalesce(i.active, false) as item_active,
           coalesce(i.deleted, true) as item_deleted
    from jsonb_array_elements(p_lines) as t(e)
    left join public."ItemVariants" v on v.id = (e ->> 'variant_id')::bigint
    left join public."Items" i on i.id = v.item_id
    order by vid
  loop
    if r.found_variant is null or not r.item_active or r.item_deleted then
      return jsonb_build_object('status', 'unavailable', 'variant_id', r.vid);
    end if;
    if r.cost is distinct from r.points_cost then
      return jsonb_build_object('status', 'price_changed', 'variant_id', r.vid,
                                'unit_cost', r.points_cost);
    end if;
    if r.stock < r.qty then
      return jsonb_build_object('status', 'out_of_stock', 'variant_id', r.vid,
                                'stock', r.stock);
    end if;
    v_total := v_total + r.cost::bigint * r.qty;
  end loop;

  -- A missing (null) balance counts as zero, never as "enough".
  if v_balance is null or v_balance < v_total then
    return jsonb_build_object('status', 'insufficient_points', 'points', v_balance,
                              'total', v_total);
  end if;

  -- All checks passed: make the changes.
  update public."Members"
  set points = points - v_total::integer
  where id = v_member_id
  returning points into v_balance;

  -- Pickup code: 12 random hex characters. A clash with an existing code is very
  -- unlikely; if it happens, try again with a new one.
  for v_try in 1 .. 5 loop
    begin
      v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
      insert into public."ShopOrders" (member_id, status, total_points, pickup_code)
      values (v_member_id, 'new', v_total::integer, v_code)
      returning id into v_order_id;
      exit;
    exception when unique_violation then
      if v_try = 5 then
        raise;
      end if;
    end;
  end loop;

  for r in
    select (e ->> 'variant_id')::bigint as vid,
           (e ->> 'quantity')::integer as qty,
           (e ->> 'unit_cost')::integer as cost
    from jsonb_array_elements(p_lines) as t(e)
    order by vid
  loop
    update public."ItemVariants"
    set stock = stock - r.qty
    where id = r.vid;

    -- Name, colour and size are copied so the receipt stays right even if the item
    -- is renamed or the size is removed later.
    insert into public."ShopOrderItems" (
      order_id, item_id, variant_id, item_name, item_color, size_label,
      quantity, unit_cost, line_points
    )
    select v_order_id, i.id, v.id, i.name, i.color, v.size_label,
           r.qty, r.cost, r.cost * r.qty
    from public."ItemVariants" v
    join public."Items" i on i.id = v.item_id
    where v.id = r.vid;
  end loop;

  return jsonb_build_object(
    'status', 'ok',
    'order_id', v_order_id,
    'pickup_code', v_code,
    'total_points', v_total,
    'points', v_balance
  );
end;
$$;

-- set_order_status: Board/Exec moves an order to new, ready or picked_up, in any
-- direction (also backwards, to fix a mistake). Points and stock are never touched.
-- p_expected_status is what the admin's screen showed; if someone else moved the
-- order in the meantime nothing is changed and the current status comes back.
-- Codes: not_authenticated, forbidden, invalid (field status, expected_status),
-- not_found, status_changed (+order_status), ok (+order_status).
create or replace function public.set_order_status(
  p_order_id bigint,
  p_status text,
  p_expected_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_caller bigint;
  v_current text;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not public.is_board_or_exec() then
    return jsonb_build_object('status', 'forbidden');
  end if;

  if p_status is null or p_status not in ('new', 'ready', 'picked_up') then
    return jsonb_build_object('status', 'invalid', 'field', 'status');
  end if;
  if p_expected_status is null or p_expected_status not in ('new', 'ready', 'picked_up') then
    return jsonb_build_object('status', 'invalid', 'field', 'expected_status');
  end if;

  select m.id into v_caller
  from public."Members" m
  where lower(m.email) = v_email and coalesce(m.deleted, false) = false
  order by m.id   -- same email on two rows: always pick the lowest id
  limit 1;

  -- Lock the order, then look at its status (so two admins cannot both win).
  select o.status into v_current
  from public."ShopOrders" o
  where o.id = p_order_id
  for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_current <> p_expected_status then
    return jsonb_build_object('status', 'status_changed', 'order_status', v_current);
  end if;

  if p_status = v_current then
    return jsonb_build_object('status', 'ok', 'order_status', v_current);
  end if;

  -- picked_up_at must be set exactly when the status is picked_up (a table rule).
  update public."ShopOrders"
  set status = p_status,
      status_changed_at = now(),
      status_changed_by = v_caller,
      picked_up_at = case when p_status = 'picked_up' then now() else null end
  where id = p_order_id;

  return jsonb_build_object('status', 'ok', 'order_status', p_status);
end;
$$;

-- create_item: Exec adds a new item with its sizes. It starts inactive (hidden
-- from members) until set_item_active switches it on.
-- p_sizes looks like [{"size_label": "S", "stock": 5}, {"size_label": "M", "stock": 3}]
-- Codes: not_authenticated, forbidden, invalid (field name, slug, blurb, category,
-- color, points_cost, sizes), slug_taken,
-- ok (+item_id, slug, variants = [{"variant_id", "size_label"}] in the order given).
create or replace function public.create_item(
  p_name text,
  p_slug text,
  p_description text,
  p_blurb text,
  p_category text,
  p_color text,
  p_points_cost integer,
  p_image_path text,
  p_sort_order integer,
  p_sizes jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_name text;
  v_slug text;
  v_blurb text;
  v_color text;
  v_el jsonb;
  v_n integer;
  v_labels text[] := '{}';
  v_label text;
  v_item_id bigint;
  v_variants jsonb := '[]'::jsonb;
  v_vid bigint;
  v_pos integer;
  v_constraint text;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not public.is_executive() then
    return jsonb_build_object('status', 'forbidden');
  end if;

  v_name := btrim(coalesce(p_name, ''));
  if length(v_name) < 1 or length(v_name) > 120 then
    return jsonb_build_object('status', 'invalid', 'field', 'name');
  end if;

  -- Blank slug means "make one from the name" (a trigger on Items does that).
  v_slug := nullif(btrim(coalesce(p_slug, '')), '');
  if v_slug is not null
     and (v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) > 80) then
    return jsonb_build_object('status', 'invalid', 'field', 'slug');
  end if;

  v_blurb := nullif(btrim(coalesce(p_blurb, '')), '');
  if length(v_blurb) > 140 then
    return jsonb_build_object('status', 'invalid', 'field', 'blurb');
  end if;

  if p_category is null or p_category not in ('hoodies', 'tees', 'hats', 'accessories') then
    return jsonb_build_object('status', 'invalid', 'field', 'category');
  end if;

  v_color := nullif(btrim(coalesce(p_color, '')), '');
  if length(v_color) > 40 then
    return jsonb_build_object('status', 'invalid', 'field', 'color');
  end if;

  if p_points_cost is null or p_points_cost < 0 then
    return jsonb_build_object('status', 'invalid', 'field', 'points_cost');
  end if;

  -- Sizes: 1..30 objects, each with a text label (1..20 characters) and a whole
  -- stock number >= 0; two labels that differ only in upper/lower case clash.
  if p_sizes is null or jsonb_typeof(p_sizes) <> 'array' then
    return jsonb_build_object('status', 'invalid', 'field', 'sizes');
  end if;
  v_n := jsonb_array_length(p_sizes);
  if v_n < 1 or v_n > 30 then
    return jsonb_build_object('status', 'invalid', 'field', 'sizes');
  end if;
  for v_el in select e from jsonb_array_elements(p_sizes) as t(e) loop
    if jsonb_typeof(v_el) <> 'object'
       or not coalesce(jsonb_typeof(v_el -> 'size_label') = 'string', false)
       or not coalesce(jsonb_typeof(v_el -> 'stock') = 'number'
                       and (v_el -> 'stock' #>> '{}') ~ '^[0-9]{1,9}$', false) then
      return jsonb_build_object('status', 'invalid', 'field', 'sizes');
    end if;
    v_label := btrim(v_el ->> 'size_label');
    if length(v_label) < 1 or length(v_label) > 20 then
      return jsonb_build_object('status', 'invalid', 'field', 'sizes');
    end if;
    v_labels := v_labels || lower(v_label);
  end loop;
  if (select count(distinct x) from unnest(v_labels) as u(x)) <> v_n then
    return jsonb_build_object('status', 'invalid', 'field', 'sizes');
  end if;

  if v_slug is not null and exists (select 1 from public."Items" i where i.slug = v_slug) then
    return jsonb_build_object('status', 'slug_taken');
  end if;

  begin
    insert into public."Items" (
      name, slug, description, blurb, category, color, points_cost,
      image_path, sort_order, active
    )
    values (
      v_name, v_slug, p_description, v_blurb, p_category, v_color, p_points_cost,
      nullif(btrim(coalesce(p_image_path, '')), ''), coalesce(p_sort_order, 0), false
    )
    returning id, slug into v_item_id, v_slug;
  exception when unique_violation then
    -- Only a clash on the slug's unique index means "slug taken". Any other unique
    -- clash is a different problem, so we pass the error on instead of hiding it.
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint is distinct from 'items_slug_key' then
      raise;
    end if;
    -- Someone took the slug between the check above and the insert.
    return jsonb_build_object('status', 'slug_taken');
  end;

  v_pos := 0;
  for v_el in select e from jsonb_array_elements(p_sizes) as t(e) loop
    v_pos := v_pos + 1;
    insert into public."ItemVariants" (item_id, size_label, stock, sort_order)
    values (v_item_id, btrim(v_el ->> 'size_label'), (v_el ->> 'stock')::integer, v_pos)
    returning id, size_label into v_vid, v_label;
    v_variants := v_variants || jsonb_build_array(
      jsonb_build_object('variant_id', v_vid, 'size_label', v_label));
  end loop;

  return jsonb_build_object(
    'status', 'ok', 'item_id', v_item_id, 'slug', v_slug, 'variants', v_variants
  );
end;
$$;

-- update_item: Exec edits an item's details. Not its price, not whether it is
-- active and not its stock; those have their own functions.
-- Codes: not_authenticated, forbidden, invalid (field name, slug, blurb, category,
-- color), not_found, slug_taken (another item has it), ok.
create or replace function public.update_item(
  p_item_id bigint,
  p_name text,
  p_slug text,
  p_description text,
  p_blurb text,
  p_category text,
  p_color text,
  p_image_path text,
  p_sort_order integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_name text;
  v_slug text;
  v_blurb text;
  v_color text;
  v_found bigint;
  v_constraint text;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not public.is_executive() then
    return jsonb_build_object('status', 'forbidden');
  end if;

  v_name := btrim(coalesce(p_name, ''));
  if length(v_name) < 1 or length(v_name) > 120 then
    return jsonb_build_object('status', 'invalid', 'field', 'name');
  end if;

  -- Unlike create_item, the slug is required here.
  v_slug := btrim(coalesce(p_slug, ''));
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) > 80 then
    return jsonb_build_object('status', 'invalid', 'field', 'slug');
  end if;

  v_blurb := nullif(btrim(coalesce(p_blurb, '')), '');
  if length(v_blurb) > 140 then
    return jsonb_build_object('status', 'invalid', 'field', 'blurb');
  end if;

  if p_category is null or p_category not in ('hoodies', 'tees', 'hats', 'accessories') then
    return jsonb_build_object('status', 'invalid', 'field', 'category');
  end if;

  v_color := nullif(btrim(coalesce(p_color, '')), '');
  if length(v_color) > 40 then
    return jsonb_build_object('status', 'invalid', 'field', 'color');
  end if;

  select i.id into v_found from public."Items" i where i.id = p_item_id for update;
  if v_found is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if exists (select 1 from public."Items" i where i.slug = v_slug and i.id <> p_item_id) then
    return jsonb_build_object('status', 'slug_taken');
  end if;

  begin
    update public."Items"
    set name = v_name,
        slug = v_slug,
        description = p_description,
        blurb = v_blurb,
        category = p_category,
        color = v_color,
        image_path = nullif(btrim(coalesce(p_image_path, '')), ''),
        sort_order = coalesce(p_sort_order, 0)
    where id = p_item_id;
  exception when unique_violation then
    -- Same rule as create_item: only the slug index means slug_taken.
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint is distinct from 'items_slug_key' then
      raise;
    end if;
    return jsonb_build_object('status', 'slug_taken');
  end;

  return jsonb_build_object('status', 'ok');
end;
$$;

-- set_item_price: Exec changes the cost in points.
-- Codes: not_authenticated, forbidden, invalid (field points_cost), not_found, ok.
create or replace function public.set_item_price(p_item_id bigint, p_points_cost integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not public.is_executive() then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if p_points_cost is null or p_points_cost < 0 then
    return jsonb_build_object('status', 'invalid', 'field', 'points_cost');
  end if;

  update public."Items" set points_cost = p_points_cost where id = p_item_id;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  return jsonb_build_object('status', 'ok');
end;
$$;

-- set_item_active: Exec shows or hides an item in the shop.
-- Codes: not_authenticated, forbidden, invalid (field active), not_found,
-- archived (a deleted item cannot be switched on), no_category, no_sizes
-- (switching on needs a category and at least one size), ok.
-- Switching off is always allowed.
create or replace function public.set_item_active(p_item_id bigint, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_item public."Items"%rowtype;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not public.is_executive() then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if p_active is null then
    return jsonb_build_object('status', 'invalid', 'field', 'active');
  end if;

  select * into v_item from public."Items" i where i.id = p_item_id for update;
  if v_item.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_active then
    if v_item.deleted then
      return jsonb_build_object('status', 'archived');
    end if;
    if v_item.category is null then
      return jsonb_build_object('status', 'no_category');
    end if;
    if not exists (select 1 from public."ItemVariants" v where v.item_id = p_item_id) then
      return jsonb_build_object('status', 'no_sizes');
    end if;
  end if;

  update public."Items" set active = p_active where id = p_item_id;

  return jsonb_build_object('status', 'ok');
end;
$$;

-- add_item_size: Exec adds one more size (with starting stock) to an item.
-- It goes last in the size order (highest sort_order + 1).
-- Codes: not_authenticated, forbidden, invalid (field size_label, stock),
-- not_found, duplicate_size (same label, ignoring upper/lower case), ok (+variant_id).
create or replace function public.add_item_size(
  p_item_id bigint,
  p_size_label text,
  p_stock integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_label text;
  v_found bigint;
  v_vid bigint;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not public.is_executive() then
    return jsonb_build_object('status', 'forbidden');
  end if;

  v_label := btrim(coalesce(p_size_label, ''));
  if length(v_label) < 1 or length(v_label) > 20 then
    return jsonb_build_object('status', 'invalid', 'field', 'size_label');
  end if;
  if p_stock is null or p_stock < 0 then
    return jsonb_build_object('status', 'invalid', 'field', 'stock');
  end if;

  -- Locking the item makes two simultaneous "add size" calls take turns, so the
  -- duplicate check and the sort_order below cannot be fooled by the other one.
  select i.id into v_found from public."Items" i where i.id = p_item_id for update;
  if v_found is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  if exists (
    select 1 from public."ItemVariants" v
    where v.item_id = p_item_id and lower(v.size_label) = lower(v_label)
  ) then
    return jsonb_build_object('status', 'duplicate_size');
  end if;

  insert into public."ItemVariants" (item_id, size_label, stock, sort_order)
  select p_item_id, v_label, p_stock, coalesce(max(v.sort_order), 0) + 1
  from public."ItemVariants" v
  where v.item_id = p_item_id
  returning id into v_vid;

  return jsonb_build_object('status', 'ok', 'variant_id', v_vid);
end;
$$;

-- set_variant_stock: Exec sets the stock of one size to an exact number.
-- p_expected_stock is the stock the admin's screen showed. Checkouts may have
-- used some since; if the stock is no longer that number, nothing is changed and
-- the current stock comes back, so a stale form cannot overwrite it.
-- Codes: not_authenticated, forbidden, invalid (field stock, expected_stock),
-- not_found, stock_changed (+stock = current), ok (+stock = new).
create or replace function public.set_variant_stock(
  p_variant_id bigint,
  p_stock integer,
  p_expected_stock integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_current integer;
begin
  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_email = '' then
    return jsonb_build_object('status', 'not_authenticated');
  end if;
  if not public.is_executive() then
    return jsonb_build_object('status', 'forbidden');
  end if;

  if p_stock is null or p_stock < 0 then
    return jsonb_build_object('status', 'invalid', 'field', 'stock');
  end if;
  if p_expected_stock is null or p_expected_stock < 0 then
    return jsonb_build_object('status', 'invalid', 'field', 'expected_stock');
  end if;

  -- Same lock as place_order takes, so a checkout in progress finishes first and
  -- the stock we compare against is the real one.
  select v.stock into v_current
  from public."ItemVariants" v
  where v.id = p_variant_id
  for no key update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_current <> p_expected_stock then
    return jsonb_build_object('status', 'stock_changed', 'stock', v_current);
  end if;

  update public."ItemVariants" set stock = p_stock where id = p_variant_id;

  return jsonb_build_object('status', 'ok', 'stock', p_stock);
end;
$$;

-- Only logged-in users may call these. Each function still checks the caller's
-- role itself.
revoke all on function public.place_order(jsonb) from public, anon;
revoke all on function public.set_order_status(bigint, text, text) from public, anon;
revoke all on function public.create_item(text, text, text, text, text, text, integer, text, integer, jsonb) from public, anon;
revoke all on function public.update_item(bigint, text, text, text, text, text, text, text, integer) from public, anon;
revoke all on function public.set_item_price(bigint, integer) from public, anon;
revoke all on function public.set_item_active(bigint, boolean) from public, anon;
revoke all on function public.add_item_size(bigint, text, integer) from public, anon;
revoke all on function public.set_variant_stock(bigint, integer, integer) from public, anon;

grant execute on function public.place_order(jsonb) to authenticated;
grant execute on function public.set_order_status(bigint, text, text) to authenticated;
grant execute on function public.create_item(text, text, text, text, text, text, integer, text, integer, jsonb) to authenticated;
grant execute on function public.update_item(bigint, text, text, text, text, text, text, text, integer) to authenticated;
grant execute on function public.set_item_price(bigint, integer) to authenticated;
grant execute on function public.set_item_active(bigint, boolean) to authenticated;
grant execute on function public.add_item_size(bigint, text, integer) to authenticated;
grant execute on function public.set_variant_stock(bigint, integer, integer) to authenticated;

notify pgrst, 'reload schema';
