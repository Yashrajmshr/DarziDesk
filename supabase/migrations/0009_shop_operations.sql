-- =============================================================================
-- DarziDesk — Migration 0009: Module 9 — Shop Operations
-- Expenses per showroom, Daily Cash Closing (with Owner-only reopen),
-- Staff Attendance & Shifts, Customer's Own Fabric (separate from shop stock),
-- and Post-Delivery Feedback Links + Rework Alerting.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. EXPENSES PER SHOWROOM (Owner & Manager ONLY)
-- -----------------------------------------------------------------------------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  category text not null check (category in ('rent', 'salary', 'electricity', 'supplies', 'transport', 'maintenance', 'other')) default 'other',
  title text not null check (char_length(trim(title)) >= 2),
  amount_paise bigint not null check (amount_paise > 0),
  payment_method text not null check (payment_method in ('cash', 'upi', 'card', 'bank')) default 'cash',
  expense_date date not null default current_date,
  bill_storage_path text not null default '',
  bill_photo_url text not null default '',
  notes text not null default '',
  recorded_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_expenses_loc_date on public.expenses (location_id, expense_date desc);

-- -----------------------------------------------------------------------------
-- 2. DAILY CASH CLOSING PER SHOWROOM (Locked once closed; Owner reopen only)
-- -----------------------------------------------------------------------------
create table if not exists public.cash_closings (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  closing_date date not null default current_date,
  opening_cash_paise bigint not null default 0 check (opening_cash_paise >= 0),
  cash_sales_paise bigint not null default 0,
  cash_expenses_paise bigint not null default 0,
  cash_refunds_paise bigint not null default 0,
  expected_cash_paise bigint not null default 0,
  counted_cash_paise bigint not null default 0 check (counted_cash_paise >= 0),
  variance_paise bigint not null default 0,
  variance_reason text not null default '',
  status text not null check (status in ('open', 'closed', 'reopened')) default 'closed',
  closed_by uuid references public.profiles (id),
  closed_at timestamptz,
  reopen_approved_by uuid references public.profiles (id),
  reopen_reason text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, closing_date)
);

drop trigger if exists trg_cash_closings_updated_at on public.cash_closings;
create trigger trg_cash_closings_updated_at before update on public.cash_closings
  for each row execute function public.set_updated_at();

create or replace function public.close_day_cash(
  p_location_id uuid,
  p_closing_date date,
  p_opening_cash_paise bigint,
  p_counted_cash_paise bigint,
  p_variance_reason text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing record;
  v_cash_sales bigint := 0;
  v_cash_refunds bigint := 0;
  v_cash_expenses bigint := 0;
  v_expected bigint := 0;
  v_variance bigint := 0;
  v_id uuid;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;
  if not public.can_access_location(p_location_id) then
    raise exception 'Access denied to this showroom';
  end if;

  select * into v_existing from public.cash_closings
  where location_id = p_location_id and closing_date = p_closing_date;

  if v_existing.id is not null and v_existing.status = 'closed' then
    raise exception 'This day is already closed. Only the Owner can reopen a closed day.';
  end if;

  select
    coalesce(sum(case when direction = 'in' then amount_paise else 0 end), 0),
    coalesce(sum(case when direction = 'out' then amount_paise else 0 end), 0)
  into v_cash_sales, v_cash_refunds
  from public.payments
  where location_id = p_location_id
    and method = 'cash'
    and confirmed = true
    and (paid_at at time zone 'Asia/Kolkata')::date = p_closing_date;

  select coalesce(sum(amount_paise), 0)
  into v_cash_expenses
  from public.expenses
  where location_id = p_location_id
    and payment_method = 'cash'
    and expense_date = p_closing_date;

  v_expected := coalesce(p_opening_cash_paise, 0) + v_cash_sales - v_cash_refunds - v_cash_expenses;
  v_variance := coalesce(p_counted_cash_paise, 0) - v_expected;

  if v_variance <> 0 and char_length(trim(coalesce(p_variance_reason, ''))) < 3 then
    raise exception 'Enter a reason for the cash difference';
  end if;

  insert into public.cash_closings (
    location_id, closing_date, opening_cash_paise, cash_sales_paise,
    cash_expenses_paise, cash_refunds_paise, expected_cash_paise,
    counted_cash_paise, variance_paise, variance_reason, status, closed_by, closed_at
  )
  values (
    p_location_id, p_closing_date, coalesce(p_opening_cash_paise, 0), v_cash_sales,
    v_cash_expenses, v_cash_refunds, v_expected,
    coalesce(p_counted_cash_paise, 0), v_variance, coalesce(trim(p_variance_reason), ''),
    'closed', auth.uid(), now()
  )
  on conflict (location_id, closing_date) do update set
    opening_cash_paise = excluded.opening_cash_paise,
    cash_sales_paise = excluded.cash_sales_paise,
    cash_expenses_paise = excluded.cash_expenses_paise,
    cash_refunds_paise = excluded.cash_refunds_paise,
    expected_cash_paise = excluded.expected_cash_paise,
    counted_cash_paise = excluded.counted_cash_paise,
    variance_paise = excluded.variance_paise,
    variance_reason = excluded.variance_reason,
    status = 'closed',
    closed_by = auth.uid(),
    closed_at = now()
  returning id into v_id;

  perform public.log_audit('cash_closing.closed', 'cash_closings', v_id::text, jsonb_build_object(
    'location_id', p_location_id, 'date', p_closing_date, 'variance_paise', v_variance
  ));
  return v_id;
end;
$$;

create or replace function public.reopen_cash_closing(
  p_closing_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only the Owner can reopen a closed day';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Enter a reason to reopen this day';
  end if;

  update public.cash_closings
  set status = 'reopened', reopen_approved_by = auth.uid(), reopen_reason = trim(p_reason)
  where id = p_closing_id;

  perform public.log_audit('cash_closing.reopened', 'cash_closings', p_closing_id::text, jsonb_build_object('reason', trim(p_reason)));
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. STAFF ATTENDANCE & SHIFTS
-- -----------------------------------------------------------------------------
create table if not exists public.staff_shifts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 30,
  is_active boolean not null default true
);

insert into public.staff_shifts (name, start_time, end_time, break_minutes)
values
  ('Morning Shift', '09:30', '18:30', 45),
  ('Full Day', '10:00', '20:30', 60),
  ('Evening Shift', '12:00', '21:30', 45)
on conflict (name) do nothing;

create table if not exists public.staff_attendance (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles (id) on delete cascade,
  location_id uuid not null references public.locations (id),
  attendance_date date not null default current_date,
  shift_id uuid references public.staff_shifts (id),
  status text not null check (status in ('present', 'absent', 'half_day', 'leave')) default 'present',
  check_in timestamptz,
  check_out timestamptz,
  notes text not null default '',
  marked_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (staff_id, attendance_date)
);

-- -----------------------------------------------------------------------------
-- 4. CUSTOMER'S OWN FABRIC (Strictly separate from shop stock_ledger)
-- -----------------------------------------------------------------------------
create table if not exists public.customer_fabrics (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  location_id uuid not null references public.locations (id),
  customer_id uuid not null references public.customers (id) on delete cascade,
  job_id uuid references public.service_jobs (id) on delete set null,
  fabric_description text not null check (char_length(trim(fabric_description)) >= 2),
  colour text not null default '',
  metres_received numeric(10, 3) not null check (metres_received > 0),
  metres_used numeric(10, 3) not null default 0 check (metres_used >= 0),
  metres_wasted numeric(10, 3) not null default 0 check (metres_wasted >= 0),
  metres_returned numeric(10, 3) not null default 0 check (metres_returned >= 0),
  metres_balance numeric(10, 3) generated always as (metres_received - metres_used - metres_wasted - metres_returned) stored,
  photo_storage_path text not null default '',
  photo_url text not null default '',
  notes text not null default '',
  received_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.customer_fabric_events (
  id bigserial primary key,
  customer_fabric_id uuid not null references public.customer_fabrics (id) on delete cascade,
  event_type text not null check (event_type in ('received', 'used', 'wasted', 'returned')),
  metres numeric(10, 3) not null check (metres > 0),
  note text not null default '',
  actor_id uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create or replace function public.create_customer_fabric(
  p_location_id uuid,
  p_customer_id uuid,
  p_job_id uuid,
  p_description text,
  p_colour text,
  p_metres_received numeric,
  p_photo_path text default '',
  p_photo_url text default '',
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_no text;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;
  if coalesce(p_metres_received, 0) <= 0 then
    raise exception 'Metres received must be greater than 0';
  end if;

  v_no := public.next_location_doc_number(p_location_id, 'cust_fabric', 'CFAB', 4);

  insert into public.customer_fabrics (
    receipt_no, location_id, customer_id, job_id, fabric_description, colour,
    metres_received, photo_storage_path, photo_url, notes, received_by
  )
  values (
    v_no, p_location_id, p_customer_id, p_job_id, trim(p_description), coalesce(trim(p_colour), ''),
    p_metres_received, coalesce(p_photo_path, ''), coalesce(p_photo_url, ''), coalesce(trim(p_notes), ''), auth.uid()
  )
  returning id into v_id;

  insert into public.customer_fabric_events (customer_fabric_id, event_type, metres, note, actor_id)
  values (v_id, 'received', p_metres_received, 'Received from customer', auth.uid());

  return v_id;
end;
$$;

create or replace function public.record_customer_fabric_movement(
  p_fabric_id uuid,
  p_event_type text,
  p_metres numeric,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;
  if p_event_type not in ('used', 'wasted', 'returned') then
    raise exception 'Invalid movement type';
  end if;
  if coalesce(p_metres, 0) <= 0 then
    raise exception 'Metres must be greater than 0';
  end if;

  select * into v_row from public.customer_fabrics where id = p_fabric_id for update;
  if v_row.id is null then raise exception 'Customer fabric record not found'; end if;
  if v_row.metres_balance < p_metres then
    raise exception 'Insufficient balance (% m remaining)', v_row.metres_balance;
  end if;

  update public.customer_fabrics set
    metres_used = metres_used + case when p_event_type = 'used' then p_metres else 0 end,
    metres_wasted = metres_wasted + case when p_event_type = 'wasted' then p_metres else 0 end,
    metres_returned = metres_returned + case when p_event_type = 'returned' then p_metres else 0 end
  where id = p_fabric_id;

  insert into public.customer_fabric_events (customer_fabric_id, event_type, metres, note, actor_id)
  values (p_fabric_id, p_event_type, p_metres, coalesce(trim(p_note), ''), auth.uid());
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. POST-DELIVERY FEEDBACK & LOW-RATING REWORK ALERTING
-- -----------------------------------------------------------------------------
create table if not exists public.feedback_links (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.service_jobs (id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  expires_at timestamptz not null default (now() + interval '14 days'),
  used_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.job_feedback (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.service_jobs (id) on delete cascade,
  location_id uuid references public.locations (id),
  customer_id uuid references public.customers (id),
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  low_rating_alert boolean not null default false,
  rework_opened boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.create_feedback_link(p_job_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tok text;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;
  insert into public.feedback_links (job_id, created_by)
  values (p_job_id, auth.uid())
  returning token into v_tok;
  return v_tok;
end;
$$;

create or replace function public.get_public_feedback_meta(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_link record;
  v_job record;
  v_shop text;
begin
  select * into v_link from public.feedback_links where token = trim(coalesce(p_token, ''));
  if v_link.id is null then
    return jsonb_build_object('valid', false, 'reason', 'Invalid feedback link');
  end if;
  if v_link.used_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'Feedback already submitted. Thank you!');
  end if;
  if v_link.expires_at < now() then
    return jsonb_build_object('valid', false, 'reason', 'This feedback link has expired.');
  end if;

  select tag_number, garment_name into v_job from public.service_jobs where id = v_link.job_id;
  select shop_name into v_shop from public.shop_settings where id = 1;

  return jsonb_build_object(
    'valid', true,
    'shop_name', coalesce(v_shop, 'DarziDesk'),
    'tag_number', v_job.tag_number,
    'garment_name', v_job.garment_name
  );
end;
$$;

create or replace function public.submit_public_feedback(
  p_token text,
  p_rating integer,
  p_comment text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link record;
  v_job record;
  v_ord record;
  v_fb_id uuid;
begin
  if p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;

  select * into v_link from public.feedback_links where token = trim(coalesce(p_token, '')) for update;
  if v_link.id is null or v_link.used_at is not null or v_link.expires_at < now() then
    raise exception 'Feedback link is invalid, expired, or already used';
  end if;

  select * into v_job from public.service_jobs where id = v_link.job_id;
  select * into v_ord from public.service_orders where id = v_job.order_id;

  insert into public.job_feedback (job_id, location_id, customer_id, rating, comment, low_rating_alert)
  values (v_job.id, v_job.delivery_location_id, v_ord.customer_id, p_rating, coalesce(trim(p_comment), ''), p_rating <= 2)
  returning id into v_fb_id;

  update public.feedback_links set used_at = now() where id = v_link.id;

  return jsonb_build_object('submitted', true, 'feedback_id', v_fb_id);
end;
$$;

create or replace function public.open_rework_from_feedback(
  p_feedback_id uuid,
  p_reason text default 'Customer low-rating feedback rework'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fb record;
  v_job record;
  v_target_stage uuid;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;
  select * into v_fb from public.job_feedback where id = p_feedback_id;
  if v_fb.id is null then raise exception 'Feedback not found'; end if;

  select * into v_job from public.service_jobs where id = v_fb.job_id;
  select id into v_target_stage from public.workflow_stages
  where order_type = v_job.order_type and is_active = true and is_terminal = false
  order by sort_order desc limit 1;

  update public.service_jobs
  set special_state = 'rework', rework_reason = trim(p_reason), current_stage_id = coalesce(v_target_stage, current_stage_id)
  where id = v_job.id;

  insert into public.job_events (job_id, event_type, to_stage_id, reason, note, actor_id)
  values (v_job.id, 'rework', coalesce(v_target_stage, v_job.current_stage_id), trim(p_reason), 'Opened from customer feedback', auth.uid());

  update public.job_feedback set rework_opened = true where id = p_feedback_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. RLS, STORAGE BUCKETS & HARDENING
-- -----------------------------------------------------------------------------
alter table public.expenses enable row level security;
alter table public.cash_closings enable row level security;
alter table public.staff_shifts enable row level security;
alter table public.staff_attendance enable row level security;
alter table public.customer_fabrics enable row level security;
alter table public.customer_fabric_events enable row level security;
alter table public.feedback_links enable row level security;
alter table public.job_feedback enable row level security;

create policy expenses_om on public.expenses
  for all to authenticated
  using (public.is_owner_or_manager() and public.can_access_location(location_id))
  with check (public.is_owner_or_manager() and public.can_access_location(location_id));

create policy cash_closings_select on public.cash_closings
  for select to authenticated
  using (public.is_sales_or_above() and public.can_access_location(location_id));

create policy shifts_read on public.staff_shifts for select to authenticated using (true);
create policy shifts_write on public.staff_shifts for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

create policy attendance_select on public.staff_attendance
  for select to authenticated
  using (public.is_owner_or_manager() or staff_id = auth.uid());
create policy attendance_write on public.staff_attendance
  for all to authenticated
  using (public.is_owner_or_manager() and public.can_access_location(location_id))
  with check (public.is_owner_or_manager() and public.can_access_location(location_id));

create policy cust_fabrics_select on public.customer_fabrics
  for select to authenticated
  using (public.is_sales_or_above() or exists (
    select 1 from public.service_jobs j where j.id = customer_fabrics.job_id and public.is_staff_assigned_to_job(j.id)
  ));

create policy cust_fabric_events_select on public.customer_fabric_events
  for select to authenticated using (public.is_sales_or_above());

create policy feedback_links_select on public.feedback_links
  for select to authenticated using (public.is_sales_or_above());

create policy job_feedback_select on public.job_feedback
  for select to authenticated using (public.is_owner_or_manager());

insert into storage.buckets (id, name, public)
values ('expense-bills', 'expense-bills', true), ('customer-fabric-photos', 'customer-fabric-photos', true)
on conflict (id) do nothing;

drop policy if exists ops_bucket_read on storage.objects;
create policy ops_bucket_read on storage.objects for select using (bucket_id in ('expense-bills', 'customer-fabric-photos'));
drop policy if exists ops_bucket_write on storage.objects;
create policy ops_bucket_write on storage.objects for insert to authenticated with check (bucket_id in ('expense-bills', 'customer-fabric-photos'));

revoke all on function public.close_day_cash(uuid, date, bigint, bigint, text) from public, anon;
revoke all on function public.reopen_cash_closing(uuid, text) from public, anon;
revoke all on function public.create_customer_fabric(uuid, uuid, uuid, text, text, numeric, text, text, text) from public, anon;
revoke all on function public.record_customer_fabric_movement(uuid, text, numeric, text) from public, anon;
revoke all on function public.create_feedback_link(uuid) from public, anon;
revoke all on function public.open_rework_from_feedback(uuid, text) from public, anon;

grant execute on function public.close_day_cash(uuid, date, bigint, bigint, text) to authenticated;
grant execute on function public.reopen_cash_closing(uuid, text) to authenticated;
grant execute on function public.create_customer_fabric(uuid, uuid, uuid, text, text, numeric, text, text, text) to authenticated;
grant execute on function public.record_customer_fabric_movement(uuid, text, numeric, text) to authenticated;
grant execute on function public.create_feedback_link(uuid) to authenticated;
grant execute on function public.open_rework_from_feedback(uuid, text) to authenticated;
grant execute on function public.get_public_feedback_meta(text) to anon, authenticated;
grant execute on function public.submit_public_feedback(text, integer, text) to anon, authenticated;
