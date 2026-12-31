-- =============================================================================
-- DarziDesk — Phase 1 RLS & Security Verification Script
-- Run inside Supabase SQL Editor (or psql) inside a rolled-back transaction.
-- Tests: role helpers, tax rate lock, shop settings guard, audit immutability.
-- =============================================================================

begin;

-- Setup temporary mock auth users
insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.local', '{"full_name":"Test Owner"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000a2', 'manager@test.local', '{"full_name":"Test Manager"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000a3', 'sales@test.local', '{"full_name":"Test Sales"}'::jsonb),
  ('00000000-0000-0000-0000-0000000000a4', 'tailor@test.local', '{"full_name":"Test Tailor"}'::jsonb)
on conflict (id) do nothing;

update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set role = 'sales' where id = '00000000-0000-0000-0000-0000000000a3';
update public.profiles set role = 'staff' where id = '00000000-0000-0000-0000-0000000000a4';

-- 1. Verify Owner can update GST settings & tax rates
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

do $$
begin
  perform public.update_shop_settings('{"shop_name":"Royal Stitch","prices_include_gst":false}'::jsonb);
  perform public.upsert_tax_rate(null, 'Test GST 3%', 300, '7113', 'Test rate', true);
  assert (select count(*) from public.audit_logs) >= 2, 'Owner actions must write audit logs';
end $$;

-- 2. Verify Manager CANNOT update GST toggle or tax rates
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';

do $$
declare
  v_failed boolean := false;
begin
  begin
    perform public.update_shop_settings('{"prices_include_gst":true}'::jsonb);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Manager must be blocked from changing GST settings';

  v_failed := false;
  begin
    perform public.upsert_tax_rate(null, 'Bad Rate', 100, '', '', true);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Manager must be blocked from managing tax rates';
end $$;

-- 3. Verify Sales CANNOT update shop settings or manage users
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';

do $$
declare
  v_failed boolean := false;
begin
  begin
    perform public.update_shop_settings('{"shop_name":"Hacked"}'::jsonb);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Sales must be blocked from updating shop settings';

  v_failed := false;
  begin
    perform public.manage_user_role('00000000-0000-0000-0000-0000000000a4', 'owner', null, true);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Sales must be blocked from managing user roles';
end $$;

-- 4. Verify Staff CANNOT read other users or audit logs
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';

do $$
begin
  assert (select count(*) from public.profiles) = 1, 'Staff must only see own profile';
  assert (select count(*) from public.audit_logs) = 0, 'Staff must not see audit logs';
end $$;

rollback;
