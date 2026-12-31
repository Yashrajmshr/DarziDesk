-- =============================================================================
-- DarziDesk — Phase 4: Service Orders, Configurable Stages, Intake Damage &
-- Signatures, Staff Assignments, Timeline Events & Outside Vendor Tracking
-- Target: PostgreSQL 15+ (Supabase)
-- Prices live in service_job_prices (Sales/Manager/Owner ONLY).
-- Vendor costs live in vendor_dispatch_costs (Owner/Manager ONLY).
-- Staff see ONLY jobs assigned to them — zero prices, costs, or billing totals.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. WORKFLOW STAGES (Owner can rename, add, reorder)
-- -----------------------------------------------------------------------------
create table if not exists public.workflow_stages (
  id uuid primary key default gen_random_uuid(),
  order_type text not null check (order_type in ('stitching', 'alteration', 'dry_clean')),
  name text not null check (char_length(trim(name)) >= 1),
  code text not null,
  color_hex text not null default '#0f766e',
  sort_order integer not null,
  is_terminal boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_type, code)
);

-- Seed exact default stages per order type
insert into public.workflow_stages (order_type, name, code, color_hex, sort_order, is_terminal)
values
  -- Stitching (12 stages)
  ('stitching', 'Booked', 'booked', '#64748b', 1, false),
  ('stitching', 'Measured', 'measured', '#0ea5e9', 2, false),
  ('stitching', 'Fabric ready', 'fabric_ready', '#6366f1', 3, false),
  ('stitching', 'Cutting', 'cutting', '#8b5cf6', 4, false),
  ('stitching', 'Stitching', 'stitching', '#a855f7', 5, false),
  ('stitching', 'Finishing', 'finishing', '#d946ef', 6, false),
  ('stitching', 'Trial', 'trial', '#f59e0b', 7, false),
  ('stitching', 'Alteration (if needed)', 'alteration_needed', '#f97316', 8, false),
  ('stitching', 'Quality check', 'quality_check', '#14b8a6', 9, false),
  ('stitching', 'Ironing', 'ironing', '#06b6d4', 10, false),
  ('stitching', 'Ready', 'ready', '#10b981', 11, false),
  ('stitching', 'Delivered', 'delivered', '#047857', 12, true),
  -- Alteration (6 stages)
  ('alteration', 'Received', 'received', '#64748b', 1, false),
  ('alteration', 'Marked', 'marked', '#0ea5e9', 2, false),
  ('alteration', 'Altering', 'altering', '#a855f7', 3, false),
  ('alteration', 'Quality check', 'quality_check', '#14b8a6', 4, false),
  ('alteration', 'Ready', 'ready', '#10b981', 5, false),
  ('alteration', 'Delivered', 'delivered', '#047857', 6, true),
  -- Dry clean (10 stages)
  ('dry_clean', 'Received', 'received', '#64748b', 1, false),
  ('dry_clean', 'Inspected', 'inspected', '#0ea5e9', 2, false),
  ('dry_clean', 'Tagged', 'tagged', '#6366f1', 3, false),
  ('dry_clean', 'Cleaning', 'cleaning', '#8b5cf6', 4, false),
  ('dry_clean', 'Drying', 'drying', '#06b6d4', 5, false),
  ('dry_clean', 'Pressing', 'pressing', '#f59e0b', 6, false),
  ('dry_clean', 'Quality check', 'quality_check', '#14b8a6', 7, false),
  ('dry_clean', 'Packed', 'packed', '#0ea5e9', 8, false),
  ('dry_clean', 'Ready', 'ready', '#10b981', 9, false),
  ('dry_clean', 'Delivered', 'delivered', '#047857', 10, true)
on conflict (order_type, code) do nothing;

-- -----------------------------------------------------------------------------
-- 2. SERVICE ORDERS & JOBS (Price-free core row so Staff can read safely!)
-- -----------------------------------------------------------------------------
create table if not exists public.service_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  customer_id uuid not null references public.customers (id),
  customer_name_snapshot text not null default '',
  invoice_id uuid, -- linked in Phase 5 Billing
  status text not null check (status in ('active', 'completed', 'cancelled')) default 'active',
  notes text not null default '',
  created_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.service_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.service_orders (id) on delete cascade,
  tag_number text not null unique,
  qr_token text not null unique default encode(gen_random_bytes(12), 'hex'),
  order_type text not null check (order_type in ('stitching', 'alteration', 'dry_clean')),
  garment_name text not null check (char_length(trim(garment_name)) >= 2),
  member_id uuid references public.customer_members (id) on delete set null,
  measurement_set_id uuid references public.measurement_sets (id) on delete set null,
  current_stage_id uuid not null references public.workflow_stages (id),
  special_state text not null check (special_state in ('none', 'on_hold', 'cancelled', 'rework')) default 'none',
  rework_reason text not null default '',
  priority text not null check (priority in ('normal', 'urgent')) default 'normal',
  trial_date date,
  due_date date not null,
  delivered_at timestamptz,
  assigned_staff_id uuid references public.profiles (id),
  notes text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_service_jobs_stage on public.service_jobs (current_stage_id);
create index if not exists idx_service_jobs_due on public.service_jobs (due_date);
create index if not exists idx_service_jobs_staff on public.service_jobs (assigned_staff_id);
create index if not exists idx_service_jobs_tag on public.service_jobs (tag_number);

-- Column-protected price table: Sales, Manager & Owner ONLY (Staff blocked!)
create table if not exists public.service_job_prices (
  job_id uuid primary key references public.service_jobs (id) on delete cascade,
  unit_price_paise bigint not null default 0 check (unit_price_paise >= 0),
  tax_rate_bps integer not null default 1800 check (tax_rate_bps >= 0 and tax_rate_bps <= 5000),
  is_demo boolean not null default false,
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 3. INTAKE CONDITIONS (stains, tears, missing buttons, signature) & PHOTOS
-- -----------------------------------------------------------------------------
create table if not exists public.job_intake_conditions (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.service_jobs (id) on delete cascade,
  stains text not null default '',
  tears text not null default '',
  missing_buttons text not null default '',
  other_notes text not null default '',
  signature_storage_path text not null default '',
  signature_url text not null default '',
  signed_at timestamptz,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.job_photos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.service_jobs (id) on delete cascade,
  kind text not null check (kind in ('intake', 'progress', 'reference', 'issue', 'done')) default 'progress',
  storage_path text not null,
  public_url text not null,
  caption text not null default '',
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 4. STAGE STAFF ASSIGNMENTS & IMMUTABLE JOB TIMELINE EVENTS
-- -----------------------------------------------------------------------------
create table if not exists public.job_stage_assignments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.service_jobs (id) on delete cascade,
  stage_id uuid not null references public.workflow_stages (id),
  staff_id uuid not null references public.profiles (id),
  assigned_by uuid references public.profiles (id),
  assigned_at timestamptz not null default now(),
  unique (job_id, stage_id)
);

create table if not exists public.job_events (
  id bigserial primary key,
  job_id uuid not null references public.service_jobs (id) on delete cascade,
  event_type text not null check (event_type in (
    'created', 'stage_change', 'rework', 'on_hold', 'resumed', 'cancelled',
    'assigned', 'note', 'photo', 'vendor_sent', 'vendor_returned', 'delivered'
  )),
  from_stage_id uuid references public.workflow_stages (id),
  to_stage_id uuid references public.workflow_stages (id),
  reason text not null default '',
  note text not null default '',
  actor_id uuid references public.profiles (id),
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_job_events_job on public.job_events (job_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. OUTSIDE VENDORS & DISPATCHES (Protected vendor cost table)
-- -----------------------------------------------------------------------------
create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  service_type text not null check (service_type in ('dry_clean', 'embroidery', 'dyeing', 'other')) default 'embroidery',
  phone text not null default '',
  address text not null default '',
  notes text not null default '',
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vendor_dispatches (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.service_jobs (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id),
  work_description text not null default '',
  sent_date date not null default current_date,
  due_date date,
  returned_date date,
  status text not null check (status in ('sent', 'returned', 'cancelled')) default 'sent',
  notes text not null default '',
  created_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- Protected vendor cost table: Owner & Manager ONLY!
create table if not exists public.vendor_dispatch_costs (
  dispatch_id uuid primary key references public.vendor_dispatches (id) on delete cascade,
  cost_paise bigint not null default 0 check (cost_paise >= 0)
);

-- updated_at triggers
drop trigger if exists trg_workflow_stages_updated_at on public.workflow_stages;
create trigger trg_workflow_stages_updated_at before update on public.workflow_stages
  for each row execute function public.set_updated_at();

drop trigger if exists trg_service_orders_updated_at on public.service_orders;
create trigger trg_service_orders_updated_at before update on public.service_orders
  for each row execute function public.set_updated_at();

drop trigger if exists trg_service_jobs_updated_at on public.service_jobs;
create trigger trg_service_jobs_updated_at before update on public.service_jobs
  for each row execute function public.set_updated_at();

drop trigger if exists trg_vendors_updated_at on public.vendors;
create trigger trg_vendors_updated_at before update on public.vendors
  for each row execute function public.set_updated_at();

-- Helper: check whether current staff user is assigned to a job
create or replace function public.is_staff_assigned_to_job(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.service_jobs j
    where j.id = p_job_id and j.assigned_staff_id = auth.uid()
  ) or exists (
    select 1 from public.job_stage_assignments a
    where a.job_id = p_job_id and a.staff_id = auth.uid()
  )
$$;

-- Safe staff directory list (for dropdown assignment — returns active staff names & specialties, no emails/phones)
create or replace function public.list_assignable_staff()
returns table (id uuid, full_name text, role text, staff_specialty text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.role, p.staff_specialty
  from public.profiles p
  where p.is_active = true
  order by p.full_name
$$;

-- -----------------------------------------------------------------------------
-- 6. TRANSACTIONAL RPCS
-- -----------------------------------------------------------------------------
create or replace function public.create_service_order(
  p_customer_id uuid,
  p_notes text,
  p_jobs jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_prefix text;
  v_tag_prefix text;
  v_order_no text;
  v_cust_name text;
  v_order_id uuid;
  v_actor_name text;
  v_job jsonb;
  v_job_id uuid;
  v_tag text;
  v_first_stage_id uuid;
  v_order_type text;
  v_job_ids uuid[] := array[]::uuid[];
  v_intake jsonb;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied: only sales, manager, or owner can create service orders';
  end if;

  if jsonb_array_length(coalesce(p_jobs, '[]'::jsonb)) = 0 then
    raise exception 'Add at least one garment job to the order';
  end if;

  select order_prefix, tag_prefix into v_order_prefix, v_tag_prefix from public.shop_settings where id = 1;
  select name into v_cust_name from public.customers where id = p_customer_id;
  if v_cust_name is null then
    raise exception 'Customer not found';
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();
  v_order_no := public.next_doc_number(coalesce(v_order_prefix, 'ORD'), 4);

  insert into public.service_orders (order_no, customer_id, customer_name_snapshot, notes, created_by)
  values (v_order_no, p_customer_id, v_cust_name, coalesce(trim(p_notes), ''), auth.uid())
  returning id into v_order_id;

  for v_job in select * from jsonb_array_elements(p_jobs)
  loop
    v_order_type := v_job ->> 'order_type';
    select id into v_first_stage_id
    from public.workflow_stages
    where order_type = v_order_type and is_active = true
    order by sort_order asc
    limit 1;

    if v_first_stage_id is null then
      raise exception 'No workflow stage configured for type %', v_order_type;
    end if;

    v_tag := public.next_doc_number(coalesce(v_tag_prefix, 'TAG'), 4);

    insert into public.service_jobs (
      order_id, tag_number, order_type, garment_name, member_id, measurement_set_id,
      current_stage_id, priority, trial_date, due_date, assigned_staff_id, notes
    )
    values (
      v_order_id,
      v_tag,
      v_order_type,
      trim(v_job ->> 'garment_name'),
      nullif(v_job ->> 'member_id', '')::uuid,
      nullif(v_job ->> 'measurement_set_id', '')::uuid,
      v_first_stage_id,
      coalesce(nullif(v_job ->> 'priority', ''), 'normal'),
      nullif(v_job ->> 'trial_date', '')::date,
      (v_job ->> 'due_date')::date,
      nullif(v_job ->> 'assigned_staff_id', '')::uuid,
      coalesce(trim(v_job ->> 'notes'), '')
    )
    returning id into v_job_id;

    insert into public.service_job_prices (job_id, unit_price_paise, tax_rate_bps)
    values (
      v_job_id,
      coalesce((v_job ->> 'unit_price_paise')::bigint, 0),
      coalesce((v_job ->> 'tax_rate_bps')::integer, 1800)
    );

    -- Optional intake condition & signature
    v_intake := v_job -> 'intake';
    if v_intake is not null then
      insert into public.job_intake_conditions (
        job_id, stains, tears, missing_buttons, other_notes, signature_storage_path, signature_url, signed_at, recorded_by
      )
      values (
        v_job_id,
        coalesce(trim(v_intake ->> 'stains'), ''),
        coalesce(trim(v_intake ->> 'tears'), ''),
        coalesce(trim(v_intake ->> 'missing_buttons'), ''),
        coalesce(trim(v_intake ->> 'other_notes'), ''),
        coalesce(v_intake ->> 'signature_storage_path', ''),
        coalesce(v_intake ->> 'signature_url', ''),
        case when coalesce(v_intake ->> 'signature_url', '') <> '' then now() else null end,
        auth.uid()
      );
    end if;

    insert into public.job_events (job_id, event_type, to_stage_id, note, actor_id, actor_name)
    values (v_job_id, 'created', v_first_stage_id, 'Job booked (' || v_tag || ')', auth.uid(), coalesce(v_actor_name, ''));

    if nullif(v_job ->> 'assigned_staff_id', '') is not null then
      insert into public.job_stage_assignments (job_id, stage_id, staff_id, assigned_by)
      values (v_job_id, v_first_stage_id, (v_job ->> 'assigned_staff_id')::uuid, auth.uid())
      on conflict (job_id, stage_id) do update set staff_id = excluded.staff_id;
    end if;

    v_job_ids := array_append(v_job_ids, v_job_id);
  end loop;

  perform public.log_audit('service_order.created', 'service_orders', v_order_id::text, jsonb_build_object('order_no', v_order_no, 'job_count', array_length(v_job_ids, 1)));
  return jsonb_build_object('order_id', v_order_id, 'order_no', v_order_no, 'job_ids', v_job_ids);
end;
$$;

-- Stage transition / rework / hold / cancel RPC (Staff allowed ONLY on assigned jobs!)
create or replace function public.transition_job_stage(
  p_job_id uuid,
  p_to_stage_id uuid default null,
  p_action text default 'stage_change',
  p_reason text default '',
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_user_role();
  v_job public.service_jobs;
  v_from_order integer;
  v_to_order integer;
  v_to_terminal boolean;
  v_actor_name text;
  v_assigned_for_stage uuid;
  v_event_type text;
begin
  select * into v_job from public.service_jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found';
  end if;

  if v_role = 'staff' and not public.is_staff_assigned_to_job(p_job_id) then
    raise exception 'Permission denied: you can only update jobs assigned to you';
  end if;

  if v_role = 'staff' and p_action = 'cancelled' then
    raise exception 'Permission denied: only sales, manager, or owner can cancel jobs';
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();

  if p_action = 'on_hold' then
    update public.service_jobs set special_state = 'on_hold' where id = p_job_id;
    insert into public.job_events (job_id, event_type, from_stage_id, reason, note, actor_id, actor_name)
    values (p_job_id, 'on_hold', v_job.current_stage_id, coalesce(trim(p_reason), ''), coalesce(trim(p_note), ''), auth.uid(), coalesce(v_actor_name, ''));
    return;
  elsif p_action = 'resumed' then
    update public.service_jobs set special_state = 'none' where id = p_job_id;
    insert into public.job_events (job_id, event_type, from_stage_id, reason, note, actor_id, actor_name)
    values (p_job_id, 'resumed', v_job.current_stage_id, coalesce(trim(p_reason), ''), coalesce(trim(p_note), ''), auth.uid(), coalesce(v_actor_name, ''));
    return;
  elsif p_action = 'cancelled' then
    update public.service_jobs set special_state = 'cancelled' where id = p_job_id;
    insert into public.job_events (job_id, event_type, from_stage_id, reason, note, actor_id, actor_name)
    values (p_job_id, 'cancelled', v_job.current_stage_id, coalesce(trim(p_reason), ''), coalesce(trim(p_note), ''), auth.uid(), coalesce(v_actor_name, ''));
    return;
  elsif p_action = 'note' then
    if char_length(trim(coalesce(p_note, ''))) = 0 then
      raise exception 'Note cannot be empty';
    end if;
    insert into public.job_events (job_id, event_type, from_stage_id, note, actor_id, actor_name)
    values (p_job_id, 'note', v_job.current_stage_id, trim(p_note), auth.uid(), coalesce(v_actor_name, ''));
    return;
  end if;

  if p_to_stage_id is null then
    raise exception 'Target stage is required';
  end if;

  select sort_order into v_from_order from public.workflow_stages where id = v_job.current_stage_id;
  select sort_order, is_terminal into v_to_order, v_to_terminal
  from public.workflow_stages
  where id = p_to_stage_id and order_type = v_job.order_type;

  if not found then
    raise exception 'Target stage does not belong to this job type';
  end if;

  -- Going backward triggers REWORK and requires a reason
  if p_action = 'rework' or v_to_order < v_from_order then
    if char_length(trim(coalesce(p_reason, ''))) < 3 then
      raise exception 'A rework reason (at least 3 characters) is required when moving a job back to an earlier stage';
    end if;
    v_event_type := 'rework';
    update public.service_jobs
    set current_stage_id = p_to_stage_id, special_state = 'rework', rework_reason = trim(p_reason)
    where id = p_job_id;
  else
    v_event_type := case when v_to_terminal then 'delivered' else 'stage_change' end;
    select staff_id into v_assigned_for_stage
    from public.job_stage_assignments
    where job_id = p_job_id and stage_id = p_to_stage_id;

    update public.service_jobs
    set
      current_stage_id = p_to_stage_id,
      special_state = 'none',
      rework_reason = '',
      delivered_at = case when v_to_terminal then now() else delivered_at end,
      assigned_staff_id = coalesce(v_assigned_for_stage, assigned_staff_id)
    where id = p_job_id;
  end if;

  insert into public.job_events (job_id, event_type, from_stage_id, to_stage_id, reason, note, actor_id, actor_name)
  values (p_job_id, v_event_type, v_job.current_stage_id, p_to_stage_id, coalesce(trim(p_reason), ''), coalesce(trim(p_note), ''), auth.uid(), coalesce(v_actor_name, ''));
end;
$$;

-- Assign staff per stage (Sales/Manager/Owner)
create or replace function public.assign_job_staff(
  p_job_id uuid,
  p_stage_id uuid,
  p_staff_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_name text;
  v_staff_name text;
  v_current_stage uuid;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied: only sales, manager, or owner can assign staff';
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();
  select full_name into v_staff_name from public.profiles where id = p_staff_id;
  select current_stage_id into v_current_stage from public.service_jobs where id = p_job_id;

  insert into public.job_stage_assignments (job_id, stage_id, staff_id, assigned_by)
  values (p_job_id, p_stage_id, p_staff_id, auth.uid())
  on conflict (job_id, stage_id) do update
    set staff_id = excluded.staff_id, assigned_by = auth.uid(), assigned_at = now();

  if v_current_stage = p_stage_id then
    update public.service_jobs set assigned_staff_id = p_staff_id where id = p_job_id;
  end if;

  insert into public.job_events (job_id, event_type, to_stage_id, note, actor_id, actor_name)
  values (p_job_id, 'assigned', p_stage_id, 'Assigned to ' || coalesce(v_staff_name, 'staff'), auth.uid(), coalesce(v_actor_name, ''));
end;
$$;

-- Dispatch job to outside vendor (protected cost)
create or replace function public.dispatch_to_vendor(
  p_job_id uuid,
  p_vendor_id uuid,
  p_work_description text,
  p_due_date date,
  p_cost_paise bigint default 0,
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dispatch_id uuid;
  v_actor_name text;
  v_vendor_name text;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();
  select name into v_vendor_name from public.vendors where id = p_vendor_id;

  insert into public.vendor_dispatches (job_id, vendor_id, work_description, due_date, notes, created_by)
  values (p_job_id, p_vendor_id, coalesce(trim(p_work_description), ''), p_due_date, coalesce(trim(p_notes), ''), auth.uid())
  returning id into v_dispatch_id;

  if public.is_owner_or_manager() then
    insert into public.vendor_dispatch_costs (dispatch_id, cost_paise)
    values (v_dispatch_id, greatest(0, coalesce(p_cost_paise, 0)));
  else
    insert into public.vendor_dispatch_costs (dispatch_id, cost_paise)
    values (v_dispatch_id, 0);
  end if;

  insert into public.job_events (job_id, event_type, note, actor_id, actor_name)
  values (p_job_id, 'vendor_sent', 'Sent to ' || coalesce(v_vendor_name, 'vendor') || ': ' || coalesce(trim(p_work_description), ''), auth.uid(), coalesce(v_actor_name, ''));

  return v_dispatch_id;
end;
$$;

-- Mark outside vendor dispatch returned
create or replace function public.mark_vendor_returned(
  p_dispatch_id uuid,
  p_cost_paise bigint default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dispatch public.vendor_dispatches;
  v_actor_name text;
  v_vendor_name text;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;

  update public.vendor_dispatches
  set status = 'returned', returned_date = current_date
  where id = p_dispatch_id
  returning * into v_dispatch;

  if not found then
    raise exception 'Dispatch record not found';
  end if;

  if p_cost_paise is not null and public.is_owner_or_manager() then
    insert into public.vendor_dispatch_costs (dispatch_id, cost_paise)
    values (p_dispatch_id, greatest(0, p_cost_paise))
    on conflict (dispatch_id) do update set cost_paise = excluded.cost_paise;
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();
  select name into v_vendor_name from public.vendors where id = v_dispatch.vendor_id;

  insert into public.job_events (job_id, event_type, note, actor_id, actor_name)
  values (v_dispatch.job_id, 'vendor_returned', 'Returned from ' || coalesce(v_vendor_name, 'vendor'), auth.uid(), coalesce(v_actor_name, ''));
end;
$$;

-- Owner-only workflow stage management
create or replace function public.save_workflow_stage(
  p_id uuid,
  p_order_type text,
  p_name text,
  p_color_hex text,
  p_sort_order integer,
  p_is_terminal boolean default false,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_code text := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '_', 'g');
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can modify workflow stages';
  end if;

  if p_id is null then
    insert into public.workflow_stages (order_type, name, code, color_hex, sort_order, is_terminal, is_active)
    values (p_order_type, trim(p_name), v_code || '_' || floor(random()*1000)::int::text, p_color_hex, p_sort_order, p_is_terminal, p_is_active)
    returning id into v_id;
  else
    update public.workflow_stages
    set name = trim(p_name), color_hex = p_color_hex, sort_order = p_sort_order, is_terminal = p_is_terminal, is_active = p_is_active
    where id = p_id
    returning id into v_id;
  end if;

  perform public.log_audit('workflow_stage.saved', 'workflow_stages', v_id::text, jsonb_build_object('order_type', p_order_type, 'name', p_name));
  return v_id;
end;
$$;

-- Extend clear_demo_data() for Phase 4 demo tables
create or replace function public.clear_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orders_del integer := 0;
  v_vendors_del integer := 0;
  v_cust_del integer := 0;
  v_ledger_del integer := 0;
  v_products_del integer := 0;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can clear demo data';
  end if;

  perform set_config('darzidesk.allow_demo_cleanup', 'on', true);

  delete from public.service_orders where is_demo = true;
  get diagnostics v_orders_del = row_count;
  delete from public.vendors where is_demo = true;
  get diagnostics v_vendors_del = row_count;

  delete from public.measurement_sets where is_demo = true;
  delete from public.customers where is_demo = true;
  get diagnostics v_cust_del = row_count;

  delete from public.stock_counts where is_demo = true;
  delete from public.goods_receipts where is_demo = true;
  delete from public.purchase_orders where is_demo = true;
  delete from public.stock_ledger where is_demo = true;
  get diagnostics v_ledger_del = row_count;
  delete from public.product_variants where is_demo = true;
  delete from public.products where is_demo = true;
  get diagnostics v_products_del = row_count;
  delete from public.brands where is_demo = true;
  delete from public.categories where is_demo = true;
  delete from public.suppliers where is_demo = true;
  delete from public.tax_rates where is_demo = true;

  perform set_config('darzidesk.allow_demo_cleanup', 'off', true);

  perform public.log_audit('demo_data.cleared', 'system', 'all', jsonb_build_object(
    'orders_deleted', v_orders_del, 'vendors_deleted', v_vendors_del, 'customers_deleted', v_cust_del,
    'stock_ledger_deleted', v_ledger_del, 'products_deleted', v_products_del
  ));

  return jsonb_build_object(
    'orders_deleted', v_orders_del, 'vendors_deleted', v_vendors_del, 'customers_deleted', v_cust_del,
    'stock_ledger_deleted', v_ledger_del, 'products_deleted', v_products_del
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. ROW-LEVEL SECURITY (RLS) & STORAGE
-- -----------------------------------------------------------------------------
alter table public.workflow_stages enable row level security;
alter table public.service_orders enable row level security;
alter table public.service_jobs enable row level security;
alter table public.service_job_prices enable row level security;
alter table public.job_intake_conditions enable row level security;
alter table public.job_photos enable row level security;
alter table public.job_stage_assignments enable row level security;
alter table public.job_events enable row level security;
alter table public.vendors enable row level security;
alter table public.vendor_dispatches enable row level security;
alter table public.vendor_dispatch_costs enable row level security;

create policy stages_read on public.workflow_stages for select to authenticated using (true);
create policy stages_write_owner on public.workflow_stages for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- service_orders: sales/above read/write; staff read ONLY orders containing an assigned job
create policy service_orders_select on public.service_orders for select to authenticated
  using (
    public.is_sales_or_above()
    or exists (
      select 1 from public.service_jobs j
      where j.order_id = service_orders.id and public.is_staff_assigned_to_job(j.id)
    )
  );
create policy service_orders_write on public.service_orders for all to authenticated
  using (public.is_sales_or_above()) with check (public.is_sales_or_above());

-- service_jobs: sales/above see all; staff see ONLY assigned jobs!
create policy service_jobs_select on public.service_jobs for select to authenticated
  using (public.is_sales_or_above() or public.is_staff_assigned_to_job(id));
create policy service_jobs_write on public.service_jobs for all to authenticated
  using (public.is_sales_or_above()) with check (public.is_sales_or_above());

-- service_job_prices: strictly NO STAFF ACCESS!
create policy service_job_prices_sales on public.service_job_prices for all to authenticated
  using (public.is_sales_or_above()) with check (public.is_sales_or_above());

-- intake conditions & photos: assigned staff can read & upload progress photos
create policy intake_select on public.job_intake_conditions for select to authenticated
  using (public.is_sales_or_above() or public.is_staff_assigned_to_job(job_id));
create policy intake_write on public.job_intake_conditions for all to authenticated
  using (public.is_sales_or_above()) with check (public.is_sales_or_above());

create policy job_photos_select on public.job_photos for select to authenticated
  using (public.is_sales_or_above() or public.is_staff_assigned_to_job(job_id));
create policy job_photos_insert on public.job_photos for insert to authenticated
  with check (public.is_sales_or_above() or public.is_staff_assigned_to_job(job_id));

create policy stage_assign_select on public.job_stage_assignments for select to authenticated
  using (public.is_sales_or_above() or staff_id = auth.uid() or public.is_staff_assigned_to_job(job_id));
create policy stage_assign_write on public.job_stage_assignments for all to authenticated
  using (public.is_sales_or_above()) with check (public.is_sales_or_above());

create policy job_events_select on public.job_events for select to authenticated
  using (public.is_sales_or_above() or public.is_staff_assigned_to_job(job_id));

-- Vendors & dispatches (vendor costs strictly Owner/Manager ONLY!)
create policy vendors_sales on public.vendors for all to authenticated using (public.is_sales_or_above()) with check (public.is_sales_or_above());
create policy dispatches_sales on public.vendor_dispatches for all to authenticated using (public.is_sales_or_above()) with check (public.is_sales_or_above());
create policy vendor_costs_om on public.vendor_dispatch_costs for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

-- Allow assigned Tailor/Staff read-only access to measurements attached to their assigned jobs
drop policy if exists meas_sets_staff_assigned on public.measurement_sets;
create policy meas_sets_staff_assigned on public.measurement_sets for select to authenticated
  using (
    exists (
      select 1 from public.service_jobs j
      where j.measurement_set_id = measurement_sets.id
        and public.is_staff_assigned_to_job(j.id)
    )
  );

drop policy if exists meas_values_staff_assigned on public.measurement_values;
create policy meas_values_staff_assigned on public.measurement_values for select to authenticated
  using (
    exists (
      select 1 from public.service_jobs j
      where j.measurement_set_id = measurement_values.measurement_set_id
        and public.is_staff_assigned_to_job(j.id)
    )
  );

-- Storage buckets for job photos & intake signatures
insert into storage.buckets (id, name, public)
values ('job-photos', 'job-photos', true), ('intake-signatures', 'intake-signatures', true)
on conflict (id) do nothing;

drop policy if exists job_photos_bucket_read on storage.objects;
create policy job_photos_bucket_read on storage.objects for select using (bucket_id in ('job-photos', 'intake-signatures'));
drop policy if exists job_photos_bucket_write on storage.objects;
create policy job_photos_bucket_write on storage.objects for insert to authenticated with check (bucket_id in ('job-photos', 'intake-signatures'));
