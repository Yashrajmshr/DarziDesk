-- =============================================================================
-- DarziDesk — Phase 2 Inventory RLS, Ledger Immutability & Transaction Tests
-- Run inside Supabase SQL Editor (rolls back cleanly).
-- =============================================================================

begin;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-0000000000b1', 'inv_owner@test.local', '{"full_name":"Inv Owner"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000b2', 'inv_sales@test.local', '{"full_name":"Inv Sales"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000b3', 'inv_staff@test.local', '{"full_name":"Inv Staff"}'::jsonb)
on conflict (id) do nothing;

update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set role = 'sales' where id = '00000000-0000-0000-0000-0000000000b2';
update public.profiles set role = 'staff' where id = '00000000-0000-0000-0000-0000000000b3';

-- 1. Owner creates a fabric product with decimal metres opening stock (12.500 m)
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

do $$
declare
  v_cat uuid := (select id from public.categories where item_kind = 'fabric' limit 1);
  v_res jsonb;
  v_vid uuid;
  v_sup uuid;
  v_qty numeric;
  v_del_count integer;
begin
  v_res := public.create_product_with_variant(
    jsonb_build_object('name', 'Test Raymond Linen', 'category_id', v_cat, 'product_type', 'fabric', 'unit', 'metre'),
    jsonb_build_object('sku', 'TEST-LIN-01', 'colour', 'Ivory', 'sell_price_paise', 85000, 'cost_paise', 52000, 'opening_qty', 12.5)
  );
  v_vid := (v_res ->> 'variant_id')::uuid;

  select on_hand_qty into v_qty from public.variant_stock_levels where variant_id = v_vid;
  assert v_qty = 12.500, format('Expected 12.500m, got %s', v_qty);

  -- Record GRN receiving 7.250m
  insert into public.suppliers (name, phone) values ('Test Mill', '9999900001') returning id into v_sup;
  perform public.confirm_grn(
    v_sup, null, 'MILL-101', 'Test receipt',
    jsonb_build_array(jsonb_build_object('variant_id', v_vid, 'qty_received', 7.25, 'unit_cost_paise', 50000, 'tax_rate_bps', 500))
  );
  select on_hand_qty into v_qty from public.variant_stock_levels where variant_id = v_vid;
  assert v_qty = 19.750, format('Expected 19.750m after GRN, got %s', v_qty);

  -- Stock count sets actual physical qty to 19.000m (posts -0.750 variance)
  perform public.save_and_post_stock_count(
    'Cycle count',
    jsonb_build_array(jsonb_build_object('variant_id', v_vid, 'counted_qty', 19.0)),
    true
  );
  select on_hand_qty into v_qty from public.variant_stock_levels where variant_id = v_vid;
  assert v_qty = 19.000, format('Expected 19.000m after count, got %s', v_qty);

  -- Immutability check: direct DELETE on stock_ledger MUST affect 0 rows under RLS
  delete from public.stock_ledger where variant_id = v_vid;
  get diagnostics v_del_count = row_count;
  assert v_del_count = 0, 'stock_ledger DELETE must affect 0 rows under RLS';
end $$;

-- Immutability trigger also blocks DELETE even when bypassing RLS
reset role;
do $$
declare v_failed boolean := false;
begin
  begin delete from public.stock_ledger where true; exception when others then v_failed := true; end;
  assert v_failed, 'stock_ledger trigger must block DELETE even when bypassing RLS';
end $$;
set local role authenticated;

-- 2. Verify Sales CANNOT read cost prices or suppliers
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';

do $$
begin
  assert (select count(*) from public.products where name = 'Test Raymond Linen') = 1, 'Sales must see products';
  assert (select count(*) from public.variant_costs) = 0, 'Sales must NOT see variant_costs';
  assert (select count(*) from public.stock_ledger_costs) = 0, 'Sales must NOT see stock_ledger_costs';
  assert (select count(*) from public.suppliers) = 0, 'Sales must NOT see suppliers';
end $$;

-- 3. Verify Staff CANNOT read inventory
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b3';

do $$
begin
  assert (select count(*) from public.products) = 0, 'Staff must NOT see inventory products';
  assert (select count(*) from public.variant_costs) = 0, 'Staff must NOT see variant_costs';
end $$;

rollback;
