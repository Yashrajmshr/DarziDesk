-- =============================================================================
-- DarziDesk — Phase 4 Service Orders, Stages, Rework & Staff Isolation Tests
-- Run inside Supabase SQL Editor (rolls back cleanly).
-- =============================================================================

begin;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-0000000000d1', 'ord_owner@test.local', '{"full_name":"Ord Owner"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000d2', 'ord_sales@test.local', '{"full_name":"Ord Sales"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000d3', 'ord_tailor_a@test.local', '{"full_name":"Tailor A"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000d4', 'ord_tailor_b@test.local', '{"full_name":"Tailor B"}'::jsonb)
on conflict (id) do nothing;

update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-0000000000d1';
update public.profiles set role = 'sales' where id = '00000000-0000-0000-0000-0000000000d2';
update public.profiles set role = 'staff' where id in ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000d4');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d2';

do $$
declare
  v_cust uuid;
  v_res jsonb;
  v_job1 uuid;
  v_job2 uuid;
  v_cut uuid := (select id from public.workflow_stages where order_type = 'stitching' and code = 'cutting');
  v_booked uuid := (select id from public.workflow_stages where order_type = 'stitching' and code = 'booked');
  v_failed boolean := false;
begin
  assert (select count(*) from public.workflow_stages where order_type = 'stitching') = 12, 'Stitching must have 12 default stages';
  assert (select count(*) from public.workflow_stages where order_type = 'alteration') = 6, 'Alteration must have 6 default stages';
  assert (select count(*) from public.workflow_stages where order_type = 'dry_clean') = 10, 'Dry clean must have 10 default stages';

  insert into public.customers (name, phone) values ('Test Order Cust', '9800001234') returning id into v_cust;

  v_res := public.create_service_order(
    v_cust, 'Mixed test order',
    jsonb_build_array(
      jsonb_build_object('order_type', 'stitching', 'garment_name', 'Linen Shirt', 'due_date', current_date + 5, 'unit_price_paise', 150000, 'assigned_staff_id', '00000000-0000-0000-0000-0000000000d3'),
      jsonb_build_object('order_type', 'dry_clean', 'garment_name', 'Silk Saree', 'due_date', current_date + 2, 'unit_price_paise', 45000, 'assigned_staff_id', '00000000-0000-0000-0000-0000000000d4')
    )
  );
  v_job1 := ((v_res -> 'job_ids') ->> 0)::uuid;
  v_job2 := ((v_res -> 'job_ids') ->> 1)::uuid;

  -- Move job1 forward to Cutting
  perform public.transition_job_stage(v_job1, v_cut, 'stage_change', '', 'Sent for cutting');

  -- Moving backward WITHOUT reason MUST fail
  begin
    perform public.transition_job_stage(v_job1, v_booked, 'rework', '', '');
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Rework without reason must be blocked';

  -- Moving backward WITH reason succeeds
  perform public.transition_job_stage(v_job1, v_booked, 'rework', 'Wrong collar fabric selected', '');
  assert (select special_state from public.service_jobs where id = v_job1) = 'rework', 'Job must enter rework state';
end $$;

-- Tailor A sees ONLY job1 and ZERO prices!
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d3';

do $$
begin
  assert (select count(*) from public.service_jobs) = 1, 'Tailor A must see only 1 assigned job';
  assert (select count(*) from public.service_job_prices) = 0, 'Tailor A must NOT see service_job_prices';
  assert (select count(*) from public.vendor_dispatch_costs) = 0, 'Tailor A must NOT see vendor costs';
end $$;

rollback;
