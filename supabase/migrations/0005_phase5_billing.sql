-- =============================================================================
-- DarziDesk — Phase 5: Billing, GST Invoices, Mixed Retail + Service Bills,
-- Split Payments, Refunds/Exchanges, Balances & Delivery Dues Block
-- Target: PostgreSQL 15+ (Supabase)
-- All money strictly integer paise (bigint).
-- Invoice/payment/stock changes run inside atomic transactions.
-- Cost snapshots live in invoice_item_costs (Owner/Manager ONLY).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. INVOICES, ITEMS, PROTECTED COST SNAPSHOTS & PAYMENTS
-- -----------------------------------------------------------------------------
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique,
  doc_type text not null check (doc_type in ('tax_invoice', 'estimate', 'credit_note', 'exchange_note')) default 'tax_invoice',
  customer_id uuid references public.customers (id),
  customer_name_snapshot text not null default 'Walk-in Customer',
  customer_phone_snapshot text not null default '',
  customer_gstin_snapshot text not null default '',
  parent_invoice_id uuid references public.invoices (id),
  invoice_date date not null default current_date,
  place_of_supply_code text not null default '27',
  is_interstate boolean not null default false,
  prices_include_gst boolean not null default true,
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  taxable_paise bigint not null check (taxable_paise >= 0),
  cgst_paise bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise bigint not null default 0 check (sgst_paise >= 0),
  igst_paise bigint not null default 0 check (igst_paise >= 0),
  round_off_paise integer not null default 0,
  total_paise bigint not null check (total_paise >= 0),
  status text not null check (status in ('draft', 'final', 'cancelled', 'refunded', 'partial_refund')) default 'final',
  client_idempotency_key text unique,
  notes text not null default '',
  created_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_invoices_customer on public.invoices (customer_id);
create index if not exists idx_invoices_date on public.invoices (invoice_date desc);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  line_type text not null check (line_type in ('retail', 'service_job')),
  variant_id uuid references public.product_variants (id),
  job_id uuid references public.service_jobs (id),
  description text not null,
  hsn_sac text not null default '',
  qty numeric(12, 3) not null check (qty > 0),
  unit text not null default 'piece',
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  taxable_paise bigint not null check (taxable_paise >= 0),
  tax_rate_bps integer not null default 0 check (tax_rate_bps >= 0 and tax_rate_bps <= 5000),
  cgst_paise bigint not null default 0,
  sgst_paise bigint not null default 0,
  igst_paise bigint not null default 0,
  line_total_paise bigint not null check (line_total_paise >= 0),
  is_demo boolean not null default false
);

-- Protected cost snapshots for accurate profit reports (Owner/Manager ONLY!)
create table if not exists public.invoice_item_costs (
  invoice_item_id uuid primary key references public.invoice_items (id) on delete cascade,
  unit_cost_paise bigint not null default 0 check (unit_cost_paise >= 0),
  total_cost_paise bigint not null default 0 check (total_cost_paise >= 0)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  invoice_id uuid not null references public.invoices (id) on delete restrict,
  customer_id uuid references public.customers (id),
  direction text not null check (direction in ('in', 'out')) default 'in',
  method text not null check (method in ('cash', 'upi', 'card', 'bank', 'loyalty')),
  amount_paise bigint not null check (amount_paise > 0),
  reference_no text not null default '',
  confirmed boolean not null default true,
  notes text not null default '',
  paid_at timestamptz not null default now(),
  client_idempotency_key text unique,
  recorded_by uuid references public.profiles (id),
  is_demo boolean not null default false
);

create index if not exists idx_payments_invoice on public.payments (invoice_id);
create index if not exists idx_payments_paid_at on public.payments (paid_at desc);

-- Link service_orders.invoice_id FK cleanly
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'fk_service_orders_invoice'
  ) then
    alter table public.service_orders
      add constraint fk_service_orders_invoice
      foreign key (invoice_id) references public.invoices (id) on delete set null;
  end if;
end $$;

-- Computed invoice balances view (single source of truth for paid & due!)
create or replace view public.invoice_balances_v
with (security_invoker = true) as
select
  i.id as invoice_id,
  i.invoice_no,
  i.doc_type,
  i.customer_id,
  i.total_paise,
  i.status,
  coalesce(sum(case when p.direction = 'in' and p.confirmed then p.amount_paise else 0 end), 0)::bigint as received_paise,
  coalesce(sum(case when p.direction = 'out' and p.confirmed then p.amount_paise else 0 end), 0)::bigint as refunded_paise,
  coalesce(sum(case when p.confirmed then (case when p.direction = 'in' then p.amount_paise else -p.amount_paise end) else 0 end), 0)::bigint as net_paid_paise,
  greatest(
    0,
    i.total_paise - coalesce(sum(case when p.confirmed then (case when p.direction = 'in' then p.amount_paise else -p.amount_paise end) else 0 end), 0)
  )::bigint as balance_paise
from public.invoices i
left join public.payments p on p.invoice_id = i.id
where i.doc_type = 'tax_invoice' and i.status <> 'cancelled'
group by i.id, i.invoice_no, i.doc_type, i.customer_id, i.total_paise, i.status;

-- Customer total pending dues view
create or replace view public.customer_dues_v
with (security_invoker = true) as
select
  customer_id,
  coalesce(sum(balance_paise), 0)::bigint as total_due_paise,
  count(*) filter (where balance_paise > 0)::integer as open_invoices_count
from public.invoice_balances_v
where customer_id is not null
group by customer_id;

-- -----------------------------------------------------------------------------
-- 2. ATOMIC RPC: CREATE INVOICE / ESTIMATE + STOCK LEDGER + SPLIT PAYMENTS
-- -----------------------------------------------------------------------------
create or replace function public.create_invoice_atomic(
  p_doc_type text,
  p_customer_id uuid,
  p_place_of_supply_code text,
  p_bill_discount_paise bigint,
  p_notes text,
  p_items jsonb,
  p_payments jsonb default '[]'::jsonb,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.invoices;
  v_settings public.shop_settings;
  v_prefix text;
  v_inv_no text;
  v_inv_id uuid;
  v_cust_name text := 'Walk-in Customer';
  v_cust_phone text := '';
  v_cust_gstin text := '';
  v_is_interstate boolean;
  v_item jsonb;
  v_pay jsonb;
  v_subtotal bigint := 0;
  v_line_disc_total bigint := 0;
  v_taxable_total bigint := 0;
  v_cgst_total bigint := 0;
  v_sgst_total bigint := 0;
  v_igst_total bigint := 0;
  v_grand_total bigint := 0;
  v_gross bigint;
  v_disc bigint;
  v_net bigint;
  v_rate_bps integer;
  v_taxable bigint;
  v_tax_total bigint;
  v_cgst bigint;
  v_sgst bigint;
  v_igst bigint;
  v_line_total bigint;
  v_item_id uuid;
  v_variant_id uuid;
  v_job_id uuid;
  v_qty numeric(12, 3);
  v_cost_unit bigint;
  v_ledger_id bigint;
  v_rcp_no text;
  v_pay_amt bigint;
  v_paid_total bigint := 0;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied: only sales, manager, or owner can create bills';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select * into v_existing from public.invoices where client_idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object('invoice_id', v_existing.id, 'invoice_no', v_existing.invoice_no, 'duplicate', true);
    end if;
  end if;

  if p_doc_type not in ('tax_invoice', 'estimate') then
    raise exception 'Invalid document type: %', p_doc_type;
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Bill must contain at least one item';
  end if;

  select * into v_settings from public.shop_settings where id = 1;
  v_is_interstate := coalesce(nullif(p_place_of_supply_code, ''), v_settings.state_code) <> v_settings.state_code;

  if p_customer_id is not null then
    select name, phone, gstin into v_cust_name, v_cust_phone, v_cust_gstin
    from public.customers where id = p_customer_id;
  end if;

  v_prefix := case when p_doc_type = 'estimate' then 'EST' else coalesce(v_settings.invoice_prefix, 'INV') end;
  v_inv_no := public.next_doc_number(v_prefix, 4);

  -- Create shell invoice first, then update totals from server-computed lines
  insert into public.invoices (
    invoice_no, doc_type, customer_id, customer_name_snapshot, customer_phone_snapshot, customer_gstin_snapshot,
    place_of_supply_code, is_interstate, prices_include_gst, subtotal_paise, discount_paise, taxable_paise,
    total_paise, status, client_idempotency_key, notes, created_by
  )
  values (
    v_inv_no, p_doc_type, p_customer_id, v_cust_name, v_cust_phone, v_cust_gstin,
    coalesce(nullif(p_place_of_supply_code, ''), v_settings.state_code), v_is_interstate, v_settings.prices_include_gst,
    0, greatest(0, coalesce(p_bill_discount_paise, 0)), 0, 0,
    case when p_doc_type = 'estimate' then 'draft' else 'final' end,
    nullif(p_idempotency_key, ''), coalesce(trim(p_notes), ''), auth.uid()
  )
  returning id into v_inv_id;

  -- Process each line (server recomputes GST strictly in integer paise!)
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'qty')::numeric;
    if v_qty <= 0 then
      raise exception 'Line quantity must be positive';
    end if;

    v_gross := round(v_qty * (v_item ->> 'unit_price_paise')::bigint)::bigint;
    v_disc := least(v_gross, greatest(0, coalesce((v_item ->> 'discount_paise')::bigint, 0)));
    v_net := v_gross - v_disc;
    v_rate_bps := greatest(0, coalesce((v_item ->> 'tax_rate_bps')::integer, 0));

    if v_rate_bps = 0 then
      v_taxable := v_net;
      v_tax_total := 0;
      v_line_total := v_net;
    elsif v_settings.prices_include_gst then
      v_taxable := round((v_net * 10000.0) / (10000 + v_rate_bps))::bigint;
      v_tax_total := v_net - v_taxable;
      v_line_total := v_net;
    else
      v_taxable := v_net;
      v_tax_total := round((v_net * v_rate_bps) / 10000.0)::bigint;
      v_line_total := v_taxable + v_tax_total;
    end if;

    if v_is_interstate then
      v_cgst := 0; v_sgst := 0; v_igst := v_tax_total;
    else
      v_cgst := floor(v_tax_total / 2.0)::bigint;
      v_sgst := v_tax_total - v_cgst;
      v_igst := 0;
    end if;

    v_variant_id := nullif(v_item ->> 'variant_id', '')::uuid;
    v_job_id := nullif(v_item ->> 'job_id', '')::uuid;

    insert into public.invoice_items (
      invoice_id, line_type, variant_id, job_id, description, hsn_sac, qty, unit,
      unit_price_paise, discount_paise, taxable_paise, tax_rate_bps,
      cgst_paise, sgst_paise, igst_paise, line_total_paise
    )
    values (
      v_inv_id, v_item ->> 'line_type', v_variant_id, v_job_id,
      coalesce(trim(v_item ->> 'description'), 'Item'),
      coalesce(trim(v_item ->> 'hsn_sac'), ''),
      v_qty, coalesce(nullif(v_item ->> 'unit', ''), 'piece'),
      (v_item ->> 'unit_price_paise')::bigint, v_disc, v_taxable, v_rate_bps,
      v_cgst, v_sgst, v_igst, v_line_total
    )
    returning id into v_item_id;

    -- Cost snapshot (protected table) + Stock deduction for finalized tax invoices
    if p_doc_type = 'tax_invoice' then
      if (v_item ->> 'line_type') = 'retail' and v_variant_id is not null then
        select coalesce(cost_paise, 0) into v_cost_unit from public.variant_costs where variant_id = v_variant_id;
        v_cost_unit := coalesce(v_cost_unit, 0);

        insert into public.invoice_item_costs (invoice_item_id, unit_cost_paise, total_cost_paise)
        values (v_item_id, v_cost_unit, round(v_qty * v_cost_unit)::bigint);

        -- Append sale movement to immutable stock_ledger
        insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reference_id, reference_no, reason, created_by)
        values (v_variant_id, 'sale', -v_qty, 'invoice', v_inv_id, v_inv_no, 'POS Sale', auth.uid())
        returning id into v_ledger_id;

        insert into public.stock_ledger_costs (ledger_id, unit_cost_paise)
        values (v_ledger_id, v_cost_unit);
      elsif (v_item ->> 'line_type') = 'service_job' and v_job_id is not null then
        insert into public.invoice_item_costs (invoice_item_id, unit_cost_paise, total_cost_paise)
        values (v_item_id, 0, 0);

        -- Link service_order to this invoice
        update public.service_orders
        set invoice_id = v_inv_id
        where id = (select order_id from public.service_jobs where id = v_job_id);
      end if;
    end if;

    v_subtotal := v_subtotal + v_gross;
    v_line_disc_total := v_line_disc_total + v_disc;
    v_taxable_total := v_taxable_total + v_taxable;
    v_cgst_total := v_cgst_total + v_cgst;
    v_sgst_total := v_sgst_total + v_sgst;
    v_igst_total := v_igst_total + v_igst;
    v_grand_total := v_grand_total + v_line_total;
  end loop;

  update public.invoices
  set
    subtotal_paise = v_subtotal,
    discount_paise = v_line_disc_total + greatest(0, coalesce(p_bill_discount_paise, 0)),
    taxable_paise = v_taxable_total,
    cgst_paise = v_cgst_total,
    sgst_paise = v_sgst_total,
    igst_paise = v_igst_total,
    total_paise = greatest(0, v_grand_total - greatest(0, coalesce(p_bill_discount_paise, 0)))
  where id = v_inv_id;

  -- Record split payments for tax_invoice
  if p_doc_type = 'tax_invoice' then
    for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb))
    loop
      v_pay_amt := coalesce((v_pay ->> 'amount_paise')::bigint, 0);
      if v_pay_amt > 0 then
        v_rcp_no := public.next_doc_number(coalesce(v_settings.receipt_prefix, 'RCP'), 4);
        insert into public.payments (receipt_no, invoice_id, customer_id, direction, method, amount_paise, reference_no, notes, recorded_by)
        values (
          v_rcp_no, v_inv_id, p_customer_id, 'in', v_pay ->> 'method', v_pay_amt,
          coalesce(v_pay ->> 'reference_no', ''), coalesce(v_pay ->> 'notes', ''), auth.uid()
        );
        v_paid_total := v_paid_total + v_pay_amt;
      end if;
    end loop;
  end if;

  perform public.log_audit(
    case when p_doc_type = 'estimate' then 'estimate.created' else 'invoice.created' end,
    'invoices', v_inv_id::text,
    jsonb_build_object('invoice_no', v_inv_no, 'total_paise', greatest(0, v_grand_total - greatest(0, coalesce(p_bill_discount_paise, 0))), 'paid_paise', v_paid_total)
  );

  return jsonb_build_object('invoice_id', v_inv_id, 'invoice_no', v_inv_no, 'duplicate', false);
end;
$$;

-- Record follow-up payment / advance settlement
create or replace function public.record_invoice_payment(
  p_invoice_id uuid,
  p_method text,
  p_amount_paise bigint,
  p_reference_no text default '',
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invoices;
  v_rcp_prefix text;
  v_rcp_no text;
  v_pay_id uuid;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied';
  end if;
  if p_amount_paise <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  select * into v_inv from public.invoices where id = p_invoice_id;
  if not found or v_inv.doc_type <> 'tax_invoice' then
    raise exception 'Invoice not found';
  end if;

  select receipt_prefix into v_rcp_prefix from public.shop_settings where id = 1;
  v_rcp_no := public.next_doc_number(coalesce(v_rcp_prefix, 'RCP'), 4);

  insert into public.payments (receipt_no, invoice_id, customer_id, direction, method, amount_paise, reference_no, notes, recorded_by)
  values (v_rcp_no, p_invoice_id, v_inv.customer_id, 'in', p_method, p_amount_paise, coalesce(trim(p_reference_no), ''), coalesce(trim(p_notes), ''), auth.uid())
  returning id into v_pay_id;

  perform public.log_audit('payment.recorded', 'payments', v_pay_id::text, jsonb_build_object('receipt_no', v_rcp_no, 'invoice_no', v_inv.invoice_no, 'amount_paise', p_amount_paise, 'method', p_method));
  return jsonb_build_object('payment_id', v_pay_id, 'receipt_no', v_rcp_no);
end;
$$;

-- Issue Refund / Credit Note (respects allow_sales_refund setting!)
create or replace function public.create_refund_credit_note(
  p_invoice_id uuid,
  p_amount_paise bigint,
  p_method text,
  p_reason text,
  p_return_variant_id uuid default null,
  p_return_qty numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_user_role();
  v_allow_sales boolean;
  v_inv public.invoices;
  v_cn_no text;
  v_cn_id uuid;
  v_rcp_no text;
  v_bal bigint;
begin
  select allow_sales_refund into v_allow_sales from public.shop_settings where id = 1;
  if v_role = 'staff' or (v_role = 'sales' and not coalesce(v_allow_sales, false)) then
    raise exception 'Permission denied: only owner or manager can issue refunds';
  end if;

  if p_amount_paise <= 0 then
    raise exception 'Refund amount must be greater than zero';
  end if;

  select * into v_inv from public.invoices where id = p_invoice_id;
  if not found then
    raise exception 'Invoice not found';
  end if;

  v_cn_no := public.next_doc_number('CN', 4);
  insert into public.invoices (
    invoice_no, doc_type, customer_id, customer_name_snapshot, customer_phone_snapshot,
    parent_invoice_id, place_of_supply_code, is_interstate, prices_include_gst,
    subtotal_paise, taxable_paise, total_paise, status, notes, created_by
  )
  values (
    v_cn_no, 'credit_note', v_inv.customer_id, v_inv.customer_name_snapshot, v_inv.customer_phone_snapshot,
    p_invoice_id, v_inv.place_of_supply_code, v_inv.is_interstate, v_inv.prices_include_gst,
    p_amount_paise, p_amount_paise, p_amount_paise, 'final', coalesce(trim(p_reason), 'Refund'), auth.uid()
  )
  returning id into v_cn_id;

  v_rcp_no := public.next_doc_number('RCP', 4);
  insert into public.payments (receipt_no, invoice_id, customer_id, direction, method, amount_paise, notes, recorded_by)
  values (v_rcp_no, p_invoice_id, v_inv.customer_id, 'out', p_method, p_amount_paise, 'Refund ' || v_cn_no || ': ' || coalesce(trim(p_reason), ''), auth.uid());

  -- Optional stock return into immutable ledger
  if p_return_variant_id is not null and p_return_qty > 0 then
    insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reference_id, reference_no, reason, created_by)
    values (p_return_variant_id, 'sale_return', p_return_qty, 'credit_note', v_cn_id, v_cn_no, 'Customer return: ' || coalesce(trim(p_reason), ''), auth.uid());
  end if;

  select net_paid_paise into v_bal from public.invoice_balances_v where invoice_id = p_invoice_id;
  update public.invoices
  set status = case when coalesce(v_bal, 0) <= 0 then 'refunded' else 'partial_refund' end
  where id = p_invoice_id;

  perform public.log_audit('refund.issued', 'invoices', v_cn_id::text, jsonb_build_object('credit_note_no', v_cn_no, 'parent_invoice', v_inv.invoice_no, 'amount_paise', p_amount_paise));
  return jsonb_build_object('credit_note_id', v_cn_id, 'credit_note_no', v_cn_no, 'receipt_no', v_rcp_no);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. UPGRADE transition_job_stage() WITH DELIVERY UNPAID-BALANCE BLOCK!
-- -----------------------------------------------------------------------------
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
  v_invoice_id uuid;
  v_balance bigint := 0;
  v_block_dues boolean := true;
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
    if char_length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Note cannot be empty'; end if;
    insert into public.job_events (job_id, event_type, from_stage_id, note, actor_id, actor_name)
    values (p_job_id, 'note', v_job.current_stage_id, trim(p_note), auth.uid(), coalesce(v_actor_name, ''));
    return;
  end if;

  if p_to_stage_id is null then raise exception 'Target stage is required'; end if;

  select sort_order into v_from_order from public.workflow_stages where id = v_job.current_stage_id;
  select sort_order, is_terminal into v_to_order, v_to_terminal
  from public.workflow_stages where id = p_to_stage_id and order_type = v_job.order_type;
  if not found then raise exception 'Target stage does not belong to this job type'; end if;

  -- Block delivery while balance is unpaid (if configured in shop_settings)
  if v_to_terminal then
    select block_delivery_on_dues into v_block_dues from public.shop_settings where id = 1;
    select invoice_id into v_invoice_id from public.service_orders where id = v_job.order_id;
    if v_invoice_id is not null and coalesce(v_block_dues, true) then
      select balance_paise into v_balance from public.invoice_balances_v where invoice_id = v_invoice_id;
      if coalesce(v_balance, 0) > 0 then
        raise exception 'Delivery blocked: unpaid balance of ₹% remains on this invoice. Collect payment first.', to_char(v_balance / 100.0, 'FM999999990.00');
      end if;
    end if;
  end if;

  if p_action = 'rework' or v_to_order < v_from_order then
    if char_length(trim(coalesce(p_reason, ''))) < 3 then
      raise exception 'A rework reason (at least 3 characters) is required when moving a job back to an earlier stage';
    end if;
    v_event_type := 'rework';
    update public.service_jobs set current_stage_id = p_to_stage_id, special_state = 'rework', rework_reason = trim(p_reason) where id = p_job_id;
  else
    v_event_type := case when v_to_terminal then 'delivered' else 'stage_change' end;
    select staff_id into v_assigned_for_stage from public.job_stage_assignments where job_id = p_job_id and stage_id = p_to_stage_id;
    update public.service_jobs
    set current_stage_id = p_to_stage_id, special_state = 'none', rework_reason = '',
        delivered_at = case when v_to_terminal then now() else delivered_at end,
        assigned_staff_id = coalesce(v_assigned_for_stage, assigned_staff_id)
    where id = p_job_id;
  end if;

  insert into public.job_events (job_id, event_type, from_stage_id, to_stage_id, reason, note, actor_id, actor_name)
  values (p_job_id, v_event_type, v_job.current_stage_id, p_to_stage_id, coalesce(trim(p_reason), ''), coalesce(trim(p_note), ''), auth.uid(), coalesce(v_actor_name, ''));
end;
$$;

-- Extend clear_demo_data()
create or replace function public.clear_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv_del integer := 0;
  v_orders_del integer := 0;
  v_cust_del integer := 0;
  v_products_del integer := 0;
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can clear demo data';
  end if;

  perform set_config('darzidesk.allow_demo_cleanup', 'on', true);

  delete from public.payments where is_demo = true;
  delete from public.invoices where is_demo = true;
  get diagnostics v_inv_del = row_count;
  delete from public.service_orders where is_demo = true;
  get diagnostics v_orders_del = row_count;
  delete from public.vendors where is_demo = true;
  delete from public.measurement_sets where is_demo = true;
  delete from public.customers where is_demo = true;
  get diagnostics v_cust_del = row_count;
  delete from public.stock_counts where is_demo = true;
  delete from public.goods_receipts where is_demo = true;
  delete from public.purchase_orders where is_demo = true;
  delete from public.stock_ledger where is_demo = true;
  delete from public.product_variants where is_demo = true;
  delete from public.products where is_demo = true;
  get diagnostics v_products_del = row_count;
  delete from public.brands where is_demo = true;
  delete from public.categories where is_demo = true;
  delete from public.suppliers where is_demo = true;
  delete from public.tax_rates where is_demo = true;

  perform set_config('darzidesk.allow_demo_cleanup', 'off', true);

  perform public.log_audit('demo_data.cleared', 'system', 'all', jsonb_build_object(
    'invoices_deleted', v_inv_del, 'orders_deleted', v_orders_del, 'customers_deleted', v_cust_del, 'products_deleted', v_products_del
  ));

  return jsonb_build_object('invoices_deleted', v_inv_del, 'orders_deleted', v_orders_del, 'customers_deleted', v_cust_del, 'products_deleted', v_products_del);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_item_costs enable row level security;
alter table public.payments enable row level security;

create policy invoices_sales_read on public.invoices for select to authenticated using (public.is_sales_or_above());
create policy invoice_items_sales_read on public.invoice_items for select to authenticated using (public.is_sales_or_above());
create policy payments_sales_read on public.payments for select to authenticated using (public.is_sales_or_above());

-- Cost snapshots strictly Owner & Manager ONLY!
create policy invoice_item_costs_om on public.invoice_item_costs for all to authenticated
  using (public.is_owner_or_manager()) with check (public.is_owner_or_manager());
