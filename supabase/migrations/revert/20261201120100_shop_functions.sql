-- Revert of 20261201120100_shop_functions.sql: drops the eight points shop
-- functions. Run this BEFORE reverting 20261201120000_shop_tables.sql.
-- After this the shop cannot be used (no checkout, no admin changes). Safe to run twice.

drop function if exists public.place_order(jsonb);
drop function if exists public.set_order_status(bigint, text, text);
drop function if exists public.create_item(text, text, text, text, text, text, integer, text, integer, jsonb);
drop function if exists public.update_item(bigint, text, text, text, text, text, text, text, integer);
drop function if exists public.set_item_price(bigint, integer);
drop function if exists public.set_item_active(bigint, boolean);
drop function if exists public.add_item_size(bigint, text, integer);
drop function if exists public.set_variant_stock(bigint, integer, integer);

notify pgrst, 'reload schema';
