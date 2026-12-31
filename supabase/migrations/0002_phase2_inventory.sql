-- =============================================================================
-- DarziDesk — Phase 2: Inventory, Immutable Stock Ledger, Suppliers, PO, GRN,
-- Stock Counts & Column-Protected Cost Tables
-- Target: PostgreSQL 15+ (Supabase)
-- Stock is ALWAYS calculated from stock_ledger. Direct qty edits do not exist.
-- Cost prices live in dedicated Owner/Manager-only tables so Sales/Staff
-- physically cannot query them via PostgREST or joins.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CATEGORIES & BRANDS
-- -----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) >= 2),
  item_kind text not null check (item_kind in ('garment', 'fabric', 'accessory', 'service')),
  tax_rate_id uuid references public.tax_rates (id),
  hsn_sac text not null default '',
  low_stock_threshold numeric(12, 3) not null default 0 check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) >= 1),
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- Default categories mapped to Indian GST rates when present
insert into public.categories (name, item_kind, tax_rate_id, hsn_sac, low_stock_threshold)
values
  ('Ready-made Shirts', 'garment', (select id from public.tax_rates where rate_bps = 1200 order by created_at limit 1), '6205', 5),
  ('Ready-made Trousers', 'garment', (select id from public.tax_rates where rate_bps = 1200 order by created_at limit 1), '6203', 5),
  ('Ethnic & Kurta', 'garment', (select id from public.tax_rates where rate_bps = 500 order by created_at limit 1), '6211', 3),
  ('Suiting & Shirting Fabric', 'fabric', (select id from public.tax_rates where rate_bps = 500 order by created_at limit 1), '5208', 10),
  ('Silk & Bridal Fabric', 'fabric', (select id from public.tax_rates where rate_bps = 500 order by created_at limit 1), '5007', 5),
  ('Tailoring Accessories', 'accessory', (select id from public.tax_rates where rate_bps = 1200 order by created_at limit 1), '9606', 20)
on conflict (name) do nothing;

-- -----------------------------------------------------------------------------
-- 2. PRODUCTS, VARIANTS, PHOTOS & PROTECTED COST TABLE
-- -----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  category_id uuid not null references public.categories (id),
  brand_id uuid references public.brands (id),
  product_type text not null check (product_type in ('ready_made', 'fabric', 'accessory')),
  unit text not null check (unit in ('piece', 'metre', 'set', 'box', 'roll', 'pair')) default 'piece',
  hsn_code text not null default '',
  description text not null default '',
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category on public.products (category_id);
create index if not exists idx_products_type on public.products (product_type);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique check (char_length(trim(sku)) >= 2),
  barcode text unique,
  size text not null default '',
  colour text not null default '',
  variant_label text not null default '',
  sell_price_paise bigint not null check (sell_price_paise >= 0),
  mrp_paise bigint check (mrp_paise is null or mrp_paise >= 0),
  reorder_level numeric(12, 3) not null default 0 check (reorder_level >= 0),
  tax_override_id uuid references public.tax_rates (id),
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_variants_product on public.product_variants (product_id);
create index if not exists idx_variants_barcode on public.product_variants (barcode) where barcode is not null;

-- Protected cost table: RLS grants access ONLY to Owner and Manager!
create table if not exists public.variant_costs (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  cost_paise bigint not null default 0 check (cost_paise >= 0),
  last_purchase_paise bigint check (last_purchase_paise is null or last_purchase_paise >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_photos (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  storage_path text not null,
  public_url text not null,
  sort_order integer not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 3. IMMUTABLE STOCK LEDGER (Single source of truth for quantities)
-- -----------------------------------------------------------------------------
create table if not exists public.stock_ledger (
  id bigserial primary key,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  movement_type text not null check (movement_type in (
    'opening',
    'purchase',
    'sale',
    'sale_return',
    'purchase_return',
    'damage',
    'adjustment',
    'used_in_stitching',
    'count_variance',
    'transfer_in',
    'transfer_out'
  )),
  qty_delta numeric(12, 3) not null check (qty_delta <> 0),
  reference_type text not null default '',
  reference_id uuid,
  reference_no text not null default '',
  reason text not null default '',
  created_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_ledger_variant on public.stock_ledger (variant_id, created_at desc);
create index if not exists idx_stock_ledger_type on public.stock_ledger (movement_type);

-- Protected cost companion for stock ledger (Owner/Manager only)
create table if not exists public.stock_ledger_costs (
  ledger_id bigint primary key references public.stock_ledger (id) on delete cascade,
  unit_cost_paise bigint not null check (unit_cost_paise >= 0)
);

-- Block direct UPDATE/DELETE on stock_ledger except inside clear_demo_data()
create or replace function public.guard_stock_ledger_immutable()
returns trigger
language plpgsql
as $$
begin
  if current_setting('darzidesk.allow_demo_cleanup', true) = 'on' and old.is_demo = true then
    return old;
  end if;
  raise exception 'stock_ledger is append-only and cannot be updated or deleted';
end;
$$;

drop trigger if exists trg_stock_ledger_immutable on public.stock_ledger;
create trigger trg_stock_ledger_immutable
  before update or delete on public.stock_ledger
  for each row execute function public.guard_stock_ledger_immutable();

-- Calculated stock levels view (no stored mutable qty column!)
create or replace view public.variant_stock_levels
with (security_invoker = true) as
select
  v.id as variant_id,
  v.product_id,
  coalesce(sum(l.qty_delta), 0)::numeric(12, 3) as on_hand_qty,
  max(l.created_at) as last_movement_at
from public.product_variants v
left join public.stock_ledger l on l.variant_id = v.id
group by v.id, v.product_id;

-- -----------------------------------------------------------------------------
-- 4. SUPPLIERS, PURCHASE ORDERS & GOODS RECEIVED NOTES (GRN)
-- -----------------------------------------------------------------------------
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  contact_person text not null default '',
  phone text not null default '',
  email text not null default '',
  gstin text not null default '',
  address text not null default '',
  notes text not null default '',
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_no text not null unique,
  supplier_id uuid not null references public.suppliers (id),
  order_date date not null default current_date,
  expected_date date,
  status text not null check (status in ('draft', 'sent', 'partial', 'received', 'cancelled')) default 'draft',
  notes text not null default '',
  created_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id),
  ordered_qty numeric(12, 3) not null check (ordered_qty > 0),
  received_qty numeric(12, 3) not null default 0 check (received_qty >= 0),
  is_demo boolean not null default false
);

-- Protected PO costs (Owner/Manager only)
create table if not exists public.po_item_costs (
  po_item_id uuid primary key references public.purchase_order_items (id) on delete cascade,
  unit_cost_paise bigint not null check (unit_cost_paise >= 0),
  tax_rate_bps integer not null default 0 check (tax_rate_bps >= 0 and tax_rate_bps <= 5000)
);

create table if not exists public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  grn_no text not null unique,
  po_id uuid references public.purchase_orders (id),
  supplier_id uuid not null references public.suppliers (id),
  supplier_invoice_no text not null default '',
  received_date date not null default current_date,
  notes text not null default '',
  created_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.goods_receipt_items (
  id uuid primary key default gen_random_uuid(),
  grn_id uuid not null references public.goods_receipts (id) on delete cascade,
  po_item_id uuid references public.purchase_order_items (id),
  variant_id uuid not null references public.product_variants (id),
  qty_received numeric(12, 3) not null check (qty_received > 0),
  is_demo boolean not null default false
);

-- Protected GRN costs (Owner/Manager only)
create table if not exists public.grn_item_costs (
  grn_item_id uuid primary key references public.goods_receipt_items (id) on delete cascade,
  unit_cost_paise bigint not null check (unit_cost_paise >= 0),
  tax_rate_bps integer not null default 0 check (tax_rate_bps >= 0 and tax_rate_bps <= 5000)
);

-- -----------------------------------------------------------------------------
-- 5. STOCK COUNT SESSIONS
-- -----------------------------------------------------------------------------
create table if not exists public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  count_no text not null unique,
  count_date date not null default current_date,
  status text not null check (status in ('draft', 'posted', 'cancelled')) default 'draft',
  notes text not null default '',
  created_by uuid references public.profiles (id),
  posted_by uuid references public.profiles (id),
  posted_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_count_items (
  id uuid primary key default gen_random_uuid(),
  stock_count_id uuid not null references public.stock_counts (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id),
  system_qty numeric(12, 3) not null,
  counted_qty numeric(12, 3) not null check (counted_qty >= 0),
  variance_qty numeric(12, 3) generated always as (counted_qty - system_qty) stored,
  unique (stock_count_id, variant_id)
);

-- updated_at triggers
drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists trg_variants_updated_at on public.product_variants;
create trigger trg_variants_updated_at before update on public.product_variants
  for each row execute function public.set_updated_at();

drop trigger if exists trg_variant_costs_updated_at on public.variant_costs;
create trigger trg_variant_costs_updated_at before update on public.variant_costs
  for each row execute function public.set_updated_at();

drop trigger if exists trg_suppliers_updated_at on public.suppliers;
create trigger trg_suppliers_updated_at before update on public.suppliers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_purchase_orders_updated_at on public.purchase_orders;
create trigger trg_purchase_orders_updated_at before update on public.purchase_orders
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. TRANSACTIONAL RPCS
-- -----------------------------------------------------------------------------

-- Create product + initial variant + protected cost + optional opening ledger entry
create or replace function public.create_product_with_variant(
  p_product jsonb,
  p_variant jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product_id uuid;
  v_variant_id uuid;
  v_opening_qty numeric(12, 3);
  v_cost_paise bigint;
  v_ledger_id bigint;
  v_sku text;
  v_barcode text;
begin
  if not public.is_owner_or_manager() then
    raise exception 'Permission denied: only owner or manager can create products';
  end if;

  insert into public.products (name, category_id, brand_id, product_type, unit, hsn_code, description)
  values (
    trim(p_product ->> 'name'),
    (p_product ->> 'category_id')::uuid,
    nullif(p_product ->> 'brand_id', '')::uuid,
    p_product ->> 'product_type',
    coalesce(nullif(p_product ->> 'unit', ''), 'piece'),
    coalesce(trim(p_product ->> 'hsn_code'), ''),
    coalesce(trim(p_product ->> 'description'), '')
  )
  returning id into v_product_id;

  v_sku := upper(trim(p_variant ->> 'sku'));
  v_barcode := nullif(trim(p_variant ->> 'barcode'), '');
  if v_barcode is null then
    v_barcode := 'DD' || lpad(floor(random() * 9999999999)::bigint::text, 10, '0');
  end if;

  insert into public.product_variants (
    product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, tax_override_id
  )
  values (
    v_product_id,
    v_sku,
    v_barcode,
    coalesce(trim(p_variant ->> 'size'), ''),
    coalesce(trim(p_variant ->> 'colour'), ''),
    trim(concat_ws(' / ', nullif(trim(p_variant ->> 'size'), ''), nullif(trim(p_variant ->> 'colour'), ''))),
    (p_variant ->> 'sell_price_paise')::bigint,
    nullif(p_variant ->> 'mrp_paise', '')::bigint,
    coalesce(nullif(p_variant ->> 'reorder_level', '')::numeric, 0),
    nullif(p_variant ->> 'tax_override_id', '')::uuid
  )
  returning id into v_variant_id;

  v_cost_paise := coalesce(nullif(p_variant ->> 'cost_paise', '')::bigint, 0);
  insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
  values (v_variant_id, v_cost_paise, v_cost_paise);

  v_opening_qty := coalesce(nullif(p_variant ->> 'opening_qty', '')::numeric, 0);
  if v_opening_qty > 0 then
    insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reference_id, reason, created_by)
    values (v_variant_id, 'opening', v_opening_qty, 'product', v_product_id, 'Opening stock', auth.uid())
    returning id into v_ledger_id;

    insert into public.stock_ledger_costs (ledger_id, unit_cost_paise)
    values (v_ledger_id, v_cost_paise);
  end if;

  perform public.log_audit(
    'product.created',
    'products',
    v_product_id::text,
    jsonb_build_object('sku', v_sku, 'name', p_product ->> 'name', 'opening_qty', v_opening_qty)
  );

  return jsonb_build_object('product_id', v_product_id, 'variant_id', v_variant_id, 'barcode', v_barcode);
end;
$$;

-- Add or update a variant (never touches stock quantity directly!)
create or replace function public.upsert_product_variant(
  p_variant_id uuid,
  p_product_id uuid,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_sku text := upper(trim(p_payload ->> 'sku'));
  v_barcode text := nullif(trim(p_payload ->> 'barcode'), '');
  v_cost bigint := coalesce(nullif(p_payload ->> 'cost_paise', '')::bigint, 0);
  v_opening numeric(12, 3) := coalesce(nullif(p_payload ->> 'opening_qty', '')::numeric, 0);
  v_ledger_id bigint;
begin
  if not public.is_owner_or_manager() then
    raise exception 'Permission denied: only owner or manager can manage variants';
  end if;

  if p_variant_id is null then
    if v_barcode is null then
      v_barcode := 'DD' || lpad(floor(random() * 9999999999)::bigint::text, 10, '0');
    end if;

    insert into public.product_variants (
      product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, tax_override_id, is_active
    )
    values (
      p_product_id,
      v_sku,
      v_barcode,
      coalesce(trim(p_payload ->> 'size'), ''),
      coalesce(trim(p_payload ->> 'colour'), ''),
      trim(concat_ws(' / ', nullif(trim(p_payload ->> 'size'), ''), nullif(trim(p_payload ->> 'colour'), ''))),
      (p_payload ->> 'sell_price_paise')::bigint,
      nullif(p_payload ->> 'mrp_paise', '')::bigint,
      coalesce(nullif(p_payload ->> 'reorder_level', '')::numeric, 0),
      nullif(p_payload ->> 'tax_override_id', '')::uuid,
      coalesce((p_payload ->> 'is_active')::boolean, true)
    )
    returning id into v_id;

    insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
    values (v_id, v_cost, v_cost);

    if v_opening > 0 then
      insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reference_id, reason, created_by)
      values (v_id, 'opening', v_opening, 'variant', v_id, 'Opening stock', auth.uid())
      returning id into v_ledger_id;
      insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, v_cost);
    end if;

    perform public.log_audit('variant.created', 'product_variants', v_id::text, jsonb_build_object('sku', v_sku));
  else
    update public.product_variants
    set
      sku = v_sku,
      barcode = coalesce(v_barcode, barcode),
      size = coalesce(trim(p_payload ->> 'size'), ''),
      colour = coalesce(trim(p_payload ->> 'colour'), ''),
      variant_label = trim(concat_ws(' / ', nullif(trim(p_payload ->> 'size'), ''), nullif(trim(p_payload ->> 'colour'), ''))),
      sell_price_paise = (p_payload ->> 'sell_price_paise')::bigint,
      mrp_paise = nullif(p_payload ->> 'mrp_paise', '')::bigint,
      reorder_level = coalesce(nullif(p_payload ->> 'reorder_level', '')::numeric, reorder_level),
      tax_override_id = nullif(p_payload ->> 'tax_override_id', '')::uuid,
      is_active = coalesce((p_payload ->> 'is_active')::boolean, is_active)
    where id = p_variant_id
    returning id into v_id;

    if not found then
      raise exception 'Variant not found';
    end if;

    if p_payload ? 'cost_paise' then
      insert into public.variant_costs (variant_id, cost_paise)
      values (v_id, v_cost)
      on conflict (variant_id) do update set cost_paise = excluded.cost_paise;
    end if;

    perform public.log_audit('variant.updated', 'product_variants', v_id::text, jsonb_build_object('sku', v_sku));
  end if;

  return v_id;
end;
$$;

-- Append a manual stock movement (adjustment, damage, used_in_stitching, purchase_return)
create or replace function public.record_stock_movement(
  p_variant_id uuid,
  p_movement_type text,
  p_qty_delta numeric,
  p_reason text,
  p_unit_cost_paise bigint default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ledger_id bigint;
  v_cost bigint;
begin
  if not public.is_owner_or_manager() then
    raise exception 'Permission denied: only owner or manager can record stock adjustments';
  end if;

  if p_qty_delta = 0 then
    raise exception 'Quantity change cannot be zero';
  end if;

  if p_movement_type not in ('opening', 'damage', 'adjustment', 'used_in_stitching', 'purchase_return', 'sale_return') then
    raise exception 'Use GRN for purchases, POS for sales, and Stock Count for count variances';
  end if;

  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A reason is required for every stock movement';
  end if;

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by)
  values (p_variant_id, p_movement_type, p_qty_delta, 'manual', trim(p_reason), auth.uid())
  returning id into v_ledger_id;

  v_cost := coalesce(p_unit_cost_paise, (select cost_paise from public.variant_costs where variant_id = p_variant_id), 0);
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise)
  values (v_ledger_id, v_cost);

  perform public.log_audit(
    'stock.movement_recorded',
    'stock_ledger',
    v_ledger_id::text,
    jsonb_build_object('variant_id', p_variant_id, 'type', p_movement_type, 'qty_delta', p_qty_delta, 'reason', trim(p_reason))
  );

  return v_ledger_id;
end;
$$;

-- Create Purchase Order atomically with protected PO item costs
create or replace function public.create_purchase_order(
  p_supplier_id uuid,
  p_expected_date date,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_po_no text;
  v_po_id uuid;
  v_item jsonb;
  v_po_item_id uuid;
begin
  if not public.is_owner_or_manager() then
    raise exception 'Permission denied: only owner or manager can create purchase orders';
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Purchase order must contain at least one item';
  end if;

  select po_prefix into v_prefix from public.shop_settings where id = 1;
  v_po_no := public.next_doc_number(coalesce(v_prefix, 'PO'), 4);

  insert into public.purchase_orders (po_no, supplier_id, expected_date, status, notes, created_by)
  values (v_po_no, p_supplier_id, p_expected_date, 'sent', coalesce(trim(p_notes), ''), auth.uid())
  returning id into v_po_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    insert into public.purchase_order_items (po_id, variant_id, ordered_qty)
    values (
      v_po_id,
      (v_item ->> 'variant_id')::uuid,
      (v_item ->> 'ordered_qty')::numeric
    )
    returning id into v_po_item_id;

    insert into public.po_item_costs (po_item_id, unit_cost_paise, tax_rate_bps)
    values (
      v_po_item_id,
      coalesce((v_item ->> 'unit_cost_paise')::bigint, 0),
      coalesce((v_item ->> 'tax_rate_bps')::integer, 0)
    );
  end loop;

  perform public.log_audit('po.created', 'purchase_orders', v_po_id::text, jsonb_build_object('po_no', v_po_no));
  return jsonb_build_object('po_id', v_po_id, 'po_no', v_po_no);
end;
$$;

-- Confirm Goods Received Note (GRN): atomically creates GRN + appends stock_ledger purchase rows + updates PO status & last cost
create or replace function public.confirm_grn(
  p_supplier_id uuid,
  p_po_id uuid,
  p_supplier_invoice_no text,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_grn_no text;
  v_grn_id uuid;
  v_item jsonb;
  v_grn_item_id uuid;
  v_po_item_id uuid;
  v_variant_id uuid;
  v_qty numeric(12, 3);
  v_cost bigint;
  v_tax_bps integer;
  v_ledger_id bigint;
  v_remaining numeric(12, 3);
begin
  if not public.is_owner_or_manager() then
    raise exception 'Permission denied: only owner or manager can receive goods';
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'GRN must contain at least one received item';
  end if;

  select grn_prefix into v_prefix from public.shop_settings where id = 1;
  v_grn_no := public.next_doc_number(coalesce(v_prefix, 'GRN'), 4);

  insert into public.goods_receipts (grn_no, po_id, supplier_id, supplier_invoice_no, notes, created_by)
  values (v_grn_no, p_po_id, p_supplier_id, coalesce(trim(p_supplier_invoice_no), ''), coalesce(trim(p_notes), ''), auth.uid())
  returning id into v_grn_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_variant_id := (v_item ->> 'variant_id')::uuid;
    v_po_item_id := nullif(v_item ->> 'po_item_id', '')::uuid;
    v_qty := (v_item ->> 'qty_received')::numeric;
    v_cost := coalesce((v_item ->> 'unit_cost_paise')::bigint, 0);
    v_tax_bps := coalesce((v_item ->> 'tax_rate_bps')::integer, 0);

    if v_qty <= 0 then
      raise exception 'Received quantity must be greater than zero';
    end if;

    insert into public.goods_receipt_items (grn_id, po_item_id, variant_id, qty_received)
    values (v_grn_id, v_po_item_id, v_variant_id, v_qty)
    returning id into v_grn_item_id;

    insert into public.grn_item_costs (grn_item_id, unit_cost_paise, tax_rate_bps)
    values (v_grn_item_id, v_cost, v_tax_bps);

    -- Append immutable purchase row to stock_ledger
    insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reference_id, reference_no, reason, created_by)
    values (v_variant_id, 'purchase', v_qty, 'grn', v_grn_id, v_grn_no, 'Goods received', auth.uid())
    returning id into v_ledger_id;

    insert into public.stock_ledger_costs (ledger_id, unit_cost_paise)
    values (v_ledger_id, v_cost);

    -- Track latest purchase cost
    insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
    values (v_variant_id, v_cost, v_cost)
    on conflict (variant_id) do update
      set last_purchase_paise = excluded.last_purchase_paise,
          cost_paise = case when public.variant_costs.cost_paise = 0 then excluded.cost_paise else public.variant_costs.cost_paise end;

    if v_po_item_id is not null then
      update public.purchase_order_items
      set received_qty = received_qty + v_qty
      where id = v_po_item_id;
    end if;
  end loop;

  if p_po_id is not null then
    select coalesce(sum(greatest(ordered_qty - received_qty, 0)), 0)
    into v_remaining
    from public.purchase_order_items
    where po_id = p_po_id;

    update public.purchase_orders
    set status = case when v_remaining = 0 then 'received' else 'partial' end
    where id = p_po_id;
  end if;

  perform public.log_audit('grn.confirmed', 'goods_receipts', v_grn_id::text, jsonb_build_object('grn_no', v_grn_no, 'po_id', p_po_id));
  return jsonb_build_object('grn_id', v_grn_id, 'grn_no', v_grn_no);
end;
$$;

-- Create & optionally post a Stock Count session (posts exact count_variance to ledger)
create or replace function public.save_and_post_stock_count(
  p_notes text,
  p_items jsonb,
  p_post_now boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count_no text;
  v_count_id uuid;
  v_item jsonb;
  v_variant_id uuid;
  v_system_qty numeric(12, 3);
  v_counted_qty numeric(12, 3);
  v_variance numeric(12, 3);
  v_ledger_id bigint;
  v_adjusted integer := 0;
begin
  if not public.is_owner_or_manager() then
    raise exception 'Permission denied: only owner or manager can post stock counts';
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Add at least one item to stock count';
  end if;

  v_count_no := public.next_doc_number('CNT', 4);

  insert into public.stock_counts (count_no, status, notes, created_by, posted_by, posted_at)
  values (
    v_count_no,
    case when p_post_now then 'posted' else 'draft' end,
    coalesce(trim(p_notes), ''),
    auth.uid(),
    case when p_post_now then auth.uid() else null end,
    case when p_post_now then now() else null end
  )
  returning id into v_count_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_variant_id := (v_item ->> 'variant_id')::uuid;
    v_counted_qty := (v_item ->> 'counted_qty')::numeric;
    select coalesce(sum(qty_delta), 0)::numeric(12, 3) into v_system_qty
    from public.stock_ledger
    where variant_id = v_variant_id;

    insert into public.stock_count_items (stock_count_id, variant_id, system_qty, counted_qty)
    values (v_count_id, v_variant_id, v_system_qty, v_counted_qty);

    v_variance := v_counted_qty - v_system_qty;
    if p_post_now and v_variance <> 0 then
      insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reference_id, reference_no, reason, created_by)
      values (v_variant_id, 'count_variance', v_variance, 'stock_count', v_count_id, v_count_no, 'Physical stock count variance', auth.uid())
      returning id into v_ledger_id;

      insert into public.stock_ledger_costs (ledger_id, unit_cost_paise)
      values (v_ledger_id, coalesce((select cost_paise from public.variant_costs where variant_id = v_variant_id), 0));

      v_adjusted := v_adjusted + 1;
    end if;
  end loop;

  perform public.log_audit('stock_count.saved', 'stock_counts', v_count_id::text, jsonb_build_object('count_no', v_count_no, 'posted', p_post_now, 'adjusted_items', v_adjusted));
  return jsonb_build_object('count_id', v_count_id, 'count_no', v_count_no, 'adjusted_items', v_adjusted);
end;
$$;

-- Extend clear_demo_data() for Phase 2 demo tables (FK-safe order)
create or replace function public.clear_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ledger_del integer := 0;
  v_variants_del integer := 0;
  v_products_del integer := 0;
  v_suppliers_del integer := 0;
  v_tax_del integer := 0;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can clear demo data';
  end if;

  perform set_config('darzidesk.allow_demo_cleanup', 'on', true);

  delete from public.stock_counts where is_demo = true;
  delete from public.goods_receipts where is_demo = true;
  delete from public.purchase_orders where is_demo = true;

  delete from public.stock_ledger where is_demo = true;
  get diagnostics v_ledger_del = row_count;

  delete from public.product_variants where is_demo = true;
  get diagnostics v_variants_del = row_count;

  delete from public.products where is_demo = true;
  get diagnostics v_products_del = row_count;

  delete from public.brands where is_demo = true;
  delete from public.categories where is_demo = true;

  delete from public.suppliers where is_demo = true;
  get diagnostics v_suppliers_del = row_count;

  delete from public.tax_rates where is_demo = true;
  get diagnostics v_tax_del = row_count;

  perform set_config('darzidesk.allow_demo_cleanup', 'off', true);

  perform public.log_audit(
    'demo_data.cleared',
    'system',
    'all',
    jsonb_build_object(
      'stock_ledger_deleted', v_ledger_del,
      'variants_deleted', v_variants_del,
      'products_deleted', v_products_del,
      'suppliers_deleted', v_suppliers_del,
      'tax_rates_deleted', v_tax_del
    )
  );

  return jsonb_build_object(
    'stock_ledger_deleted', v_ledger_del,
    'variants_deleted', v_variants_del,
    'products_deleted', v_products_del,
    'suppliers_deleted', v_suppliers_del,
    'tax_rates_deleted', v_tax_del
  );
end;
$$;

-- Extend export_backup_snapshot() with Phase 2 tables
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
    'schema_version', '0002_phase2',
    'exported_at', now(),
    'tables', jsonb_build_object(
      'shop_settings', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.shop_settings t),
      'profiles', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.profiles t),
      'tax_rates', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.tax_rates t),
      'categories', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.categories t),
      'brands', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.brands t),
      'products', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.products t),
      'product_variants', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.product_variants t),
      'variant_costs', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.variant_costs t),
      'stock_ledger', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.stock_ledger t),
      'stock_ledger_costs', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.stock_ledger_costs t),
      'suppliers', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.suppliers t),
      'purchase_orders', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.purchase_orders t),
      'goods_receipts', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.goods_receipts t),
      'stock_counts', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.stock_counts t),
      'audit_logs', (select coalesce(jsonb_agg(t), '[]'::jsonb) from public.audit_logs t)
    )
  );

  perform public.log_audit('backup.exported', 'backup_logs', 'snapshot', jsonb_build_object('format', 'json', 'version', '0002_phase2'));
  return v_snapshot;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.brands enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.variant_costs enable row level security;
alter table public.product_photos enable row level security;
alter table public.stock_ledger enable row level security;
alter table public.stock_ledger_costs enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.po_item_costs enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.goods_receipt_items enable row level security;
alter table public.grn_item_costs enable row level security;
alter table public.stock_counts enable row level security;
alter table public.stock_count_items enable row level security;

-- Read catalog for Sales/Manager/Owner; write for Owner/Manager
create policy categories_read on public.categories for select to authenticated using (public.is_sales_or_above());
create policy categories_write on public.categories for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

create policy brands_read on public.brands for select to authenticated using (public.is_sales_or_above());
create policy brands_write on public.brands for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

create policy products_read on public.products for select to authenticated using (public.is_sales_or_above());
create policy products_write on public.products for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

create policy variants_read on public.product_variants for select to authenticated using (public.is_sales_or_above());
create policy variants_write on public.product_variants for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

create policy photos_read on public.product_photos for select to authenticated using (public.is_sales_or_above());
create policy photos_write on public.product_photos for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

-- Stock ledger: Sales can read qty movements (no costs) so variant_stock_levels view works; NO direct INSERT/UPDATE/DELETE
create policy stock_ledger_read on public.stock_ledger for select to authenticated using (public.is_sales_or_above());

-- COST TABLES: strictly OWNER & MANAGER ONLY (Sales and Staff blocked at database level!)
create policy variant_costs_om on public.variant_costs for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy ledger_costs_om on public.stock_ledger_costs for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy po_item_costs_om on public.po_item_costs for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy grn_item_costs_om on public.grn_item_costs for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

-- Suppliers, POs, GRNs, Stock Counts: Owner & Manager only
create policy suppliers_om on public.suppliers for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy po_om on public.purchase_orders for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy po_items_om on public.purchase_order_items for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy grn_om on public.goods_receipts for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy grn_items_om on public.goods_receipt_items for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy stock_counts_om on public.stock_counts for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
create policy stock_count_items_om on public.stock_count_items for all to authenticated using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());

-- Storage bucket for product photos
insert into storage.buckets (id, name, public)
values ('product-photos', 'product-photos', true)
on conflict (id) do nothing;

drop policy if exists product_photos_public_read on storage.objects;
create policy product_photos_public_read on storage.objects
  for select using (bucket_id = 'product-photos');

drop policy if exists product_photos_om_write on storage.objects;
create policy product_photos_om_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-photos' and public.is_owner_or_manager());

drop policy if exists product_photos_om_delete on storage.objects;
create policy product_photos_om_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-photos' and public.is_owner_or_manager());
