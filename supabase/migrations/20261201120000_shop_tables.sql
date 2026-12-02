-- Points shop (v2): the tables. The functions that write to them come in the next migration.
--
-- Before: Items has its shop columns (20261115000100) but there is nowhere to keep sizes,
-- stock or orders.
--
-- After:
--   Items            Gains category, color and blurb; the "ShopItems" view shows them too.
--   ItemVariants     One row per size of an item (free text such as "S" or "One size"), each
--                    with its own stock. Colour belongs to the item, not to the size.
--   ShopOrders       One row per checkout, with a random pickup code the member shows as a QR.
--   ShopOrderItems   The lines of an order (one row per size bought).
--   Storage          Public bucket "Shop Images" (anyone reads via URL, Executives write).
--
-- Access: nobody can insert, update or delete in these tables through the API; every write
-- goes through the SECURITY DEFINER functions in the next migration. Reads: sizes of items
-- that are on sale are readable signed in and signed out, like "ShopItems"; members read their
-- own orders; Board/Executive read everything.
--
-- Re-runnable (CI applies, reverts, re-applies).
-- Revert: supabase/migrations/revert/20261201120000_shop_tables.sql (after the functions revert).

-- ------------------------------------------------------------------ preflight

do $$
begin
  if to_regprocedure('public.is_executive()') is null
     or to_regprocedure('public.is_board_or_exec()') is null
     or to_regprocedure('public.set_updated_at()') is null then
    raise exception 'public.is_executive() / is_board_or_exec() / set_updated_at() are missing; apply the sprints migration first.';
  end if;

  if to_regclass('public."ShopItems"') is null then
    raise exception 'Apply 20261115000100_items_shop_columns.sql first (ShopItems view missing).';
  end if;

  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'Members' and column_name = 'id') is distinct from 'bigint' then
    raise exception 'public."Members".id must be bigint.';
  end if;

  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'Items' and column_name = 'id') is distinct from 'bigint' then
    raise exception 'public."Items".id must be bigint.';
  end if;
end $$;

-- ------------------------------------------------------------------ Items: category, color, blurb

alter table public."Items"
  add column if not exists category text,
  add column if not exists color text,    -- one colourway per item; a second colour is a second item
  add column if not exists blurb text;    -- one-line teaser shown on the product card

-- Constraints are dropped then added so re-applying after the revert works.
alter table public."Items" drop constraint if exists items_category_check;
alter table public."Items" add constraint items_category_check
  check (category is null or category in ('hoodies', 'tees', 'hats', 'accessories'));
alter table public."Items" drop constraint if exists items_color_check;
alter table public."Items" add constraint items_color_check
  check (color is null or length(btrim(color)) between 1 and 40);
alter table public."Items" drop constraint if exists items_blurb_check;
alter table public."Items" add constraint items_blurb_check
  check (blurb is null or length(blurb) <= 140);

-- Same view as before with category, color and blurb appended (a view can only gain columns at
-- the end).
--
-- READ BEFORE EDITING. This view reads Items with its owner's rights (on purpose: members and
-- signed-out visitors cannot read Items), so its column list and WHERE clause are the only
-- thing keeping data private:
--   * never add `price` (or `select *`), and keep the "active and not deleted" filter;
--   * keep it read-only (select grant only): writes through it would also run as the owner;
--   * do NOT set security_invoker = true. Supabase's Security Advisor flags this view as a
--     "security definer view"; that is expected (PublicEvents is the same). With
--     security_invoker the store would come back empty for members and visitors.
-- security_barrier stops Postgres from running a caller's filters on rows the view hides.
-- supabase/tests/items.sql and supabase/tests/shop_tables.sql check all of this.
create or replace view public."ShopItems" with (security_barrier) as
  select id, slug, name, description, image, image_path, points_cost, fulfillment_type,
         per_member_limit, sort_order, category, color, blurb
  from public."Items"
  where active and not deleted;

revoke all on public."ShopItems" from public, anon, authenticated;
grant select on public."ShopItems" to anon, authenticated;

-- ------------------------------------------------------------------ helper: shop_item_is_live

-- True when an item is on sale. SECURITY DEFINER so the ItemVariants rule below can ask about
-- an item even though members and visitors can't read the Items table itself.
create or replace function public.shop_item_is_live(p_item_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public."Items" i
    where i.id = p_item_id and i.active and not i.deleted
  );
$$;

revoke all on function public.shop_item_is_live(bigint) from public;
grant execute on function public.shop_item_is_live(bigint) to anon, authenticated;

-- ------------------------------------------------------------------ helper: current_member_id

-- Id of the signed-in member (matched by JWT email), or null. Used by the order policies.
-- SECURITY DEFINER so it can read Members regardless of the caller's own access.
create or replace function public.current_member_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select m.id
  from public."Members" m
  where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and coalesce(m.deleted, false) = false
  order by m.id
  limit 1
$$;

revoke all on function public.current_member_id() from public, anon;
grant execute on function public.current_member_id() to authenticated;

-- ------------------------------------------------------------------ ItemVariants

-- One row per size of an item, holding that size's stock. No rows are created for existing
-- items: an Executive adds sizes (and stock) before switching an item on.
create table if not exists public."ItemVariants" (
  id bigint generated always as identity primary key,
  item_id bigint not null references public."Items"(id) on delete restrict,
  -- Free text such as "S", "M" or "One size". Must already be trimmed so "M " and "M" can't
  -- both exist.
  size_label text not null
    check (length(size_label) between 1 and 20 and size_label = btrim(size_label)),
  stock integer not null default 0 check (stock >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- "m" and "M" count as the same size on one item.
create unique index if not exists item_variants_item_size_uidx
  on public."ItemVariants" (item_id, lower(size_label));
create index if not exists item_variants_item_id_idx on public."ItemVariants" (item_id);

drop trigger if exists set_updated_at on public."ItemVariants";
create trigger set_updated_at before update on public."ItemVariants"
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------ ShopOrders

-- One row per checkout. The things bought are in ShopOrderItems.
create table if not exists public."ShopOrders" (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  member_id bigint not null
    constraint "ShopOrders_member_id_fkey" references public."Members"(id) on delete restrict,
  status text not null default 'new' check (status in ('new', 'ready', 'picked_up')),
  total_points integer not null check (total_points >= 0),
  -- 12 random hex characters; the member's QR code encodes it and Board looks it up on scan.
  pickup_code text not null unique check (pickup_code ~ '^[0-9A-F]{12}$'),
  status_changed_at timestamptz,  -- null until the first move
  status_changed_by bigint
    constraint "ShopOrders_status_changed_by_fkey" references public."Members"(id) on delete set null,
  picked_up_at timestamptz,
  -- Written only by the notify-shop-order Edge Function (service role), to send each email once.
  receipt_emailed_at timestamptz,
  ready_emailed_at timestamptz,
  constraint shop_orders_picked_up_at_check check ((status = 'picked_up') = (picked_up_at is not null))
);

create index if not exists shop_orders_member_idx on public."ShopOrders" (member_id, created_at desc);
create index if not exists shop_orders_status_idx on public."ShopOrders" (status, created_at);

-- ------------------------------------------------------------------ ShopOrderItems

create table if not exists public."ShopOrderItems" (
  id bigint generated always as identity primary key,
  order_id bigint not null
    constraint "ShopOrderItems_order_id_fkey" references public."ShopOrders"(id) on delete cascade,
  item_id bigint not null references public."Items"(id) on delete restrict,
  variant_id bigint not null references public."ItemVariants"(id) on delete restrict,
  -- Copied at checkout so old orders still read correctly after an item is renamed.
  item_name text not null,
  item_color text,
  size_label text not null,
  quantity integer not null check (quantity between 1 and 10),
  unit_cost integer not null check (unit_cost >= 0),
  line_points integer not null check (line_points = unit_cost * quantity),
  unique (order_id, variant_id)
);

create index if not exists shop_order_items_order_idx on public."ShopOrderItems" (order_id);
create index if not exists shop_order_items_variant_idx on public."ShopOrderItems" (variant_id);

-- ------------------------------------------------------------------ access rules + grants

-- Supabase grants every new table to anon and authenticated by default, so take it all back,
-- then give read-only access. There are deliberately no write grants or policies.
do $$
declare
  t text;
begin
  foreach t in array array['ItemVariants', 'ShopOrders', 'ShopOrderItems']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- The sizes of items on sale are also readable signed out (to browse before signing in).
grant select on public."ItemVariants" to anon;

-- Two policies on ItemVariants, not one combined: is_board_or_exec() is only callable by
-- signed-in users.
drop policy if exists item_variants_select_live on public."ItemVariants";
create policy item_variants_select_live on public."ItemVariants"
  for select to anon, authenticated
  using (public.shop_item_is_live(item_id));

drop policy if exists item_variants_select_board on public."ItemVariants";
create policy item_variants_select_board on public."ItemVariants"
  for select to authenticated
  using (public.is_board_or_exec());

drop policy if exists shop_orders_select_own on public."ShopOrders";
create policy shop_orders_select_own on public."ShopOrders"
  for select to authenticated
  -- "(select ...)" makes Postgres look up the caller's id once per query, not once per row.
  using (member_id = (select public.current_member_id()));

drop policy if exists shop_orders_select_board on public."ShopOrders";
create policy shop_orders_select_board on public."ShopOrders"
  for select to authenticated
  using (public.is_board_or_exec());

drop policy if exists shop_order_items_select_own on public."ShopOrderItems";
create policy shop_order_items_select_own on public."ShopOrderItems"
  for select to authenticated
  using (exists (
    select 1 from public."ShopOrders" o
    where o.id = order_id and o.member_id = (select public.current_member_id())
  ));

drop policy if exists shop_order_items_select_board on public."ShopOrderItems";
create policy shop_order_items_select_board on public."ShopOrderItems"
  for select to authenticated
  using (public.is_board_or_exec());

-- ------------------------------------------------------------------ storage bucket

-- Only where Supabase Storage exists (not in CI). Dynamic SQL so CI can still parse this file.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'Shop Images bucket skipped: storage schema missing.';
    return;
  end if;

  execute $sql$
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('Shop Images', 'Shop Images', true, 5242880, '{image/webp,image/png,image/jpeg}')
    on conflict (id) do nothing
  $sql$;

  -- Public read works through the bucket's public URL, so no policy for anon.
  execute 'drop policy if exists shop_images_select_board on storage.objects';
  execute $sql$
    create policy shop_images_select_board on storage.objects
      for select to authenticated
      using (bucket_id = 'Shop Images' and public.is_board_or_exec())
  $sql$;

  execute 'drop policy if exists shop_images_insert_exec on storage.objects';
  execute $sql$
    create policy shop_images_insert_exec on storage.objects
      for insert to authenticated
      with check (bucket_id = 'Shop Images' and public.is_executive())
  $sql$;

  execute 'drop policy if exists shop_images_update_exec on storage.objects';
  execute $sql$
    create policy shop_images_update_exec on storage.objects
      for update to authenticated
      using (bucket_id = 'Shop Images' and public.is_executive())
      with check (bucket_id = 'Shop Images' and public.is_executive())
  $sql$;

  execute 'drop policy if exists shop_images_delete_exec on storage.objects';
  execute $sql$
    create policy shop_images_delete_exec on storage.objects
      for delete to authenticated
      using (bucket_id = 'Shop Images' and public.is_executive())
  $sql$;
end $$;

notify pgrst, 'reload schema';
