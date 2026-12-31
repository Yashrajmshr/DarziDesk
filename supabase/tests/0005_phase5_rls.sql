-- =============================================================================
-- DarziDesk — Phase 5 Billing, Stock Deduction, Idempotency & Delivery Block Tests
-- Run inside Supabase SQL Editor (rolls back cleanly).
-- =============================================================================

begin;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-0000000000e1', 'bill_owner@test.local', '{"full_name":"Bill Owner"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000e2', 'bill_sales@test.local', '{"full_name":"Bill Sales"}'::jsonb)
on conflict (id) do nothing;

update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-0000000000e1';
update public.profiles set role = 'sales' where id = '00000000-0000-0000-0000-0000000000e2';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';

do $$
declare
  v_cat uuid := (select id from public.categories where item_kind = 'garment' limit 1);
  v_prod jsonb;
  v_vid uuid;
  v_cust uuid;
  v_ord jsonb;
  v_job uuid;
  v_inv jsonb;
  v_dup jsonb;
  v_inv_id uuid;
  v_delivered uuid := (select id from public.workflow_stages where order_type = 'stitching' and is_terminal = true limit 1);
  v_bal bigint;
  v_failed boolean := false;
begin
  -- Seed product with 10 pcs
  v_prod := public.create_product_with_variant(
    jsonb_build_object('name', 'Billing Test Shirt', 'category_id', v_cat, 'product_type', 'ready_made', 'unit', 'piece'),
    jsonb_build_object('sku', 'BILL-SHRT-01', 'sell_price_paise', 100000, 'cost_paise', 60000, 'opening_qty', 10)
  );
  v_vid := (v_prod ->> 'variant_id')::uuid;

  insert into public.customers (name, phone) values ('Billing Cust', '9800005678') returning id into v_cust;

  v_ord := public.create_service_order(
    v_cust, 'Bill test',
    jsonb_build_array(jsonb_build_object('order_type', 'stitching', 'garment_name', 'Kurta', 'due_date', current_date + 3, 'unit_price_paise', 100000))
  );
  v_job := ((v_ord -> 'job_ids') ->> 0)::uuid;

  -- Mixed bill: 2 shirts + 1 stitching job, partial cash advance ₹500
  v_inv := public.create_invoice_atomic(
    'tax_invoice', v_cust, '27', 0, 'Mixed bill',
    jsonb_build_array(
      jsonb_build_object('line_type', 'retail', 'variant_id', v_vid, 'description', 'Billing Test Shirt', 'qty', 2, 'unit', 'piece', 'unit_price_paise', 100000, 'tax_rate_bps', 1200),
      jsonb_build_object('line_type', 'service_job', 'job_id', v_job, 'description', 'Kurta stitching', 'qty', 1, 'unit', 'piece', 'unit_price_paise', 100000, 'tax_rate_bps', 1800)
    ),
    jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paise', 50000)),
    'idem-key-test-1'
  );
  v_inv_id := (v_inv ->> 'invoice_id')::uuid;

  -- Verify idempotency prevents duplicate bill
  v_dup := public.create_invoice_atomic(
    'tax_invoice', v_cust, '27', 0, 'Retry',
    jsonb_build_array(jsonb_build_object('line_type', 'retail', 'variant_id', v_vid, 'description', 'X', 'qty', 1, 'unit_price_paise', 100000, 'tax_rate_bps', 1200)),
    '[]'::jsonb,
    'idem-key-test-1'
  );
  assert (v_dup ->> 'duplicate')::boolean = true, 'Idempotency key must prevent duplicate bill';

  -- Stock must now be 8 pcs
  assert (select on_hand_qty from public.variant_stock_levels where variant_id = v_vid) = 8, 'POS sale must deduct 2 pcs from ledger';

  -- Delivery MUST be blocked while balance > 0
  begin
    perform public.transition_job_stage(v_job, v_delivered, 'stage_change', '', '');
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Delivery must be blocked when invoice balance is unpaid';

  -- Pay remaining balance -> delivery succeeds!
  select balance_paise into v_bal from public.invoice_balances_v where invoice_id = v_inv_id;
  perform public.record_invoice_payment(v_inv_id, 'upi', v_bal, 'UPI12345', 'Final balance');
  perform public.transition_job_stage(v_job, v_delivered, 'stage_change', '', 'Delivered after payment');
  assert (select delivered_at from public.service_jobs where id = v_job) is not null, 'Delivery must succeed once fully paid';
end $$;

-- Sales CANNOT see invoice_item_costs!
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e2';
do $$
begin
  assert (select count(*) from public.invoice_item_costs) = 0, 'Sales must NOT see invoice_item_costs';
end $$;

rollback;
