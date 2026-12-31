-- =============================================================================
-- DarziDesk — Phase 1: Core Schema, Auth/Roles, Shop Settings, Tax Rates, Audit
-- Target: PostgreSQL 15+ (Supabase)
-- Money stored in integer paise (bigint). Dates formatted DD-MM-YYYY in UI.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. PROFILES (extends auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  email text,
  phone text unique,
  role text not null check (role in ('owner', 'manager', 'sales', 'staff')) default 'staff',
  staff_specialty text check (staff_specialty in ('tailor', 'dry_clean', 'both', 'rider', 'other')),
  is_active boolean not null default true,
  preferred_locale text not null default 'en',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. SHOP SETTINGS (singleton row id = 1)
-- -----------------------------------------------------------------------------
create table if not exists public.shop_settings (
  id integer primary key default 1 check (id = 1),
  app_name text not null default 'DarziDesk' check (char_length(trim(app_name)) >= 2),
  shop_name text not null default 'DarziDesk Garments' check (char_length(trim(shop_name)) >= 1),
  logo_url text,
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  gstin text not null default '',
  state_code text not null default '27' check (state_code ~ '^[0-9]{2}$'),
  state_name text not null default 'Maharashtra',
  currency text not null default 'INR' check (currency = 'INR'),
  default_unit text not null default 'in' check (default_unit in ('in', 'cm')),
  date_format text not null default 'DD-MM-YYYY' check (date_format = 'DD-MM-YYYY'),
  prices_include_gst boolean not null default true,
  invoice_prefix text not null default 'INV',
  order_prefix text not null default 'ORD',
  po_prefix text not null default 'PO',
  grn_prefix text not null default 'GRN',
  receipt_prefix text not null default 'RCP',
  tag_prefix text not null default 'TAG',
  block_delivery_on_dues boolean not null default true,
  allow_sales_refund boolean not null default false,
  thermal_footer text not null default 'Thank you for shopping with us! Visit again.',
  a4_terms text not null default 'Goods once sold will be exchanged within 7 days with original tag and bill. Custom stitched garments are non-returnable.',
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

-- Ensure singleton row exists
insert into public.shop_settings (id)
values (1)
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 3. TAX RATES (GST in basis points: 500 = 5.00%, 1200 = 12.00%, 1800 = 18.00%)
-- -----------------------------------------------------------------------------
create table if not exists public.tax_rates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) >= 2),
  rate_bps integer not null check (rate_bps >= 0 and rate_bps <= 5000),
  hsn_default text not null default '',
  description text not null default '',
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.tax_rates (name, rate_bps, hsn_default, description)
values
  ('Exempt (0%)', 0, '', 'Tax-exempt items'),
  ('GST 5%', 500, '6205', 'Apparel up to ₹1,000 & fabrics'),
  ('GST 12%', 1200, '6205', 'Ready-made garments above ₹1,000'),
  ('GST 18%', 1800, '9997', 'Tailoring, alteration & dry-cleaning services'),
  ('GST 28%', 2800, '', 'Special luxury goods')
on conflict (name) do nothing;

-- -----------------------------------------------------------------------------
-- 4. ATOMIC NUMBER SEQUENCES (INV-2627, ORD-2627, TAG, PO-2627, etc.)
-- -----------------------------------------------------------------------------
create table if not exists public.number_sequences (
  seq_key text primary key,
  last_value bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 5. AUDIT LOGS (append-only)
-- -----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id bigserial primary key,
  actor_id uuid references public.profiles (id),
  action text not null,
  entity_type text not null,
  entity_id text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);

-- -----------------------------------------------------------------------------
-- 6. BACKUP LOGS
-- -----------------------------------------------------------------------------
create table if not exists public.backup_logs (
  id uuid primary key default gen_random_uuid(),
  triggered_by uuid references public.profiles (id),
  format text not null check (format in ('json', 'csv', 'sql')),
  file_name text not null,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  row_counts jsonb not null default '{}'::jsonb,
  status text not null check (status in ('completed', 'failed')) default 'completed',
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 7. UPDATED_AT & APPEND-ONLY TRIGGERS
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_shop_settings_updated_at on public.shop_settings;
create trigger trg_shop_settings_updated_at
  before update on public.shop_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_tax_rates_updated_at on public.tax_rates;
create trigger trg_tax_rates_updated_at
  before update on public.tax_rates
  for each row execute function public.set_updated_at();

create or replace function public.prevent_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Records in % are immutable and cannot be modified or deleted', tg_table_name;
end;
$$;

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_mutation();

-- -----------------------------------------------------------------------------
-- 8. ROLE HELPER FUNCTIONS (SECURITY DEFINER, safe search_path)
-- -----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active = true
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'owner', false)
$$;

create or replace function public.is_owner_or_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('owner', 'manager'), false)
$$;

create or replace function public.is_sales_or_above()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('owner', 'manager', 'sales'), false)
$$;

-- Safe sequence generator (callable by authenticated users inside RPCs)
create or replace function public.next_doc_number(p_prefix text, p_pad integer default 4)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_val bigint;
begin
  insert into public.number_sequences (seq_key, last_value)
  values (p_prefix, 1)
  on conflict (seq_key) do update
    set last_value = public.number_sequences.last_value + 1,
        updated_at = now()
  returning last_value into v_val;

  return p_prefix || '-' || lpad(v_val::text, p_pad, '0');
end;
$$;

-- Audit helper
create or replace function public.log_audit(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_payload jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, payload)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_payload, '{}'::jsonb));
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. AUTO-CREATE PROFILE ON AUTH SIGNUP (First user becomes Owner!)
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_role text;
  v_name text;
begin
  select count(*) into v_count from public.profiles;
  -- Bootstrap: very first user in the shop becomes Owner; subsequent default to staff.
  if v_count = 0 then
    v_role := 'owner';
  else
    v_role := 'staff';
  end if;

  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(new.email, '@', 1), ''),
    'Staff Member'
  );

  insert into public.profiles (id, full_name, email, phone, role, staff_specialty)
  values (
    new.id,
    v_name,
    new.email,
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    v_role,
    case when v_role = 'staff' then 'tailor' else null end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 10. TRANSACTIONAL RPCS (Server-enforced permissions + audit logging)
-- -----------------------------------------------------------------------------

create or replace function public.update_shop_settings(p_patch jsonb)
returns public.shop_settings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_user_role();
  v_row public.shop_settings;
begin
  if v_role not in ('owner', 'manager') then
    raise exception 'Permission denied: only owner or manager can update shop settings';
  end if;

  -- Manager cannot modify GST / tax-related billing flags
  if v_role = 'manager' and (p_patch ? 'prices_include_gst') then
    raise exception 'Permission denied: only owner can modify GST settings';
  end if;

  update public.shop_settings
  set
    app_name = coalesce(nullif(trim(p_patch ->> 'app_name'), ''), app_name),
    shop_name = coalesce(nullif(trim(p_patch ->> 'shop_name'), ''), shop_name),
    logo_url = case when p_patch ? 'logo_url' then nullif(trim(p_patch ->> 'logo_url'), '') else logo_url end,
    address = case when p_patch ? 'address' then coalesce(p_patch ->> 'address', '') else address end,
    phone = case when p_patch ? 'phone' then coalesce(p_patch ->> 'phone', '') else phone end,
    email = case when p_patch ? 'email' then coalesce(p_patch ->> 'email', '') else email end,
    gstin = case when p_patch ? 'gstin' then upper(coalesce(p_patch ->> 'gstin', '')) else gstin end,
    state_code = case when p_patch ? 'state_code' then p_patch ->> 'state_code' else state_code end,
    state_name = case when p_patch ? 'state_name' then p_patch ->> 'state_name' else state_name end,
    default_unit = case when p_patch ? 'default_unit' then p_patch ->> 'default_unit' else default_unit end,
    prices_include_gst = case
      when v_role = 'owner' and p_patch ? 'prices_include_gst' then (p_patch ->> 'prices_include_gst')::boolean
      else prices_include_gst
    end,
    invoice_prefix = case when p_patch ? 'invoice_prefix' then upper(trim(p_patch ->> 'invoice_prefix')) else invoice_prefix end,
    order_prefix = case when p_patch ? 'order_prefix' then upper(trim(p_patch ->> 'order_prefix')) else order_prefix end,
    po_prefix = case when p_patch ? 'po_prefix' then upper(trim(p_patch ->> 'po_prefix')) else po_prefix end,
    grn_prefix = case when p_patch ? 'grn_prefix' then upper(trim(p_patch ->> 'grn_prefix')) else grn_prefix end,
    receipt_prefix = case when p_patch ? 'receipt_prefix' then upper(trim(p_patch ->> 'receipt_prefix')) else receipt_prefix end,
    tag_prefix = case when p_patch ? 'tag_prefix' then upper(trim(p_patch ->> 'tag_prefix')) else tag_prefix end,
    block_delivery_on_dues = case when p_patch ? 'block_delivery_on_dues' then (p_patch ->> 'block_delivery_on_dues')::boolean else block_delivery_on_dues end,
    allow_sales_refund = case when p_patch ? 'allow_sales_refund' then (p_patch ->> 'allow_sales_refund')::boolean else allow_sales_refund end,
    thermal_footer = case when p_patch ? 'thermal_footer' then coalesce(p_patch ->> 'thermal_footer', '') else thermal_footer end,
    a4_terms = case when p_patch ? 'a4_terms' then coalesce(p_patch ->> 'a4_terms', '') else a4_terms end,
    updated_by = auth.uid()
  where id = 1
  returning * into v_row;

  perform public.log_audit('shop_settings.updated', 'shop_settings', '1', p_patch);
  return v_row;
end;
$$;

create or replace function public.manage_user_role(
  p_user_id uuid,
  p_role text,
  p_specialty text default null,
  p_is_active boolean default true,
  p_full_name text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.profiles;
  v_owner_count integer;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can manage users and roles';
  end if;

  if p_role not in ('owner', 'manager', 'sales', 'staff') then
    raise exception 'Invalid role: %', p_role;
  end if;

  -- Prevent demoting/deactivating the last active owner
  if (p_role <> 'owner' or not p_is_active) then
    select count(*) into v_owner_count
    from public.profiles
    where role = 'owner' and is_active = true and id <> p_user_id;

    if v_owner_count = 0 then
      raise exception 'Cannot remove or deactivate the last active owner account';
    end if;
  end if;

  update public.profiles
  set
    role = p_role,
    staff_specialty = p_specialty,
    is_active = p_is_active,
    full_name = coalesce(nullif(trim(p_full_name), ''), full_name)
  where id = p_user_id
  returning * into v_row;

  if not found then
    raise exception 'User profile not found';
  end if;

  perform public.log_audit(
    'user.role_updated',
    'profiles',
    p_user_id::text,
    jsonb_build_object('role', p_role, 'staff_specialty', p_specialty, 'is_active', p_is_active)
  );

  return v_row;
end;
$$;

create or replace function public.upsert_tax_rate(
  p_id uuid,
  p_name text,
  p_rate_bps integer,
  p_hsn_default text default '',
  p_description text default '',
  p_is_active boolean default true
)
returns public.tax_rates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.tax_rates;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can manage tax rates';
  end if;

  if p_rate_bps < 0 or p_rate_bps > 5000 then
    raise exception 'Tax rate must be between 0%% and 50%% (0 to 5000 bps)';
  end if;

  if p_id is null then
    insert into public.tax_rates (name, rate_bps, hsn_default, description, is_active)
    values (trim(p_name), p_rate_bps, coalesce(trim(p_hsn_default), ''), coalesce(trim(p_description), ''), p_is_active)
    returning * into v_row;
    perform public.log_audit('tax_rate.created', 'tax_rates', v_row.id::text, to_jsonb(v_row));
  else
    update public.tax_rates
    set
      name = trim(p_name),
      rate_bps = p_rate_bps,
      hsn_default = coalesce(trim(p_hsn_default), ''),
      description = coalesce(trim(p_description), ''),
      is_active = p_is_active
    where id = p_id
    returning * into v_row;

    if not found then
      raise exception 'Tax rate not found';
    end if;
    perform public.log_audit('tax_rate.updated', 'tax_rates', v_row.id::text, to_jsonb(v_row));
  end if;

  return v_row;
end;
$$;

create or replace function public.clear_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tax_deleted integer := 0;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can clear demo data';
  end if;

  -- Delete demo records across Phase 1 tables (later phases extend this RPC)
  delete from public.tax_rates where is_demo = true;
  get diagnostics v_tax_deleted = row_count;

  perform public.log_audit(
    'demo_data.cleared',
    'system',
    'all',
    jsonb_build_object('tax_rates_deleted', v_tax_deleted)
  );

  return jsonb_build_object('tax_rates_deleted', v_tax_deleted);
end;
$$;

create or replace function public.export_backup_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snapshot jsonb;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can export full backup';
  end if;

  v_snapshot := jsonb_build_object(
    'app', 'DarziDesk',
    'schema_version', '0001_phase1',
    'exported_at', now(),
    'tables', jsonb_build_object(
      'shop_settings', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.shop_settings t),
      'profiles', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.profiles t),
      'tax_rates', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.tax_rates t),
      'number_sequences', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.number_sequences t),
      'audit_logs', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.audit_logs t)
    )
  );

  perform public.log_audit('backup.exported', 'backup_logs', 'snapshot', jsonb_build_object('format', 'json'));
  return v_snapshot;
end;
$$;

-- -----------------------------------------------------------------------------
-- 11. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.shop_settings enable row level security;
alter table public.tax_rates enable row level security;
alter table public.number_sequences enable row level security;
alter table public.audit_logs enable row level security;
alter table public.backup_logs enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_sales_or_above());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and is_active = (select p.is_active from public.profiles p where p.id = auth.uid())
  );

drop policy if exists profiles_update_owner on public.profiles;
create policy profiles_update_owner on public.profiles
  for update to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- shop_settings (all authenticated users can read branding/unit/format; updates via RPC/owner/mgr)
drop policy if exists shop_settings_select on public.shop_settings;
create policy shop_settings_select on public.shop_settings
  for select to authenticated
  using (true);

drop policy if exists shop_settings_update_owner on public.shop_settings;
create policy shop_settings_update_owner on public.shop_settings
  for update to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- tax_rates (authenticated read so POS can apply GST; only Owner writes)
drop policy if exists tax_rates_select on public.tax_rates;
create policy tax_rates_select on public.tax_rates
  for select to authenticated
  using (true);

drop policy if exists tax_rates_write_owner on public.tax_rates;
create policy tax_rates_write_owner on public.tax_rates
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- number_sequences (no direct client access — only via next_doc_number RPC)
drop policy if exists number_sequences_owner_read on public.number_sequences;
create policy number_sequences_owner_read on public.number_sequences
  for select to authenticated
  using (public.is_owner());

-- audit_logs (read by owner/manager; append only via log_audit RPC)
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (public.is_owner_or_manager());

-- backup_logs (owner only)
drop policy if exists backup_logs_select_owner on public.backup_logs;
create policy backup_logs_select_owner on public.backup_logs
  for select to authenticated
  using (public.is_owner());

drop policy if exists backup_logs_insert_owner on public.backup_logs;
create policy backup_logs_insert_owner on public.backup_logs
  for insert to authenticated
  with check (public.is_owner());

-- -----------------------------------------------------------------------------
-- 12. STORAGE BUCKET FOR SHOP LOGO / ASSETS
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('shop-assets', 'shop-assets', true)
on conflict (id) do nothing;

drop policy if exists shop_assets_public_read on storage.objects;
create policy shop_assets_public_read on storage.objects
  for select
  using (bucket_id = 'shop-assets');

drop policy if exists shop_assets_owner_mgr_write on storage.objects;
create policy shop_assets_owner_mgr_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'shop-assets' and public.is_owner_or_manager());

drop policy if exists shop_assets_owner_mgr_update on storage.objects;
create policy shop_assets_owner_mgr_update on storage.objects
  for update to authenticated
  using (bucket_id = 'shop-assets' and public.is_owner_or_manager());

drop policy if exists shop_assets_owner_mgr_delete on storage.objects;
create policy shop_assets_owner_mgr_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'shop-assets' and public.is_owner_or_manager());
