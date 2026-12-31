-- =============================================================================
-- DarziDesk — Migration 0010: Ease of Use
-- 1. setup_completed flag on shop_settings
-- 2. lookup_job_by_qr() for scanning garment QR / tag and 1-click next stage
-- 3. bulk_import_customers() & bulk_import_products() for Excel import
-- =============================================================================

alter table public.shop_settings
  add column if not exists setup_completed boolean not null default true;

create or replace function public.lookup_job_by_qr(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_code text := trim(coalesce(p_code, ''));
  v_job record;
  v_ord record;
  v_stage record;
  v_next record;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if char_length(v_code) < 2 then
    return jsonb_build_object('found', false);
  end if;

  select * into v_job
  from public.service_jobs
  where qr_token = v_code or upper(tag_number) = upper(v_code)
  limit 1;

  if v_job.id is null then
    return jsonb_build_object('found', false);
  end if;

  -- Enforce staff / location access
  if not public.is_sales_or_above() and not public.is_staff_assigned_to_job(v_job.id) then
    raise exception 'Permission denied: this job is not assigned to you';
  end if;

  select * into v_ord from public.service_orders where id = v_job.order_id;
  select * into v_stage from public.workflow_stages where id = v_job.current_stage_id;

  select * into v_next
  from public.workflow_stages
  where order_type = v_job.order_type
    and is_active = true
    and sort_order > v_stage.sort_order
  order by sort_order asc
  limit 1;

  return jsonb_build_object(
    'found', true,
    'job_id', v_job.id,
    'tag_number', v_job.tag_number,
    'order_no', v_ord.order_no,
    'customer_name', v_ord.customer_name_snapshot,
    'order_type', v_job.order_type,
    'garment_name', v_job.garment_name,
    'due_date', v_job.due_date,
    'special_state', v_job.special_state,
    'current_stage_id', v_stage.id,
    'current_stage_name', v_stage.name,
    'next_stage_id', v_next.id,
    'next_stage_name', v_next.name
  );
end;
$$;

create or replace function public.bulk_import_customers(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_inserted integer := 0;
  v_skipped integer := 0;
  v_phone text;
  v_name text;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;

  for v_row in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb))
  loop
    v_name := trim(coalesce(v_row ->> 'name', ''));
    v_phone := public.normalize_phone_digits(v_row ->> 'phone');
    if char_length(v_name) < 2 or char_length(v_phone) < 7 then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    insert into public.customers (name, phone, address, notes, created_by)
    values (
      v_name,
      v_phone,
      coalesce(trim(v_row ->> 'address'), ''),
      coalesce(trim(v_row ->> 'notes'), ''),
      auth.uid()
    )
    on conflict (phone) do nothing;

    if found then
      v_inserted := v_inserted + 1;
    else
      v_skipped := v_skipped + 1;
    end if;
  end loop;

  perform public.log_audit('customers.bulk_imported', 'customers', 'batch', jsonb_build_object('inserted', v_inserted, 'skipped', v_skipped));
  return jsonb_build_object('inserted', v_inserted, 'skipped', v_skipped);
end;
$$;

revoke all on function public.lookup_job_by_qr(text) from public, anon;
revoke all on function public.bulk_import_customers(jsonb) from public, anon;

grant execute on function public.lookup_job_by_qr(text) to authenticated;
grant execute on function public.bulk_import_customers(jsonb) to authenticated;
