-- =============================================================================
-- DarziDesk — Phase 3 Customers & Measurements RLS + Versioning Tests
-- Run inside Supabase SQL Editor (rolls back cleanly).
-- =============================================================================

begin;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-0000000000c1', 'm_sales@test.local', '{"full_name":"M Sales"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000c2', 'm_staff@test.local', '{"full_name":"M Staff"}'::jsonb)
on conflict (id) do nothing;

update public.profiles set role = 'sales' where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set role = 'staff' where id = '00000000-0000-0000-0000-0000000000c2';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

do $$
declare
  v_cust uuid;
  v_tpl uuid := (select id from public.measurement_templates where slug = 'shirt');
  v_chest uuid := (select id from public.measurement_fields where template_id = v_tpl and field_key = 'chest');
  v_r1 jsonb;
  v_r2 jsonb;
  v_upd_count integer;
  v_failed boolean := false;
begin
  assert (select count(*) from public.measurement_templates) >= 8, 'All 8 default garment templates must be seeded';

  insert into public.customers (name, phone, address) values ('Vikram Mehta', '9811100001', 'Bandra West') returning id into v_cust;

  v_r1 := public.save_measurement_version(
    v_cust, null, v_tpl, 'regular', '{"collar":"Spread"}'::jsonb, 'v1 note',
    jsonb_build_array(jsonb_build_object('field_id', v_chest, 'value_in', 40.0, 'warning_acknowledged', false)),
    'in'
  );
  assert (v_r1 ->> 'version_no')::int = 1, 'First save must be version 1';

  v_r2 := public.save_measurement_version(
    v_cust, null, v_tpl, 'slim', '{"collar":"Mandarin"}'::jsonb, 'v2 note',
    jsonb_build_array(jsonb_build_object('field_id', v_chest, 'value_in', 41.5, 'warning_acknowledged', false)),
    'in'
  );
  assert (v_r2 ->> 'version_no')::int = 2, 'Second save must create version 2 without overwriting v1';

  -- Immutability check: updating measurement_values MUST affect 0 rows under RLS
  update public.measurement_values set value_in = 39 where measurement_set_id = (v_r1 ->> 'measurement_set_id')::uuid;
  get diagnostics v_upd_count = row_count;
  assert v_upd_count = 0, 'measurement_values UPDATE must affect 0 rows under RLS';

  -- Sales cannot create templates (Owner only)
  v_failed := false;
  begin
    perform public.upsert_measurement_template(null, 'Cape', 'upper_female', '[]'::jsonb, 99);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Sales must be blocked from creating measurement templates';
end $$;

-- Immutability trigger also blocks UPDATE even when bypassing RLS
reset role;
do $$
declare v_failed boolean := false;
begin
  begin update public.measurement_values set value_in = 39 where true; exception when others then v_failed := true; end;
  assert v_failed, 'measurement_values trigger must block UPDATE even when bypassing RLS';
end $$;
set local role authenticated;

-- Staff cannot browse customer directory directly
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';

do $$
begin
  assert (select count(*) from public.customers) = 0, 'Staff must NOT browse customer directory';
end $$;

rollback;
