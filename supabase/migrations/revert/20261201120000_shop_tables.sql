-- Undo 20261201120000_shop_tables.sql.
--
-- WARNING: this drops every shop order, order line and size/stock row. Never run it after the
-- shop has launched. Run the functions revert (revert/20261201120100_shop_functions.sql) first.
--
-- Leaves Items with its shop columns (20261115000100), puts "ShopItems" back to its earlier
-- columns and drops Items.category/color/blurb. Re-runnable.

-- storage: policies only. The bucket and its files are left alone, because deleting uploaded
-- photos cannot be undone.
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;

  execute 'drop policy if exists shop_images_select_board on storage.objects';
  execute 'drop policy if exists shop_images_insert_exec on storage.objects';
  execute 'drop policy if exists shop_images_update_exec on storage.objects';
  execute 'drop policy if exists shop_images_delete_exec on storage.objects';
end $$;

-- Policies first, then tables (children before parents). Dropping a table would drop its
-- policies too, but doing it explicitly keeps this safe if a table is already gone.
do $$
begin
  if to_regclass('public."ShopOrderItems"') is not null then
    drop policy if exists shop_order_items_select_own on public."ShopOrderItems";
    drop policy if exists shop_order_items_select_board on public."ShopOrderItems";
  end if;
  if to_regclass('public."ShopOrders"') is not null then
    drop policy if exists shop_orders_select_own on public."ShopOrders";
    drop policy if exists shop_orders_select_board on public."ShopOrders";
  end if;
  if to_regclass('public."ItemVariants"') is not null then
    drop policy if exists item_variants_select_live on public."ItemVariants";
    drop policy if exists item_variants_select_board on public."ItemVariants";
  end if;
end $$;

drop table if exists public."ShopOrderItems";
drop table if exists public."ShopOrders";
drop table if exists public."ItemVariants";

drop function if exists public.shop_item_is_live(bigint);
drop function if exists public.current_member_id() cascade;

-- ShopItems without category/color/blurb (drop first: a view cannot lose columns with
-- "create or replace").
drop view if exists public."ShopItems";

alter table public."Items" drop constraint if exists items_category_check;
alter table public."Items" drop constraint if exists items_color_check;
alter table public."Items" drop constraint if exists items_blurb_check;
alter table public."Items" drop column if exists category;
alter table public."Items" drop column if exists color;
alter table public."Items" drop column if exists blurb;

create view public."ShopItems" with (security_barrier) as
  select id, slug, name, description, image, image_path, points_cost, fulfillment_type,
         per_member_limit, sort_order
  from public."Items"
  where active and not deleted;

revoke all on public."ShopItems" from public, anon, authenticated;
grant select on public."ShopItems" to anon, authenticated;

notify pgrst, 'reload schema';
