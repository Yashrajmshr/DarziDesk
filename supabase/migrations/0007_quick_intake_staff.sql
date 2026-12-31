-- =============================================================================
-- DarziDesk — Migration 0007: Staff Quick Intake Desk (Gents / Ladies + Auto
-- Customer Type + Integrated Measurements & Service Booking)
-- Target: PostgreSQL 15+ (Supabase)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ADD gender_category TO measurement_templates & service_jobs
-- -----------------------------------------------------------------------------
alter table public.measurement_templates
  add column if not exists gender_category text not null default 'unisex'
  check (gender_category in ('gents', 'ladies', 'unisex'));

update public.measurement_templates
set gender_category = case
  when slug in ('shirt', 'trouser', 'suit-blazer', 'kurta', 'sherwani') then 'gents'
  when slug in ('blouse', 'salwar', 'lehenga') then 'ladies'
  when diagram_key in ('upper_female', 'full_female') then 'ladies'
  when diagram_key in ('upper_male', 'full_male') then 'gents'
  else 'unisex'
end;

alter table public.service_jobs
  add column if not exists gender_category text not null default 'unisex'
  check (gender_category in ('gents', 'ladies', 'unisex'));

-- -----------------------------------------------------------------------------
-- 2. UPDATE upsert_measurement_template TO SUPPORT gender_category
-- -----------------------------------------------------------------------------
drop function if exists public.upsert_measurement_template(uuid, text, text, jsonb, integer);

create or replace function public.upsert_measurement_template(
  p_id uuid,
  p_name text,
  p_diagram_key text,
  p_style_options_schema jsonb,
  p_sort_order integer default 0,
  p_gender_category text default 'unisex'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_slug text := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g');
  v_gender text := case
    when p_gender_category in ('gents', 'ladies', 'unisex') then p_gender_category
    else 'unisex'
  end;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can manage measurement templates';
  end if;

  if p_id is null then
    insert into public.measurement_templates (name, slug, diagram_key, style_options_schema, sort_order, gender_category)
    values (trim(p_name), v_slug, p_diagram_key, coalesce(p_style_options_schema, '[]'::jsonb), p_sort_order, v_gender)
    returning id into v_id;
  else
    update public.measurement_templates
    set
      name = trim(p_name),
      diagram_key = p_diagram_key,
      style_options_schema = coalesce(p_style_options_schema, style_options_schema),
      sort_order = p_sort_order,
      gender_category = v_gender
    where id = p_id
    returning id into v_id;
  end if;

  perform public.log_audit(
    'measurement_template.saved',
    'measurement_templates',
    v_id::text,
    jsonb_build_object('name', p_name, 'gender_category', v_gender)
  );
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. HELPER: NORMALIZE PHONE DIGITS & CLASSIFY CUSTOMER TYPE
-- -----------------------------------------------------------------------------
create or replace function public.normalize_phone_digits(p_phone text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when char_length(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')) = 12
      and left(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 2) = '91'
      then substr(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 3)
    else regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
  end
$$;

create or replace function public.classify_customer_type(p_order_count integer)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_order_count, 0) >= 3 then 'regular'
    when coalesce(p_order_count, 0) >= 1 then 'returning'
    else 'new'
  end
$$;

-- -----------------------------------------------------------------------------
-- 4. RPC: LOOKUP CUSTOMER BY PHONE (Safe for Staff — NO prices/dues/billing!)
-- -----------------------------------------------------------------------------
create or replace function public.lookup_customer_by_phone(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_active boolean;
  v_digits text;
  v_customer record;
  v_order_count integer := 0;
  v_last_meas jsonb := '[]'::jsonb;
begin
  select is_active into v_active from public.profiles where id = auth.uid();
  if coalesce(v_active, false) = false then
    raise exception 'Permission denied: active staff account required';
  end if;

  v_digits := public.normalize_phone_digits(p_phone);
  if char_length(v_digits) < 7 then
    return jsonb_build_object(
      'found', false,
      'order_count', 0,
      'customer_type', 'new',
      'last_measurements', '[]'::jsonb
    );
  end if;

  select id, name, phone
  into v_customer
  from public.customers
  where public.normalize_phone_digits(phone) = v_digits
  limit 1;

  if v_customer.id is null then
    return jsonb_build_object(
      'found', false,
      'order_count', 0,
      'customer_type', 'new',
      'last_measurements', '[]'::jsonb
    );
  end if;

  select count(*)::integer
  into v_order_count
  from public.service_orders
  where customer_id = v_customer.id
    and status <> 'cancelled';

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  into v_last_meas
  from (
    select distinct on (ms.template_id)
      ms.id as measurement_set_id,
      ms.template_id,
      ms.version_no,
      ms.fit_preference,
      ms.style_options,
      ms.notes,
      ms.created_at,
      coalesce(
        (
          select jsonb_object_agg(mv.field_id::text, mv.value_in)
          from public.measurement_values mv
          where mv.measurement_set_id = ms.id
        ),
        '{}'::jsonb
      ) as values_in
    from public.measurement_sets ms
    where ms.customer_id = v_customer.id
      and ms.member_id is null
    order by ms.template_id, ms.version_no desc, ms.created_at desc
  ) t;

  return jsonb_build_object(
    'found', true,
    'customer_id', v_customer.id,
    'name', v_customer.name,
    'phone', v_customer.phone,
    'order_count', v_order_count,
    'customer_type', public.classify_customer_type(v_order_count),
    'last_measurements', v_last_meas
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. RPC: QUICK INTAKE SUBMIT (Atomic; safe for Staff/Sales/Manager/Owner)
-- Creates/reuses customer by phone, optionally saves a new immutable measurement
-- version, creates order + tagged job (price = 0 for billing desk to price),
-- intake condition notes/signature, and timeline event.
-- -----------------------------------------------------------------------------
create or replace function public.quick_intake_submit(
  p_name text,
  p_phone text,
  p_order_type text,
  p_gender_category text,
  p_garment_name text,
  p_due_date date default null,
  p_priority text default 'normal',
  p_notes text default '',
  p_template_id uuid default null,
  p_fit_preference text default 'regular',
  p_style_options jsonb default '{}'::jsonb,
  p_measurement_notes text default '',
  p_measurement_values jsonb default '[]'::jsonb,
  p_entered_unit text default 'in',
  p_intake jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_active boolean;
  v_actor_name text;
  v_name text := trim(coalesce(p_name, ''));
  v_phone_raw text := trim(coalesce(p_phone, ''));
  v_digits text;
  v_customer_id uuid;
  v_cust_name text;
  v_prior_order_count integer := 0;
  v_customer_type text;
  v_meas_set_id uuid := null;
  v_meas_ver integer := null;
  v_val jsonb;
  v_order_prefix text;
  v_tag_prefix text;
  v_order_no text;
  v_tag text;
  v_order_id uuid;
  v_job_id uuid;
  v_qr_token text;
  v_first_stage_id uuid;
  v_due date := coalesce(p_due_date, (current_date + 3));
  v_gender text;
  v_garment text := trim(coalesce(p_garment_name, ''));
  v_assigned uuid := null;
begin
  select role, is_active, full_name
  into v_role, v_active, v_actor_name
  from public.profiles
  where id = auth.uid();

  if coalesce(v_active, false) = false or v_role is null then
    raise exception 'Permission denied: active account required';
  end if;

  if char_length(v_name) < 2 then
    raise exception 'Enter customer name (at least 2 characters)';
  end if;

  v_digits := public.normalize_phone_digits(v_phone_raw);
  if char_length(v_digits) < 7 then
    raise exception 'Enter a valid mobile number (at least 7 digits)';
  end if;

  if p_order_type not in ('stitching', 'alteration', 'dry_clean') then
    raise exception 'Invalid service type';
  end if;

  v_gender := case
    when p_gender_category in ('gents', 'ladies', 'unisex') then p_gender_category
    else 'unisex'
  end;

  if char_length(v_garment) < 2 then
    raise exception 'Enter or select a garment name (at least 2 characters)';
  end if;

  -- Serialize concurrent intake on the same phone number
  perform pg_advisory_xact_lock(hashtext('intake_phone:' || v_digits));

  select id, name
  into v_customer_id, v_cust_name
  from public.customers
  where public.normalize_phone_digits(phone) = v_digits
  limit 1;

  if v_customer_id is null then
    insert into public.customers (name, phone, created_by)
    values (v_name, v_digits, auth.uid())
    returning id, name into v_customer_id, v_cust_name;
    v_prior_order_count := 0;
  else
    select count(*)::integer
    into v_prior_order_count
    from public.service_orders
    where customer_id = v_customer_id
      and status <> 'cancelled';
  end if;

  v_customer_type := public.classify_customer_type(v_prior_order_count);

  -- Optional immutable measurement version
  if p_template_id is not null and jsonb_array_length(coalesce(p_measurement_values, '[]'::jsonb)) > 0 then
    perform pg_advisory_xact_lock(
      hashtext(v_customer_id::text || ':self:' || p_template_id::text)
    );

    select coalesce(max(version_no), 0) + 1
    into v_meas_ver
    from public.measurement_sets
    where customer_id = v_customer_id
      and member_id is null
      and template_id = p_template_id;

    insert into public.measurement_sets (
      customer_id, member_id, template_id, version_no, fit_preference, style_options, notes, taken_by
    )
    values (
      v_customer_id,
      null,
      p_template_id,
      v_meas_ver,
      case when p_fit_preference in ('slim', 'regular', 'loose') then p_fit_preference else 'regular' end,
      coalesce(p_style_options, '{}'::jsonb),
      coalesce(trim(p_measurement_notes), ''),
      auth.uid()
    )
    returning id into v_meas_set_id;

    for v_val in select * from jsonb_array_elements(p_measurement_values)
    loop
      insert into public.measurement_values (
        measurement_set_id, field_id, value_in, entered_unit, warning_acknowledged
      )
      values (
        v_meas_set_id,
        (v_val ->> 'field_id')::uuid,
        (v_val ->> 'value_in')::numeric,
        case when p_entered_unit in ('in', 'cm') then p_entered_unit else 'in' end,
        coalesce((v_val ->> 'warning_acknowledged')::boolean, false)
      );
    end loop;
  end if;

  -- Create service order + single tagged job
  select order_prefix, tag_prefix
  into v_order_prefix, v_tag_prefix
  from public.shop_settings
  where id = 1;

  select id into v_first_stage_id
  from public.workflow_stages
  where order_type = p_order_type and is_active = true
  order by sort_order asc
  limit 1;

  if v_first_stage_id is null then
    raise exception 'No active workflow stage configured for %', p_order_type;
  end if;

  v_order_no := public.next_doc_number(coalesce(v_order_prefix, 'ORD'), 4);
  v_tag := public.next_doc_number(coalesce(v_tag_prefix, 'TAG'), 4);

  -- Staff who takes the order gets auto-assigned so they can track & print it in My Jobs
  if v_role = 'staff' then
    v_assigned := auth.uid();
  end if;

  insert into public.service_orders (order_no, customer_id, customer_name_snapshot, notes, created_by)
  values (v_order_no, v_customer_id, v_cust_name, coalesce(trim(p_notes), ''), auth.uid())
  returning id into v_order_id;

  insert into public.service_jobs (
    order_id, tag_number, order_type, gender_category, garment_name,
    measurement_set_id, current_stage_id, priority, due_date, assigned_staff_id, notes
  )
  values (
    v_order_id,
    v_tag,
    p_order_type,
    v_gender,
    v_garment,
    v_meas_set_id,
    v_first_stage_id,
    case when p_priority = 'urgent' then 'urgent' else 'normal' end,
    v_due,
    v_assigned,
    coalesce(trim(p_notes), '')
  )
  returning id, qr_token into v_job_id, v_qr_token;

  -- Protected price placeholder (Sales / Manager / Owner prices at billing)
  insert into public.service_job_prices (job_id, unit_price_paise, tax_rate_bps)
  values (v_job_id, 0, 1800);

  -- Optional intake condition notes / signature (stains, tears, missing buttons)
  if p_intake is not null and (
    coalesce(trim(p_intake ->> 'stains'), '') <> ''
    or coalesce(trim(p_intake ->> 'tears'), '') <> ''
    or coalesce(trim(p_intake ->> 'missing_buttons'), '') <> ''
    or coalesce(trim(p_intake ->> 'other_notes'), '') <> ''
    or coalesce(p_intake ->> 'signature_url', '') <> ''
  ) then
    insert into public.job_intake_conditions (
      job_id, stains, tears, missing_buttons, other_notes,
      signature_storage_path, signature_url, signed_at, recorded_by
    )
    values (
      v_job_id,
      coalesce(trim(p_intake ->> 'stains'), ''),
      coalesce(trim(p_intake ->> 'tears'), ''),
      coalesce(trim(p_intake ->> 'missing_buttons'), ''),
      coalesce(trim(p_intake ->> 'other_notes'), ''),
      coalesce(p_intake ->> 'signature_storage_path', ''),
      coalesce(p_intake ->> 'signature_url', ''),
      case when coalesce(p_intake ->> 'signature_url', '') <> '' then now() else null end,
      auth.uid()
    );
  end if;

  insert into public.job_events (job_id, event_type, to_stage_id, note, actor_id, actor_name)
  values (
    v_job_id,
    'created',
    v_first_stage_id,
    'Quick intake booked (' || v_tag || ' · ' || initcap(v_gender) || ' · ' || v_garment || ')',
    auth.uid(),
    coalesce(v_actor_name, '')
  );

  if v_assigned is not null then
    insert into public.job_stage_assignments (job_id, stage_id, staff_id, assigned_by)
    values (v_job_id, v_first_stage_id, v_assigned, auth.uid())
    on conflict (job_id, stage_id) do update set staff_id = excluded.staff_id;
  end if;

  perform public.log_audit(
    'quick_intake.created',
    'service_orders',
    v_order_id::text,
    jsonb_build_object(
      'order_no', v_order_no,
      'tag_number', v_tag,
      'customer_id', v_customer_id,
      'customer_type', v_customer_type,
      'order_type', p_order_type,
      'gender_category', v_gender,
      'garment_name', v_garment,
      'measurement_set_id', v_meas_set_id
    )
  );

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_no', v_order_no,
    'job_id', v_job_id,
    'tag_number', v_tag,
    'qr_token', v_qr_token,
    'customer_id', v_customer_id,
    'customer_name', v_cust_name,
    'customer_type', v_customer_type,
    'order_count', v_prior_order_count,
    'measurement_set_id', v_meas_set_id,
    'measurement_version_no', v_meas_ver,
    'order_type', p_order_type,
    'gender_category', v_gender,
    'garment_name', v_garment,
    'due_date', v_due
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. SECURITY HARDENING (Match 0006 policy: authenticated ONLY, no anon/public)
-- -----------------------------------------------------------------------------
revoke all on function public.upsert_measurement_template(uuid, text, text, jsonb, integer, text) from public, anon;
revoke all on function public.normalize_phone_digits(text) from public, anon;
revoke all on function public.classify_customer_type(integer) from public, anon;
revoke all on function public.lookup_customer_by_phone(text) from public, anon;
revoke all on function public.quick_intake_submit(text, text, text, text, text, date, text, text, uuid, text, jsonb, text, jsonb, text, jsonb) from public, anon;

grant execute on function public.upsert_measurement_template(uuid, text, text, jsonb, integer, text) to authenticated;
grant execute on function public.lookup_customer_by_phone(text) to authenticated;
grant execute on function public.quick_intake_submit(text, text, text, text, text, date, text, text, uuid, text, jsonb, text, jsonb, text, jsonb) to authenticated;
