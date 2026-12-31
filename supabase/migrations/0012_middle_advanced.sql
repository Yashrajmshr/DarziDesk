-- Module 7 (Middle): Piece-rate pay, fabric usage estimates, pickup/delivery, loyalty, i18n

-- 1. User preferred language (English, Hindi, Marathi)
alter table public.profiles
  add column if not exists preferred_lang text not null default 'en'
  check (preferred_lang in ('en', 'hi', 'mr'));

-- 2. Staff piece-rate rules & monthly payout report
create table if not exists public.piece_rate_rules (
  id uuid primary key default gen_random_uuid(),
  order_type text not null check (order_type in ('stitching', 'alteration', 'dry_clean')),
  garment_name text not null,
  rate_paise bigint not null check (rate_paise >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (order_type, garment_name)
);

alter table public.piece_rate_rules enable row level security;

create policy "piece_rate_rules_select_authenticated"
  on public.piece_rate_rules for select
  to authenticated
  using (true);

create policy "piece_rate_rules_manage_owner_manager"
  on public.piece_rate_rules for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner', 'manager')
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner', 'manager')
    )
  );

create or replace function public.get_piece_rate_report(
  p_from date default (date_trunc('month', current_date))::date,
  p_to date default current_date
)
returns table (
  staff_id uuid,
  staff_name text,
  garment_name text,
  order_type text,
  jobs_count bigint,
  rate_paise bigint,
  total_payout_paise bigint
)
language sql
security definer
set search_path = public
as $$
  select
    j.assigned_staff_id as staff_id,
    coalesce(p.full_name, 'Unassigned') as staff_name,
    coalesce(j.garment_name, 'Garment') as garment_name,
    j.order_type::text as order_type,
    count(*)::bigint as jobs_count,
    coalesce(r.rate_paise, 0)::bigint as rate_paise,
    (count(*) * coalesce(r.rate_paise, 0))::bigint as total_payout_paise
  from public.service_jobs j
  left join public.profiles p on p.id = j.assigned_staff_id
  left join public.piece_rate_rules r
    on lower(r.garment_name) = lower(coalesce(j.garment_name, ''))
    and r.order_type = j.order_type::text
    and r.is_active = true
  where j.delivered_at is not null
    and j.delivered_at::date between p_from and p_to
    and (
      exists (
        select 1 from public.profiles me
        where me.id = auth.uid() and me.role in ('owner', 'manager')
      )
      or j.assigned_staff_id = auth.uid()
    )
  group by j.assigned_staff_id, p.full_name, j.garment_name, j.order_type, r.rate_paise
  order by total_payout_paise desc, jobs_count desc;
$$;

revoke all on function public.get_piece_rate_report(date, date) from public, anon;
grant execute on function public.get_piece_rate_report(date, date) to authenticated;

-- 3. Fabric usage estimate & actuals per job
create table if not exists public.fabric_usage_estimates (
  id uuid primary key default gen_random_uuid(),
  garment_name text not null,
  size_label text not null default 'Standard',
  estimated_metres numeric(8, 3) not null check (estimated_metres >= 0),
  created_at timestamptz not null default now(),
  unique (garment_name, size_label)
);

alter table public.fabric_usage_estimates enable row level security;

create policy "fabric_estimates_select_authenticated"
  on public.fabric_usage_estimates for select
  to authenticated
  using (true);

create policy "fabric_estimates_manage_owner_manager"
  on public.fabric_usage_estimates for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner', 'manager')
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner', 'manager')
    )
  );

create table if not exists public.job_fabric_usage (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.service_jobs(id) on delete cascade,
  estimated_metres numeric(8, 3) not null default 0 check (estimated_metres >= 0),
  actual_metres numeric(8, 3) not null default 0 check (actual_metres >= 0),
  wastage_metres numeric(8, 3) generated always as (actual_metres - estimated_metres) stored,
  recorded_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

alter table public.job_fabric_usage enable row level security;

create policy "job_fabric_usage_select_authenticated"
  on public.job_fabric_usage for select
  to authenticated
  using (true);

create policy "job_fabric_usage_write_authenticated"
  on public.job_fabric_usage for all
  to authenticated
  using (true)
  with check (true);

-- 4. Pickup and home delivery tasks
create table if not exists public.delivery_tasks (
  id uuid primary key default gen_random_uuid(),
  location_id uuid references public.locations(id),
  order_id uuid references public.service_orders(id) on delete set null,
  job_id uuid references public.service_jobs(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  task_type text not null check (task_type in ('pickup', 'delivery')),
  address text not null,
  slot_date date not null default current_date,
  slot_window text not null default '10:00 AM - 01:00 PM',
  rider_id uuid references public.profiles(id),
  status text not null default 'scheduled' check (status in ('scheduled', 'out', 'completed', 'failed')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.delivery_tasks enable row level security;

create policy "delivery_tasks_select_authenticated"
  on public.delivery_tasks for select
  to authenticated
  using (true);

create policy "delivery_tasks_write_authenticated"
  on public.delivery_tasks for all
  to authenticated
  using (true)
  with check (true);

-- 5. Loyalty points ledger + opt-out
alter table public.customers
  add column if not exists loyalty_opt_out boolean not null default false,
  add column if not exists birthday_date date;

create table if not exists public.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  invoice_id uuid references public.invoices(id) on delete set null,
  points_delta integer not null,
  reason text not null default 'purchase',
  created_at timestamptz not null default now()
);

alter table public.loyalty_ledger enable row level security;

create policy "loyalty_ledger_select_authenticated"
  on public.loyalty_ledger for select
  to authenticated
  using (true);

create policy "loyalty_ledger_insert_authenticated"
  on public.loyalty_ledger for insert
  to authenticated
  with check (true);

create or replace view public.customer_loyalty_v as
select
  customer_id,
  coalesce(sum(points_delta), 0)::integer as points_balance
from public.loyalty_ledger
group by customer_id;

grant select on public.customer_loyalty_v to authenticated;
