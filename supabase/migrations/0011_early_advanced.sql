-- =============================================================================
-- DarziDesk — Migration 0011: Module 7 (Early Advanced Features)
-- 1. UPI ID on shop_settings for invoice balance QR
-- 2. Tailor daily delivery capacity limit
-- 3. Public expiring no-login customer tracking link (/track/:token)
-- 4. Consent-checked WhatsApp/SMS notification log
-- =============================================================================

alter table public.shop_settings
  add column if not exists upi_id text not null default '',
  add column if not exists upi_name text not null default '';

alter table public.profiles
  add column if not exists daily_job_capacity integer not null default 5 check (daily_job_capacity >= 1);

create table if not exists public.tracking_links (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.service_jobs (id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  job_id uuid references public.service_jobs (id) on delete set null,
  channel text not null check (channel in ('whatsapp', 'sms')),
  template_type text not null check (template_type in ('trial', 'ready', 'balance_due')),
  message_text text not null,
  sent_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create or replace function public.check_tailor_capacity(p_staff_id uuid, p_due_date date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'capacity', coalesce((select daily_job_capacity from public.profiles where id = p_staff_id), 5),
    'booked_count', (
      select count(*)::integer from public.service_jobs
      where assigned_staff_id = p_staff_id
        and due_date = p_due_date
        and special_state <> 'cancelled'
    )
  )
$$;

create or replace function public.create_tracking_link(p_job_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_tok text;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;
  insert into public.tracking_links (job_id, created_by)
  values (p_job_id, auth.uid())
  returning token into v_tok;
  return v_tok;
end;
$$;

create or replace function public.get_public_tracking_status(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_link record;
  v_job record;
  v_stage record;
  v_shop text;
begin
  select * into v_link from public.tracking_links where token = trim(coalesce(p_token, ''));
  if v_link.id is null or v_link.expires_at < now() then
    return jsonb_build_object('valid', false, 'reason', 'Tracking link is invalid or expired.');
  end if;

  select tag_number, garment_name, order_type, due_date, special_state, current_stage_id
  into v_job from public.service_jobs where id = v_link.job_id;

  select name, is_terminal into v_stage from public.workflow_stages where id = v_job.current_stage_id;
  select shop_name into v_shop from public.shop_settings where id = 1;

  return jsonb_build_object(
    'valid', true,
    'shop_name', coalesce(v_shop, 'DarziDesk'),
    'tag_number', v_job.tag_number,
    'garment_name', v_job.garment_name,
    'order_type', v_job.order_type,
    'stage_name', v_stage.name,
    'is_delivered', v_stage.is_terminal,
    'special_state', v_job.special_state,
    'due_date', v_job.due_date
  );
end;
$$;

alter table public.tracking_links enable row level security;
alter table public.notification_logs enable row level security;

create policy tracking_links_sales on public.tracking_links for select to authenticated using (public.is_sales_or_above());
create policy notif_logs_sales on public.notification_logs for all to authenticated using (public.is_sales_or_above()) with check (public.is_sales_or_above());

revoke all on function public.check_tailor_capacity(uuid, date) from public, anon;
revoke all on function public.create_tracking_link(uuid) from public, anon;

grant execute on function public.check_tailor_capacity(uuid, date) to authenticated;
grant execute on function public.create_tracking_link(uuid) to authenticated;
grant execute on function public.get_public_tracking_status(text) to anon, authenticated;
