-- =============================================================================
-- DarziDesk — Migration 0008: Module 8 — Multiple Showrooms & Central Workshop
-- One login, top-bar showroom switcher, per-showroom stock & bill series,
-- inter-showroom stock transfers with mismatch tracking, and RLS isolation.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. LOCATIONS (Showrooms & Central Workshop)
-- -----------------------------------------------------------------------------
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  code text not null unique check (char_length(trim(code)) >= 2),
  type text not null check (type in ('showroom', 'workshop')) default 'showroom',
  address text not null default '',
  phone text not null default '',
  gstin text not null default '',
  state_code text not null default '27',
  invoice_prefix text not null default 'INV',
  order_prefix text not null default 'ORD',
  tag_prefix text not null default 'TAG',
  po_prefix text not null default 'PO',
  printer_defaults jsonb not null default '{"invoice":"a4","slip":"80mm","label":"label"}'::jsonb,
  is_default boolean not null default false,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_locations_updated_at on public.locations;
create trigger trg_locations_updated_at before update on public.locations
  for each row execute function public.set_updated_at();

-- User-to-location assignment (Owner sees all; others see assigned only)
create table if not exists public.user_locations (
  user_id uuid not null references public.profiles (id) on delete cascade,
  location_id uuid not null references public.locations (id) on delete cascade,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, location_id)
);

-- Per-showroom gap-free document sequences
create table if not exists public.location_doc_sequences (
  location_id uuid not null references public.locations (id) on delete cascade,
  doc_type text not null check (doc_type in (
    'invoice', 'estimate', 'credit_note', 'order', 'tag', 'po', 'grn', 'transfer', 'receipt', 'cust_fabric'
  )),
  current_value bigint not null default 0,
  primary key (location_id, doc_type)
);

-- -----------------------------------------------------------------------------
-- 2. STOCK TRANSFERS (Request -> Send -> Receive w/ Mismatch)
-- -----------------------------------------------------------------------------
create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  transfer_no text not null unique,
  from_location_id uuid not null references public.locations (id),
  to_location_id uuid not null references public.locations (id),
  status text not null check (status in ('requested', 'in_transit', 'received', 'received_with_mismatch', 'cancelled')) default 'requested',
  notes text not null default '',
  requested_by uuid references public.profiles (id),
  sent_by uuid references public.profiles (id),
  received_by uuid references public.profiles (id),
  sent_at timestamptz,
  received_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_location_id <> to_location_id)
);

drop trigger if exists trg_stock_transfers_updated_at on public.stock_transfers;
create trigger trg_stock_transfers_updated_at before update on public.stock_transfers
  for each row execute function public.set_updated_at();

create table if not exists public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id),
  requested_qty numeric(12, 3) not null check (requested_qty > 0),
  sent_qty numeric(12, 3) not null default 0 check (sent_qty >= 0),
  received_qty numeric(12, 3) not null default 0 check (received_qty >= 0),
  mismatch_qty numeric(12, 3) generated always as (received_qty - sent_qty) stored,
  mismatch_reason text not null default '',
  unique (transfer_id, variant_id)
);

-- -----------------------------------------------------------------------------
-- 3. SEED DEFAULT MAIN SHOWROOM, CENTRAL WORKSHOP & DEMO BRANCH 2
-- -----------------------------------------------------------------------------
insert into public.locations (name, code, type, address, phone, gstin, state_code, invoice_prefix, order_prefix, tag_prefix, po_prefix, is_default, is_active, is_demo)
values
  ('Main Showroom', 'SHW-1', 'showroom', 'Linking Road, Bandra West, Mumbai', '9820000001', '27AABCD1234F1Z5', '27', 'INV', 'ORD', 'TAG', 'PO', true, true, false),
  ('Central Workshop', 'WKP-1', 'workshop', 'Lower Parel Industrial Estate, Mumbai', '9820000002', '27AABCD1234F1Z5', '27', 'WKP', 'WKO', 'WKT', 'WPO', false, true, false),
  ('Branch Showroom 2 (Juhu)', 'SHW-2', 'showroom', 'Juhu Tara Road, Mumbai', '9820000003', '27AABCD1234F1Z5', '27', 'JHU', 'JHO', 'JHT', 'JPO', false, true, true)
on conflict (code) do nothing;

-- -----------------------------------------------------------------------------
-- 4. ADD location_id TO EXISTING TABLES & BACKFILL TO DEFAULT SHOWROOM
-- -----------------------------------------------------------------------------
alter table public.stock_ledger add column if not exists location_id uuid references public.locations (id);
alter table public.invoices add column if not exists location_id uuid references public.locations (id);
alter table public.payments add column if not exists location_id uuid references public.locations (id);
alter table public.service_orders add column if not exists booked_location_id uuid references public.locations (id);
alter table public.service_jobs add column if not exists booked_location_id uuid references public.locations (id);
alter table public.service_jobs add column if not exists workshop_location_id uuid references public.locations (id);
alter table public.service_jobs add column if not exists delivery_location_id uuid references public.locations (id);
alter table public.purchase_orders add column if not exists location_id uuid references public.locations (id);
alter table public.goods_receipts add column if not exists location_id uuid references public.locations (id);
alter table public.stock_counts add column if not exists location_id uuid references public.locations (id);

do $$
declare
  v_default_id uuid := (select id from public.locations where is_default = true limit 1);
  v_workshop_id uuid := (select id from public.locations where code = 'WKP-1' limit 1);
begin
  if v_default_id is not null then
    perform set_config('darzidesk.allow_demo_cleanup', 'on', true);
    update public.stock_ledger set location_id = v_default_id where location_id is null;
    perform set_config('darzidesk.allow_demo_cleanup', 'off', true);
    update public.invoices set location_id = v_default_id where location_id is null;
    update public.payments set location_id = v_default_id where location_id is null;
    update public.service_orders set booked_location_id = v_default_id where booked_location_id is null;
    update public.service_jobs set
      booked_location_id = coalesce(booked_location_id, v_default_id),
      workshop_location_id = coalesce(workshop_location_id, v_workshop_id, v_default_id),
      delivery_location_id = coalesce(delivery_location_id, v_default_id);
    update public.purchase_orders set location_id = v_default_id where location_id is null;
    update public.goods_receipts set location_id = v_default_id where location_id is null;
    update public.stock_counts set location_id = v_default_id where location_id is null;
  end if;
end $$;

create index if not exists idx_stock_ledger_location on public.stock_ledger (location_id, variant_id);
create index if not exists idx_invoices_location on public.invoices (location_id, invoice_date);
create index if not exists idx_service_jobs_locations on public.service_jobs (booked_location_id, workshop_location_id, delivery_location_id);

-- Per-showroom stock level view
create or replace view public.variant_location_stock_v as
select
  l.id as location_id,
  l.name as location_name,
  l.code as location_code,
  pv.id as variant_id,
  coalesce(sum(sl.qty_delta), 0)::numeric(12, 3) as on_hand_qty
from public.locations l
cross join public.product_variants pv
left join public.stock_ledger sl
  on sl.location_id = l.id and sl.variant_id = pv.id
where l.is_active = true
group by l.id, l.name, l.code, pv.id;

-- -----------------------------------------------------------------------------
-- 5. LOCATION ACCESS HELPER & PER-SHOWROOM DOCUMENT NUMBERING
-- -----------------------------------------------------------------------------
create or replace function public.can_access_location(p_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_owner()
    or p_location_id is null
    or exists (
      select 1 from public.user_locations ul
      where ul.user_id = auth.uid() and ul.location_id = p_location_id
    )
    or (
      -- Backwards-compatible fallback if no user_locations rows exist yet for this user
      not exists (select 1 from public.user_locations ul2 where ul2.user_id = auth.uid())
      and exists (select 1 from public.locations l where l.id = p_location_id and l.is_default = true)
    )
$$;

create or replace function public.next_location_doc_number(
  p_location_id uuid,
  p_doc_type text,
  p_prefix text,
  p_pad integer default 4
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next bigint;
  v_loc_code text;
begin
  insert into public.location_doc_sequences (location_id, doc_type, current_value)
  values (p_location_id, p_doc_type, 1)
  on conflict (location_id, doc_type) do update
    set current_value = public.location_doc_sequences.current_value + 1
  returning current_value into v_next;

  select code into v_loc_code from public.locations where id = p_location_id;
  return coalesce(nullif(trim(p_prefix), ''), 'DOC') || '-' || coalesce(v_loc_code, 'MAIN') || '-' || lpad(v_next::text, p_pad, '0');
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. LOCATION & TRANSFER MANAGEMENT RPCS
-- -----------------------------------------------------------------------------
create or replace function public.upsert_location(
  p_id uuid,
  p_name text,
  p_code text,
  p_type text,
  p_address text,
  p_phone text,
  p_gstin text,
  p_state_code text,
  p_invoice_prefix text,
  p_order_prefix text,
  p_tag_prefix text,
  p_po_prefix text,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can manage showrooms and workshops';
  end if;

  if p_id is null then
    insert into public.locations (
      name, code, type, address, phone, gstin, state_code,
      invoice_prefix, order_prefix, tag_prefix, po_prefix, is_active
    )
    values (
      trim(p_name), upper(trim(p_code)), p_type, coalesce(p_address, ''), coalesce(p_phone, ''),
      upper(coalesce(p_gstin, '')), coalesce(nullif(p_state_code, ''), '27'),
      upper(coalesce(nullif(p_invoice_prefix, ''), 'INV')),
      upper(coalesce(nullif(p_order_prefix, ''), 'ORD')),
      upper(coalesce(nullif(p_tag_prefix, ''), 'TAG')),
      upper(coalesce(nullif(p_po_prefix, ''), 'PO')),
      coalesce(p_is_active, true)
    )
    returning id into v_id;
  else
    update public.locations set
      name = trim(p_name),
      code = upper(trim(p_code)),
      type = p_type,
      address = coalesce(p_address, ''),
      phone = coalesce(p_phone, ''),
      gstin = upper(coalesce(p_gstin, '')),
      state_code = coalesce(nullif(p_state_code, ''), '27'),
      invoice_prefix = upper(coalesce(nullif(p_invoice_prefix, ''), 'INV')),
      order_prefix = upper(coalesce(nullif(p_order_prefix, ''), 'ORD')),
      tag_prefix = upper(coalesce(nullif(p_tag_prefix, ''), 'TAG')),
      po_prefix = upper(coalesce(nullif(p_po_prefix, ''), 'PO')),
      is_active = coalesce(p_is_active, true)
    where id = p_id
    returning id into v_id;
  end if;

  perform public.log_audit('location.saved', 'locations', v_id::text, jsonb_build_object('name', p_name, 'code', p_code));
  return v_id;
end;
$$;

create or replace function public.assign_user_locations(
  p_user_id uuid,
  p_location_ids uuid[],
  p_primary_location_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lid uuid;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can assign showroom access';
  end if;

  delete from public.user_locations where user_id = p_user_id;

  if p_location_ids is not null then
    foreach v_lid in array p_location_ids
    loop
      insert into public.user_locations (user_id, location_id, is_primary)
      values (p_user_id, v_lid, v_lid = p_primary_location_id)
      on conflict (user_id, location_id) do update set is_primary = excluded.is_primary;
    end loop;
  end if;

  perform public.log_audit('user_locations.updated', 'profiles', p_user_id::text, jsonb_build_object('location_ids', p_location_ids));
end;
$$;

create or replace function public.create_stock_transfer(
  p_from_location_id uuid,
  p_to_location_id uuid,
  p_notes text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transfer_id uuid;
  v_no text;
  v_item jsonb;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;
  if p_from_location_id = p_to_location_id then
    raise exception 'Source and destination showrooms must be different';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Add at least one item to transfer';
  end if;

  v_no := public.next_location_doc_number(p_from_location_id, 'transfer', 'TRF', 4);

  insert into public.stock_transfers (transfer_no, from_location_id, to_location_id, status, notes, requested_by)
  values (v_no, p_from_location_id, p_to_location_id, 'requested', coalesce(trim(p_notes), ''), auth.uid())
  returning id into v_transfer_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    insert into public.stock_transfer_items (transfer_id, variant_id, requested_qty)
    values (
      v_transfer_id,
      (v_item ->> 'variant_id')::uuid,
      (v_item ->> 'requested_qty')::numeric
    );
  end loop;

  perform public.log_audit('stock_transfer.requested', 'stock_transfers', v_transfer_id::text, jsonb_build_object('transfer_no', v_no));
  return v_transfer_id;
end;
$$;

create or replace function public.send_stock_transfer(
  p_transfer_id uuid,
  p_items jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tr record;
  v_it record;
  v_send_qty numeric;
  v_override jsonb;
  v_on_hand numeric;
  v_cost bigint;
  v_ledger_id bigint;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;

  select * into v_tr from public.stock_transfers where id = p_transfer_id for update;
  if v_tr.id is null then raise exception 'Transfer not found'; end if;
  if v_tr.status <> 'requested' then raise exception 'Only requested transfers can be sent'; end if;
  if not public.can_access_location(v_tr.from_location_id) then raise exception 'Access denied to source showroom'; end if;

  for v_it in select * from public.stock_transfer_items where transfer_id = p_transfer_id
  loop
    v_send_qty := v_it.requested_qty;
    if p_items is not null then
      select elem into v_override from jsonb_array_elements(p_items) elem
      where (elem ->> 'item_id')::uuid = v_it.id limit 1;
      if v_override is not null then
        v_send_qty := coalesce((v_override ->> 'sent_qty')::numeric, v_it.requested_qty);
      end if;
    end if;

    select coalesce(sum(qty_delta), 0) into v_on_hand
    from public.stock_ledger
    where location_id = v_tr.from_location_id and variant_id = v_it.variant_id;

    if v_on_hand < v_send_qty then
      raise exception 'Insufficient stock at source showroom (available: %, requested: %)', v_on_hand, v_send_qty;
    end if;

    update public.stock_transfer_items set sent_qty = v_send_qty where id = v_it.id;

    select coalesce(cost_paise, 0) into v_cost from public.variant_costs where variant_id = v_it.variant_id;

    insert into public.stock_ledger (variant_id, location_id, movement_type, qty_delta, reference_type, reference_id, reason, created_by)
    values (v_it.variant_id, v_tr.from_location_id, 'transfer_out', -v_send_qty, 'stock_transfer', p_transfer_id::text, 'Sent via ' || v_tr.transfer_no, auth.uid())
    returning id into v_ledger_id;

    insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, v_cost);
  end loop;

  update public.stock_transfers set status = 'in_transit', sent_by = auth.uid(), sent_at = now() where id = p_transfer_id;
  perform public.log_audit('stock_transfer.sent', 'stock_transfers', p_transfer_id::text, jsonb_build_object('transfer_no', v_tr.transfer_no));
end;
$$;

create or replace function public.receive_stock_transfer(
  p_transfer_id uuid,
  p_items jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tr record;
  v_it record;
  v_recv_qty numeric;
  v_reason text;
  v_override jsonb;
  v_has_mismatch boolean := false;
  v_cost bigint;
  v_ledger_id bigint;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;

  select * into v_tr from public.stock_transfers where id = p_transfer_id for update;
  if v_tr.id is null then raise exception 'Transfer not found'; end if;
  if v_tr.status <> 'in_transit' then raise exception 'Transfer must be in transit to receive'; end if;
  if not public.can_access_location(v_tr.to_location_id) then raise exception 'Access denied to destination showroom'; end if;

  for v_it in select * from public.stock_transfer_items where transfer_id = p_transfer_id
  loop
    v_recv_qty := v_it.sent_qty;
    v_reason := '';
    if p_items is not null then
      select elem into v_override from jsonb_array_elements(p_items) elem
      where (elem ->> 'item_id')::uuid = v_it.id limit 1;
      if v_override is not null then
        v_recv_qty := coalesce((v_override ->> 'received_qty')::numeric, v_it.sent_qty);
        v_reason := coalesce(trim(v_override ->> 'mismatch_reason'), '');
      end if;
    end if;

    if v_recv_qty <> v_it.sent_qty then
      v_has_mismatch := true;
    end if;

    update public.stock_transfer_items
    set received_qty = v_recv_qty, mismatch_reason = v_reason
    where id = v_it.id;

    if v_recv_qty > 0 then
      select coalesce(cost_paise, 0) into v_cost from public.variant_costs where variant_id = v_it.variant_id;
      insert into public.stock_ledger (variant_id, location_id, movement_type, qty_delta, reference_type, reference_id, reason, created_by)
      values (v_it.variant_id, v_tr.to_location_id, 'transfer_in', v_recv_qty, 'stock_transfer', p_transfer_id::text, 'Received via ' || v_tr.transfer_no, auth.uid())
      returning id into v_ledger_id;
      insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, v_cost);
    end if;
  end loop;

  update public.stock_transfers
  set
    status = case when v_has_mismatch then 'received_with_mismatch' else 'received' end,
    received_by = auth.uid(),
    received_at = now()
  where id = p_transfer_id;

  perform public.log_audit(
    'stock_transfer.received',
    'stock_transfers',
    p_transfer_id::text,
    jsonb_build_object('transfer_no', v_tr.transfer_no, 'has_mismatch', v_has_mismatch)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. ROW-LEVEL SECURITY (Showroom Isolation)
-- -----------------------------------------------------------------------------
alter table public.locations enable row level security;
alter table public.user_locations enable row level security;
alter table public.location_doc_sequences enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_items enable row level security;

create policy locations_read_auth on public.locations
  for select to authenticated using (public.can_access_location(id));
create policy locations_write_owner on public.locations
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy user_locations_read on public.user_locations
  for select to authenticated using (public.is_owner() or user_id = auth.uid());
create policy user_locations_write_owner on public.user_locations
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy transfers_select on public.stock_transfers
  for select to authenticated
  using (public.is_sales_or_above() and (public.can_access_location(from_location_id) or public.can_access_location(to_location_id)));

create policy transfer_items_select on public.stock_transfer_items
  for select to authenticated
  using (exists (
    select 1 from public.stock_transfers st
    where st.id = stock_transfer_items.transfer_id
      and public.is_sales_or_above()
      and (public.can_access_location(st.from_location_id) or public.can_access_location(st.to_location_id))
  ));

-- Security hardening
revoke all on function public.can_access_location(uuid) from public, anon;
revoke all on function public.next_location_doc_number(uuid, text, text, integer) from public, anon;
revoke all on function public.upsert_location(uuid, text, text, text, text, text, text, text, text, text, text, text, boolean) from public, anon;
revoke all on function public.assign_user_locations(uuid, uuid[], uuid) from public, anon;
revoke all on function public.create_stock_transfer(uuid, uuid, text, jsonb) from public, anon;
revoke all on function public.send_stock_transfer(uuid, jsonb) from public, anon;
revoke all on function public.receive_stock_transfer(uuid, jsonb) from public, anon;

grant execute on function public.can_access_location(uuid) to authenticated;
grant execute on function public.upsert_location(uuid, text, text, text, text, text, text, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.assign_user_locations(uuid, uuid[], uuid) to authenticated;
grant execute on function public.create_stock_transfer(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.send_stock_transfer(uuid, jsonb) to authenticated;
grant execute on function public.receive_stock_transfer(uuid, jsonb) to authenticated;
