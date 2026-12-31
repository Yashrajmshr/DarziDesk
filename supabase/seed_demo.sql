-- =============================================================================
-- DarziDesk — Comprehensive Demo Seed Data (All Modules & Tabs)
-- Every top-level row carries is_demo = true so Owner can wipe it cleanly
-- from Settings -> Backups & Data -> Clear Demo Data.
-- Safe to run multiple times (idempotent guards per section).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. DEMO TAX RATES (Settings -> Tax Rates)
-- -----------------------------------------------------------------------------
insert into public.tax_rates (name, rate_bps, hsn_default, description, is_active, is_demo)
values
  ('Demo Silk GST 5%', 500, '5007', 'Sample demo GST rate for silk fabric', true, true),
  ('Demo Embroidery 12%', 1200, '5810', 'Sample demo GST rate for zari/embroidery work', true, true)
on conflict (name) do nothing;

-- -----------------------------------------------------------------------------
-- 2. DEMO INVENTORY, VARIANTS, LEDGER, SUPPLIERS, POs, GRN & STOCK COUNT
-- -----------------------------------------------------------------------------
do $$
declare
  v_owner uuid := (select id from public.profiles where is_active = true order by created_at asc limit 1);
  v_cat_shirt uuid := (select id from public.categories where name = 'Ready-made Shirts' limit 1);
  v_cat_trouser uuid := (select id from public.categories where name = 'Ready-made Trousers' limit 1);
  v_cat_ethnic uuid := (select id from public.categories where name = 'Ethnic & Kurta' limit 1);
  v_cat_silk uuid := (select id from public.categories where name = 'Silk & Bridal Fabric' limit 1);
  v_cat_fabric uuid := (select id from public.categories where name = 'Suiting & Shirting Fabric' limit 1);
  v_cat_acc uuid := (select id from public.categories where name = 'Tailoring Accessories' limit 1);

  v_brand_ray uuid;
  v_brand_lin uuid;
  v_brand_fab uuid;

  v_sup_mills uuid;
  v_sup_hab uuid;

  v_prod_shirt uuid;
  v_prod_trsr uuid;
  v_prod_kurta uuid;
  v_prod_fab uuid;
  v_prod_silk uuid;
  v_prod_btn uuid;
  v_prod_zip uuid;

  v_var_sh_m uuid;
  v_var_sh_l uuid;
  v_var_tr_32 uuid;
  v_var_tr_34 uuid;
  v_var_ku_m uuid;
  v_var_ku_l uuid;
  v_var_fab uuid;
  v_var_silk uuid;
  v_var_btn uuid;
  v_var_zip uuid;

  v_ledger_id bigint;
  v_po1 uuid;
  v_po2 uuid;
  v_poi1 uuid;
  v_poi2 uuid;
  v_grn1 uuid;
  v_grni1 uuid;
  v_cnt1 uuid;
begin
  if exists (select 1 from public.products where name = 'Classic White Cotton Shirt' and is_demo = true) then
    return;
  end if;

  -- Brands
  insert into public.brands (name, is_demo) values ('Raymond', true) on conflict (name) do nothing;
  insert into public.brands (name, is_demo) values ('Linen Club', true) on conflict (name) do nothing;
  insert into public.brands (name, is_demo) values ('Fabindia Heritage', true) on conflict (name) do nothing;
  select id into v_brand_ray from public.brands where name = 'Raymond';
  select id into v_brand_lin from public.brands where name = 'Linen Club';
  select id into v_brand_fab from public.brands where name = 'Fabindia Heritage';

  -- Suppliers
  insert into public.suppliers (name, contact_person, phone, gstin, address, is_demo)
  values ('Shree Textile Mills', 'Amit Shah', '9820011223', '27AABCS1234F1Z5', 'Kalba Devi, Mumbai', true)
  returning id into v_sup_mills;

  insert into public.suppliers (name, contact_person, phone, gstin, address, is_demo)
  values ('Metro Haberdashery', 'Suresh Jain', '9820044556', '', 'Dadar West, Mumbai', true)
  returning id into v_sup_hab;

  -- Ready-made Shirt (2 variants; L is low-stock)
  insert into public.products (name, category_id, brand_id, product_type, unit, hsn_code, description, is_demo)
  values ('Classic White Cotton Shirt', v_cat_shirt, v_brand_ray, 'ready_made', 'piece', '6205', '100% Giza cotton slim fit shirt', true)
  returning id into v_prod_shirt;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_shirt, 'SHRT-WHT-M', '8901001000011', 'M', 'White', 'M / White', 149900, 169900, 5, true)
  returning id into v_var_sh_m;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_shirt, 'SHRT-WHT-L', '8901001000028', 'L', 'White', 'L / White', 149900, 169900, 5, true)
  returning id into v_var_sh_l;

  insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
  values (v_var_sh_m, 82000, 82000), (v_var_sh_l, 82000, 82000);

  -- Ready-made Chino Trouser
  insert into public.products (name, category_id, brand_id, product_type, unit, hsn_code, description, is_demo)
  values ('Slim Fit Chino Trouser', v_cat_trouser, v_brand_ray, 'ready_made', 'piece', '6203', 'Stretch cotton twill chino trouser', true)
  returning id into v_prod_trsr;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_trsr, 'TRSR-KHK-32', '8901001100018', '32', 'Khaki', '32 / Khaki', 189900, 219900, 4, true)
  returning id into v_var_tr_32;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_trsr, 'TRSR-NVY-34', '8901001100025', '34', 'Navy', '34 / Navy', 189900, 219900, 4, true)
  returning id into v_var_tr_34;

  insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
  values (v_var_tr_32, 98000, 98000), (v_var_tr_34, 98000, 98000);

  -- Ethnic Ready-made Kurta (L is low-stock)
  insert into public.products (name, category_id, brand_id, product_type, unit, hsn_code, description, is_demo)
  values ('Festive Cotton Silk Kurta', v_cat_ethnic, v_brand_fab, 'ready_made', 'piece', '6205', 'Mandarin collar straight kurta', true)
  returning id into v_prod_kurta;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_kurta, 'KUR-IVR-M', '8901001200015', 'M', 'Ivory', 'M / Ivory', 249900, 279900, 4, true)
  returning id into v_var_ku_m;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_kurta, 'KUR-IVR-L', '8901001200022', 'L', 'Ivory', 'L / Ivory', 249900, 279900, 5, true)
  returning id into v_var_ku_l;

  insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
  values (v_var_ku_m, 135000, 135000), (v_var_ku_l, 135000, 135000);

  -- Gents Fabric (decimal metres)
  insert into public.products (name, category_id, brand_id, product_type, unit, hsn_code, description, is_demo)
  values ('Pure Linen Suiting Navy', v_cat_fabric, v_brand_lin, 'fabric', 'metre', '5208', 'Breathable 60 lea navy linen fabric', true)
  returning id into v_prod_fab;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_fab, 'FAB-LIN-NVY', '8901002000018', '58 in width', 'Navy', '58 in width / Navy', 125000, 135000, 10, true)
  returning id into v_var_fab;

  insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
  values (v_var_fab, 78000, 78000);

  -- Ladies Bridal Silk Fabric (decimal metres)
  insert into public.products (name, category_id, brand_id, product_type, unit, hsn_code, description, is_demo)
  values ('Banarasi Silk Bridal Fabric', v_cat_silk, v_brand_fab, 'fabric', 'metre', '5007', 'Rich zari brocade silk for blouse & lehenga', true)
  returning id into v_prod_silk;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_silk, 'FAB-SLK-MRN', '8901002100015', '44 in width', 'Maroon', '44 in width / Maroon', 215000, 240000, 6, true)
  returning id into v_var_silk;

  insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
  values (v_var_silk, 130000, 130000);

  -- Accessories (Buttons low-stock, Zippers healthy)
  insert into public.products (name, category_id, product_type, unit, hsn_code, description, is_demo)
  values ('Mother of Pearl Shirt Buttons', v_cat_acc, 'accessory', 'set', '9606', 'Pack of 12 pearl buttons', true)
  returning id into v_prod_btn;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_btn, 'ACC-BTN-PRL', '8901003000015', '18L', 'Pearl White', '18L / Pearl White', 12000, 15000, 20, true)
  returning id into v_var_btn;

  insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
  values (v_var_btn, 5500, 5500);

  insert into public.products (name, category_id, product_type, unit, hsn_code, description, is_demo)
  values ('Invisible Concealed Zippers', v_cat_acc, 'accessory', 'piece', '9607', '18-inch concealed zips for blouses & kurtis', true)
  returning id into v_prod_zip;

  insert into public.product_variants (product_id, sku, barcode, size, colour, variant_label, sell_price_paise, mrp_paise, reorder_level, is_demo)
  values (v_prod_zip, 'ACC-ZIP-18', '8901003100012', '18 in', 'Assorted', '18 in / Assorted', 4500, 6000, 15, true)
  returning id into v_var_zip;

  insert into public.variant_costs (variant_id, cost_paise, last_purchase_paise)
  values (v_var_zip, 2000, 2000);

  -- Stock Ledger Movements (immutable, stock always derived from sum)
  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo, created_at)
  values (v_var_sh_m, 'opening', 12, 'demo_seed', 'Demo opening stock', v_owner, true, now() - interval '20 days') returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 82000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo, created_at)
  values (v_var_sh_m, 'purchase', 5, 'grn', 'Received against GRN-DEMO-1', v_owner, true, now() - interval '10 days') returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 82000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo, created_at)
  values (v_var_sh_m, 'sale', -2, 'invoice', 'Sold on INV-DEMO-1', v_owner, true, now() - interval '3 days') returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 82000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo, created_at)
  values (v_var_sh_m, 'adjustment', -1, 'stock_count', 'Variance posted via CNT-DEMO-1', v_owner, true, now() - interval '2 days') returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 82000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_sh_l, 'opening', 3, 'demo_seed', 'Demo opening stock (low stock)', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 82000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_tr_32, 'opening', 9, 'demo_seed', 'Demo opening stock', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 98000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_tr_34, 'opening', 6, 'demo_seed', 'Demo opening stock', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 98000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_ku_m, 'opening', 8, 'demo_seed', 'Demo opening stock', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 135000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_ku_m, 'sale', -1, 'invoice', 'Sold on INV-DEMO-3', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 135000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_ku_l, 'opening', 2, 'demo_seed', 'Demo opening stock (low stock)', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 135000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo, created_at)
  values (v_var_fab, 'opening', 27.500, 'demo_seed', 'Demo opening fabric roll', v_owner, true, now() - interval '15 days') returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 78000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo, created_at)
  values (v_var_fab, 'used_in_stitching', -2.750, 'service_job', 'Cut for TAG-DEMO-1 custom shirt', v_owner, true, now() - interval '2 days') returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 78000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_silk, 'opening', 18.500, 'demo_seed', 'Demo bridal silk roll', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 130000);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_btn, 'opening', 10, 'demo_seed', 'Demo opening buttons', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 5500);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_btn, 'damage', -2, 'manual', 'Cracked in transit box', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 5500);

  insert into public.stock_ledger (variant_id, movement_type, qty_delta, reference_type, reason, created_by, is_demo)
  values (v_var_zip, 'opening', 45, 'demo_seed', 'Demo opening zippers', v_owner, true) returning id into v_ledger_id;
  insert into public.stock_ledger_costs (ledger_id, unit_cost_paise) values (v_ledger_id, 2000);

  -- Purchase Order 1 (Received) + GRN 1
  insert into public.purchase_orders (po_no, supplier_id, order_date, expected_date, status, notes, created_by, is_demo)
  values ('PO-DEMO-1', v_sup_mills, current_date - 14, current_date - 10, 'received', 'Seasonal shirt & linen restock', v_owner, true)
  returning id into v_po1;

  insert into public.purchase_order_items (po_id, variant_id, ordered_qty, received_qty, is_demo)
  values (v_po1, v_var_sh_m, 5, 5, true)
  returning id into v_poi1;
  insert into public.po_item_costs (po_item_id, unit_cost_paise, tax_rate_bps) values (v_poi1, 82000, 1200);

  insert into public.goods_receipts (grn_no, po_id, supplier_id, supplier_invoice_no, received_date, notes, created_by, is_demo)
  values ('GRN-DEMO-1', v_po1, v_sup_mills, 'STM-2026-881', current_date - 10, 'Checked quality & packed', v_owner, true)
  returning id into v_grn1;

  insert into public.goods_receipt_items (grn_id, po_item_id, variant_id, qty_received, is_demo)
  values (v_grn1, v_poi1, v_var_sh_m, 5, true)
  returning id into v_grni1;
  insert into public.grn_item_costs (grn_item_id, unit_cost_paise, tax_rate_bps) values (v_grni1, 82000, 1200);

  -- Purchase Order 2 (Open / Ordered — low-stock buttons)
  insert into public.purchase_orders (po_no, supplier_id, order_date, expected_date, status, notes, created_by, is_demo)
  values ('PO-DEMO-2', v_sup_hab, current_date - 2, current_date + 4, 'sent', 'Urgent pearl buttons reorder', v_owner, true)
  returning id into v_po2;

  insert into public.purchase_order_items (po_id, variant_id, ordered_qty, received_qty, is_demo)
  values (v_po2, v_var_btn, 30, 0, true)
  returning id into v_poi2;
  insert into public.po_item_costs (po_item_id, unit_cost_paise, tax_rate_bps) values (v_poi2, 5500, 1200);

  -- Posted Stock Count with variance
  insert into public.stock_counts (count_no, count_date, status, notes, created_by, posted_by, posted_at, is_demo)
  values ('CNT-DEMO-1', current_date - 2, 'posted', 'Monthly shelf audit — 1 display shirt missing', v_owner, v_owner, now() - interval '2 days', true)
  returning id into v_cnt1;

  insert into public.stock_count_items (stock_count_id, variant_id, system_qty, counted_qty)
  values
    (v_cnt1, v_var_sh_m, 15, 14),
    (v_cnt1, v_var_sh_l, 3, 3),
    (v_cnt1, v_var_fab, 24.750, 24.750);
end $$;

-- -----------------------------------------------------------------------------
-- 3. DEMO CUSTOMERS, FAMILY MEMBERS & VERSIONED MEASUREMENTS (Gents & Ladies)
-- -----------------------------------------------------------------------------
do $$
declare
  v_owner uuid := (select id from public.profiles where is_active = true order by created_at asc limit 1);
  v_c_arjun uuid;
  v_c_priya uuid;
  v_c_vikram uuid;
  v_c_sneha uuid;
  v_tpl_shirt uuid := (select id from public.measurement_templates where slug = 'shirt' limit 1);
  v_tpl_trouser uuid := (select id from public.measurement_templates where slug = 'trouser' limit 1);
  v_tpl_blouse uuid := (select id from public.measurement_templates where slug = 'blouse' limit 1);
  v_tpl_lehenga uuid := (select id from public.measurement_templates where slug = 'lehenga' limit 1);
  v_s1 uuid;
  v_s2 uuid;
  v_st uuid;
  v_sb uuid;
  v_sl uuid;
begin
  if exists (select 1 from public.customers where phone = '9820112233') then
    return;
  end if;

  insert into public.customers (name, phone, address, notes, whatsapp_opt_in, is_demo, created_by)
  values ('Arjun Kulkarni', '9820112233', '14 Linking Road, Bandra West, Mumbai', 'Prefers breathable linen & crisp collars', true, true, v_owner)
  returning id into v_c_arjun;

  insert into public.customers (name, phone, address, notes, whatsapp_opt_in, is_demo, created_by)
  values ('Priya Deshmukh', '9820445566', 'FC Road, Shivajinagar, Pune', 'Bridal blouse & lehenga orders', true, true, v_owner)
  returning id into v_c_priya;

  insert into public.customers (name, phone, address, notes, whatsapp_opt_in, is_demo, created_by)
  values ('Vikram Mehta', '9820778899', 'Juhu Tara Road, Mumbai', 'Regular customer — 3+ orders (suits & kurtas)', true, true, v_owner)
  returning id into v_c_vikram;

  insert into public.customers (name, phone, address, notes, is_demo, created_by)
  values ('Sneha Patel', '9820334455', 'Vile Parle East, Mumbai', 'New inquiry for wedding lehenga', true, v_owner)
  returning id into v_c_sneha;

  -- Family members
  insert into public.customer_members (customer_id, name, relation, gender, is_demo)
  values
    (v_c_arjun, 'Rohan Kulkarni', 'Son', 'Male', true),
    (v_c_priya, 'Ananya Deshmukh', 'Daughter', 'Female', true);

  -- Gents: Arjun Shirt v1 & v2 (for Compare Versions!)
  if v_tpl_shirt is not null then
    insert into public.measurement_sets (customer_id, template_id, version_no, fit_preference, style_options, notes, taken_by, is_demo, created_at)
    values (v_c_arjun, v_tpl_shirt, 1, 'regular', '{"collar":"Spread","cuff":"Single Round","pocket":"Single Left","back":"Plain"}'::jsonb, 'Initial fitting', v_owner, true, now() - interval '60 days')
    returning id into v_s1;

    insert into public.measurement_values (measurement_set_id, field_id, value_in, entered_unit)
    select v_s1, id, case field_key
      when 'length' then 29.5 when 'chest' then 40 when 'waist' then 35 when 'seat' then 40
      when 'shoulder' then 18 when 'sleeve' then 24.5 when 'bicep' then 14 when 'cuff' then 8.75 when 'neck' then 15.5
    end, 'in'
    from public.measurement_fields where template_id = v_tpl_shirt;

    insert into public.measurement_sets (customer_id, template_id, version_no, fit_preference, style_options, notes, taken_by, is_demo)
    values (v_c_arjun, v_tpl_shirt, 2, 'slim', '{"collar":"Mandarin","cuff":"Single Angle","pocket":"No Pocket","back":"Darted"}'::jsonb, 'Prefers snugger chest & waist', v_owner, true)
    returning id into v_s2;

    insert into public.measurement_values (measurement_set_id, field_id, value_in, entered_unit)
    select v_s2, id, case field_key
      when 'length' then 29 when 'chest' then 39.5 when 'waist' then 34 when 'seat' then 39.5
      when 'shoulder' then 18 when 'sleeve' then 24.5 when 'bicep' then 14 when 'cuff' then 8.5 when 'neck' then 15.5
    end, 'in'
    from public.measurement_fields where template_id = v_tpl_shirt;
  end if;

  -- Gents: Vikram Trouser v1
  if v_tpl_trouser is not null then
    insert into public.measurement_sets (customer_id, template_id, version_no, fit_preference, style_options, notes, taken_by, is_demo)
    values (v_c_vikram, v_tpl_trouser, 1, 'slim', '{"pleats":"Flat Front","pocket":"Cross","bottom":"Plain","waistband":"Standard Belt"}'::jsonb, 'Ankle length preferred', v_owner, true)
    returning id into v_st;

    insert into public.measurement_values (measurement_set_id, field_id, value_in, entered_unit)
    select v_st, id, case field_key
      when 'length' then 40.5 when 'waist' then 34 when 'hip' then 40 when 'thigh' then 24
      when 'knee' then 16.5 when 'bottom' then 14 when 'rise' then 24 when 'inseam' then 30
    end, 'in'
    from public.measurement_fields where template_id = v_tpl_trouser;
  end if;

  -- Ladies: Priya Blouse v1 & Lehenga v1
  if v_tpl_blouse is not null then
    insert into public.measurement_sets (customer_id, template_id, version_no, fit_preference, style_options, notes, taken_by, is_demo)
    values (v_c_priya, v_tpl_blouse, 1, 'regular', '{"front_neck":"Sweetheart","back_neck":"Deep Round","opening":"Back Hook","lining":"Padded Princess"}'::jsonb, 'Bridal maroon silk blouse', v_owner, true)
    returning id into v_sb;

    insert into public.measurement_values (measurement_set_id, field_id, value_in, entered_unit)
    select v_sb, id, case field_key
      when 'length' then 14.5 when 'bust' then 36 when 'upper_chest' then 34.5 when 'waist' then 30
      when 'shoulder' then 14.5 when 'sleeve' then 10.5 when 'armhole' then 16 when 'sleeve_round' then 11.5
      when 'front_neck_depth' then 6.5 when 'back_neck_depth' then 9.5 when 'apex' then 9.5
    end, 'in'
    from public.measurement_fields where template_id = v_tpl_blouse;
  end if;

  if v_tpl_lehenga is not null then
    insert into public.measurement_sets (customer_id, template_id, version_no, fit_preference, style_options, notes, taken_by, is_demo)
    values (v_c_priya, v_tpl_lehenga, 1, 'regular', '{"flare":"Heavy Kali Flare","cancan":"Single Can-Can","closure":"Side Zip + Dori"}'::jsonb, 'With 2-inch heel allowance', v_owner, true)
    returning id into v_sl;

    insert into public.measurement_values (measurement_set_id, field_id, value_in, entered_unit)
    select v_sl, id, case field_key
      when 'skirt_length' then 42 when 'waist' then 30 when 'hip' then 38 when 'choli_length' then 14.5
      when 'bust' then 36 when 'shoulder' then 14.5 when 'sleeve' then 10.5
    end, 'in'
    from public.measurement_fields where template_id = v_tpl_lehenga;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. DEMO VENDORS, SERVICE ORDERS, JOBS (Gents & Ladies), STAGES & DISPATCHES
-- -----------------------------------------------------------------------------
do $$
declare
  v_owner uuid := (select id from public.profiles where is_active = true order by created_at asc limit 1);
  v_c_arjun uuid := (select id from public.customers where phone = '9820112233' limit 1);
  v_c_priya uuid := (select id from public.customers where phone = '9820445566' limit 1);
  v_c_vikram uuid := (select id from public.customers where phone = '9820778899' limit 1);

  v_tpl_shirt uuid := (select id from public.measurement_templates where slug = 'shirt' limit 1);
  v_tpl_blouse uuid := (select id from public.measurement_templates where slug = 'blouse' limit 1);
  v_tpl_lehenga uuid := (select id from public.measurement_templates where slug = 'lehenga' limit 1);
  v_m_shirt uuid;
  v_m_blouse uuid;
  v_m_lehenga uuid;

  v_ven_zari uuid;
  v_ven_sparkle uuid;

  v_ord1 uuid;
  v_ord2 uuid;
  v_ord_v1 uuid;
  v_ord_v2 uuid;
  v_ord_v3 uuid;

  v_j1 uuid;
  v_j2 uuid;
  v_j3 uuid;
  v_j4 uuid;
  v_j5 uuid;
  v_j6 uuid;
  v_j7 uuid;
  v_j8 uuid;

  v_d1 uuid;
  v_d2 uuid;

  v_s_cut uuid := (select id from public.workflow_stages where order_type = 'stitching' and code = 'cutting');
  v_s_stitch uuid := (select id from public.workflow_stages where order_type = 'stitching' and code = 'stitching');
  v_s_fin uuid := (select id from public.workflow_stages where order_type = 'stitching' and code = 'finishing');
  v_s_qc uuid := (select id from public.workflow_stages where order_type = 'stitching' and code = 'quality_check');
  v_s_deliv uuid := (select id from public.workflow_stages where order_type = 'stitching' and code = 'delivered');
  v_s_alt uuid := (select id from public.workflow_stages where order_type = 'alteration' and code = 'marked');
  v_s_clean uuid := (select id from public.workflow_stages where order_type = 'dry_clean' and code = 'cleaning');
  v_s_press uuid := (select id from public.workflow_stages where order_type = 'dry_clean' and code = 'pressing');
begin
  if v_c_arjun is null or exists (select 1 from public.service_orders where order_no = 'ORD-DEMO-1') then
    return;
  end if;

  insert into public.vendors (name, service_type, phone, address, notes, is_demo)
  values ('Zari Arts Embroidery', 'embroidery', '9820998877', 'Bhuleshwar, Mumbai', 'Hand zardozi & bridal blouse maggam work', true)
  returning id into v_ven_zari;

  insert into public.vendors (name, service_type, phone, address, notes, is_demo)
  values ('Sparkle Dry Cleaners', 'dry_clean', '9820554433', 'Andheri West, Mumbai', 'Specialist silk saree & suit dry cleaning', true)
  returning id into v_ven_sparkle;

  select id into v_m_shirt from public.measurement_sets where customer_id = v_c_arjun and template_id = v_tpl_shirt order by version_no desc limit 1;
  select id into v_m_blouse from public.measurement_sets where customer_id = v_c_priya and template_id = v_tpl_blouse order by version_no desc limit 1;
  select id into v_m_lehenga from public.measurement_sets where customer_id = v_c_priya and template_id = v_tpl_lehenga order by version_no desc limit 1;

  -- Arjun's mixed order (Stitching + Alteration + Dry Clean)
  insert into public.service_orders (order_no, customer_id, customer_name_snapshot, notes, created_by, is_demo)
  values ('ORD-DEMO-1', v_c_arjun, 'Arjun Kulkarni', 'Demo order mixing stitching, alteration & dry clean', v_owner, true)
  returning id into v_ord1;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, measurement_set_id, current_stage_id, priority, trial_date, due_date, assigned_staff_id, notes, is_demo)
  values (v_ord1, 'TAG-DEMO-1', 'stitching', 'gents', 'Navy Linen Custom Shirt', v_m_shirt, v_s_cut, 'urgent', current_date, current_date + 4, v_owner, 'Mandarin collar, pearl buttons — trial today', true)
  returning id into v_j1;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, current_stage_id, due_date, assigned_staff_id, notes, is_demo)
  values (v_ord1, 'TAG-DEMO-2', 'alteration', 'gents', 'Charcoal Trouser Hemming', v_s_alt, current_date - 1, v_owner, 'Shorten length by 1.5 in (overdue demo)', true)
  returning id into v_j2;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, current_stage_id, due_date, assigned_staff_id, notes, is_demo)
  values (v_ord1, 'TAG-DEMO-3', 'dry_clean', 'gents', 'Ivory Bandhgala Suit', v_s_clean, current_date, v_owner, 'Steam press gently — due today', true)
  returning id into v_j3;

  -- Priya's Ladies Order (Bridal Blouse + Silk Saree Dry Clean + Lehenga On Hold)
  insert into public.service_orders (order_no, customer_id, customer_name_snapshot, notes, created_by, is_demo)
  values ('ORD-DEMO-2', v_c_priya, 'Priya Deshmukh', 'Bridal trousseau & saree care', v_owner, true)
  returning id into v_ord2;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, measurement_set_id, current_stage_id, priority, due_date, assigned_staff_id, notes, is_demo)
  values (v_ord2, 'TAG-DEMO-4', 'stitching', 'ladies', 'Maroon Silk Bridal Blouse', v_m_blouse, v_s_stitch, 'urgent', current_date + 2, v_owner, 'Gold zari border sent to embroidery vendor', true)
  returning id into v_j4;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, current_stage_id, due_date, assigned_staff_id, notes, is_demo)
  values (v_ord2, 'TAG-DEMO-5', 'dry_clean', 'ladies', 'Kanjeevaram Silk Saree', v_s_press, current_date, v_owner, 'Fold neatly with muslin wrap', true)
  returning id into v_j5;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, measurement_set_id, current_stage_id, special_state, due_date, assigned_staff_id, notes, is_demo)
  values (v_ord2, 'TAG-DEMO-7', 'stitching', 'ladies', 'Bridal Lehenga Set', v_m_lehenga, v_s_qc, 'on_hold', current_date + 6, v_owner, 'Waiting for customer approval on dupatta lace', true)
  returning id into v_j7;

  -- Vikram Mehta's 3 orders (so Quick Intake auto-classifies 9820778899 as REGULAR CUSTOMER!)
  insert into public.service_orders (order_no, customer_id, customer_name_snapshot, status, notes, created_by, is_demo, created_at)
  values ('ORD-DEMO-V1', v_c_vikram, 'Vikram Mehta', 'completed', 'Past festive order 1', v_owner, true, now() - interval '45 days')
  returning id into v_ord_v1;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, current_stage_id, due_date, delivered_at, assigned_staff_id, notes, is_demo, created_at)
  values (v_ord_v1, 'TAG-DEMO-6', 'stitching', 'gents', 'Ivory Festive Kurta', v_s_deliv, current_date - 40, now() - interval '40 days', v_owner, 'Delivered on time', true, now() - interval '45 days')
  returning id into v_j6;

  insert into public.service_orders (order_no, customer_id, customer_name_snapshot, status, notes, created_by, is_demo, created_at)
  values ('ORD-DEMO-V2', v_c_vikram, 'Vikram Mehta', 'completed', 'Past order 2 — office shirt', v_owner, true, now() - interval '25 days')
  returning id into v_ord_v2;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, current_stage_id, due_date, delivered_at, assigned_staff_id, notes, is_demo, created_at)
  values (v_ord_v2, 'TAG-DEMO-6B', 'alteration', 'gents', 'Grey Trouser Taper', v_s_deliv, current_date - 22, now() - interval '22 days', v_owner, 'Completed', true, now() - interval '25 days');

  insert into public.service_orders (order_no, customer_id, customer_name_snapshot, notes, created_by, is_demo)
  values ('ORD-DEMO-V3', v_c_vikram, 'Vikram Mehta', 'Active order 3 — rework demo', v_owner, true)
  returning id into v_ord_v3;

  insert into public.service_jobs (order_id, tag_number, order_type, gender_category, garment_name, current_stage_id, special_state, rework_reason, due_date, assigned_staff_id, notes, is_demo)
  values (v_ord_v3, 'TAG-DEMO-8', 'stitching', 'gents', 'Navy 2-Piece Suit', v_s_fin, 'rework', 'Left sleeve 0.5 in tight around bicep', current_date + 3, v_owner, 'Return to finishing after sleeve easing', true)
  returning id into v_j8;

  -- Protected prices (hidden from Staff!)
  insert into public.service_job_prices (job_id, unit_price_paise, tax_rate_bps, is_demo)
  values
    (v_j1, 165000, 1800, true),
    (v_j2, 25000, 1800, true),
    (v_j3, 65000, 1800, true),
    (v_j4, 380000, 1200, true),
    (v_j5, 45000, 1800, true),
    (v_j6, 180000, 1200, true),
    (v_j7, 650000, 1200, true),
    (v_j8, 720000, 1800, true);

  -- Intake condition notes (Dry-clean demo)
  insert into public.job_intake_conditions (job_id, stains, tears, missing_buttons, other_notes, recorded_by)
  values
    (v_j3, 'Light coffee spot near left lapel', 'None', '1 cuff button loose', 'Customer acknowledged stain check', v_owner),
    (v_j5, 'Oil mark on pallu edge', 'Small loose zari thread', 'None', 'Delicate gold border — gentle solvent', v_owner);

  -- Outside Vendor Dispatches
  insert into public.vendor_dispatches (job_id, vendor_id, work_description, sent_date, due_date, status, notes, created_by, is_demo)
  values (v_j4, v_ven_zari, 'Bridal neckline & sleeve zardozi border', current_date - 2, current_date + 1, 'sent', 'Handle maroon silk with care', v_owner, true)
  returning id into v_d1;
  insert into public.vendor_dispatch_costs (dispatch_id, cost_paise) values (v_d1, 140000);

  insert into public.vendor_dispatches (job_id, vendor_id, work_description, sent_date, due_date, returned_date, status, notes, created_by, is_demo)
  values (v_j5, v_ven_sparkle, 'Specialist silk saree dry-clean', current_date - 3, current_date - 1, current_date - 1, 'returned', 'Returned clean & stain-free', v_owner, true)
  returning id into v_d2;
  insert into public.vendor_dispatch_costs (dispatch_id, cost_paise) values (v_d2, 22000);

  -- Job timeline events
  insert into public.job_events (job_id, event_type, to_stage_id, note, actor_id, actor_name)
  values
    (v_j1, 'created', v_s_cut, 'Demo job booked — Gents Shirt', v_owner, 'Demo Seed'),
    (v_j2, 'created', v_s_alt, 'Demo job booked — Alteration', v_owner, 'Demo Seed'),
    (v_j3, 'created', v_s_clean, 'Demo job booked — Dry Clean', v_owner, 'Demo Seed'),
    (v_j4, 'vendor_sent', v_s_stitch, 'Sent to Zari Arts Embroidery', v_owner, 'Demo Seed'),
    (v_j5, 'vendor_returned', v_s_press, 'Returned from Sparkle Dry Cleaners', v_owner, 'Demo Seed'),
    (v_j6, 'delivered', v_s_deliv, 'Delivered to Vikram Mehta', v_owner, 'Demo Seed'),
    (v_j7, 'on_hold', v_s_qc, 'Paused waiting for lace approval', v_owner, 'Demo Seed'),
    (v_j8, 'rework', v_s_fin, 'Left sleeve 0.5 in tight around bicep', v_owner, 'Demo Seed');
end $$;

-- -----------------------------------------------------------------------------
-- 5. DEMO INVOICES, PAYMENTS, SPLIT PAYMENT, ESTIMATE & PENDING DUES
-- -----------------------------------------------------------------------------
do $$
declare
  v_owner uuid := (select id from public.profiles where is_active = true order by created_at asc limit 1);
  v_c_arjun uuid := (select id from public.customers where phone = '9820112233' limit 1);
  v_c_priya uuid := (select id from public.customers where phone = '9820445566' limit 1);
  v_c_vikram uuid := (select id from public.customers where phone = '9820778899' limit 1);
  v_c_sneha uuid := (select id from public.customers where phone = '9820334455' limit 1);

  v_var_sh uuid := (select id from public.product_variants where sku = 'SHRT-WHT-M' limit 1);
  v_var_ku uuid := (select id from public.product_variants where sku = 'KUR-IVR-M' limit 1);
  v_j4 uuid := (select id from public.service_jobs where tag_number = 'TAG-DEMO-4' limit 1);

  v_inv1 uuid;
  v_inv2 uuid;
  v_inv3 uuid;
  v_est1 uuid;
  v_item1 uuid;
  v_item3 uuid;
begin
  if v_c_arjun is null or v_var_sh is null or exists (select 1 from public.invoices where invoice_no = 'INV-DEMO-1') then
    return;
  end if;

  -- Invoice 1: Partial advance paid (₹499 due)
  insert into public.invoices (
    invoice_no, doc_type, customer_id, customer_name_snapshot, customer_phone_snapshot,
    place_of_supply_code, is_interstate, prices_include_gst,
    subtotal_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
    status, notes, created_by, is_demo, created_at
  )
  values (
    'INV-DEMO-1', 'tax_invoice', v_c_arjun, 'Arjun Kulkarni', '9820112233',
    '27', false, true,
    149900, 0, 133839, 8030, 8031, 0, 149900,
    'final', 'Demo GST invoice — partial advance paid', v_owner, true, now() - interval '3 days'
  )
  returning id into v_inv1;

  insert into public.invoice_items (
    invoice_id, line_type, variant_id, description, hsn_sac, qty, unit,
    unit_price_paise, discount_paise, taxable_paise, tax_rate_bps,
    cgst_paise, sgst_paise, igst_paise, line_total_paise, is_demo
  )
  values (
    v_inv1, 'retail', v_var_sh, 'Classic White Cotton Shirt (M / White)', '6205', 1, 'piece',
    149900, 0, 133839, 1200, 8030, 8031, 0, 149900, true
  )
  returning id into v_item1;
  insert into public.invoice_item_costs (invoice_item_id, unit_cost_paise, total_cost_paise)
  values (v_item1, 82000, 82000);

  insert into public.payments (receipt_no, invoice_id, customer_id, direction, method, amount_paise, reference_no, notes, recorded_by, is_demo, paid_at)
  values ('RCP-DEMO-1', v_inv1, v_c_arjun, 'in', 'upi', 100000, 'DEMO-UPI-001', 'Demo advance payment', v_owner, true, now() - interval '3 days');

  -- Invoice 2: Created TODAY — Bridal blouse service (₹2,300 balance due)
  insert into public.invoices (
    invoice_no, doc_type, customer_id, customer_name_snapshot, customer_phone_snapshot,
    place_of_supply_code, is_interstate, prices_include_gst,
    subtotal_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
    status, notes, created_by, is_demo
  )
  values (
    'INV-DEMO-2', 'tax_invoice', v_c_priya, 'Priya Deshmukh', '9820445566',
    '27', false, true,
    380000, 0, 339286, 20357, 20357, 0, 380000,
    'final', 'Bridal blouse stitching advance (today)', v_owner, true
  )
  returning id into v_inv2;

  insert into public.invoice_items (
    invoice_id, line_type, job_id, description, hsn_sac, qty, unit,
    unit_price_paise, discount_paise, taxable_paise, tax_rate_bps,
    cgst_paise, sgst_paise, igst_paise, line_total_paise, is_demo
  )
  values (
    v_inv2, 'service_job', v_j4, 'Maroon Silk Bridal Blouse (TAG-DEMO-4)', '9988', 1, 'job',
    380000, 0, 339286, 1200, 20357, 20357, 0, 380000, true
  );

  insert into public.payments (receipt_no, invoice_id, customer_id, direction, method, amount_paise, reference_no, notes, recorded_by, is_demo)
  values ('RCP-DEMO-2', v_inv2, v_c_priya, 'in', 'card', 150000, 'DEMO-CARD-204', 'Advance received via Card', v_owner, true);

  -- Invoice 3: Created TODAY — Fully paid SPLIT PAYMENT (UPI + Cash)
  insert into public.invoices (
    invoice_no, doc_type, customer_id, customer_name_snapshot, customer_phone_snapshot,
    place_of_supply_code, is_interstate, prices_include_gst,
    subtotal_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
    status, notes, created_by, is_demo
  )
  values (
    'INV-DEMO-3', 'tax_invoice', v_c_vikram, 'Vikram Mehta', '9820778899',
    '27', false, true,
    249900, 0, 223125, 13387, 13388, 0, 249900,
    'final', 'Paid via split payment (UPI + Cash)', v_owner, true
  )
  returning id into v_inv3;

  insert into public.invoice_items (
    invoice_id, line_type, variant_id, description, hsn_sac, qty, unit,
    unit_price_paise, discount_paise, taxable_paise, tax_rate_bps,
    cgst_paise, sgst_paise, igst_paise, line_total_paise, is_demo
  )
  values (
    v_inv3, 'retail', v_var_ku, 'Festive Cotton Silk Kurta (M / Ivory)', '6205', 1, 'piece',
    249900, 0, 223125, 1200, 13387, 13388, 0, 249900, true
  )
  returning id into v_item3;
  insert into public.invoice_item_costs (invoice_item_id, unit_cost_paise, total_cost_paise)
  values (v_item3, 135000, 135000);

  insert into public.payments (receipt_no, invoice_id, customer_id, direction, method, amount_paise, reference_no, notes, recorded_by, is_demo)
  values
    ('RCP-DEMO-3A', v_inv3, v_c_vikram, 'in', 'upi', 149900, 'DEMO-UPI-309', 'Split payment — UPI part', v_owner, true),
    ('RCP-DEMO-3B', v_inv3, v_c_vikram, 'in', 'cash', 100000, '', 'Split payment — Cash part', v_owner, true);

  -- Estimate for Sneha Patel
  insert into public.invoices (
    invoice_no, doc_type, customer_id, customer_name_snapshot, customer_phone_snapshot,
    place_of_supply_code, is_interstate, prices_include_gst,
    subtotal_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
    status, notes, created_by, is_demo
  )
  values (
    'EST-DEMO-1', 'estimate', v_c_sneha, 'Sneha Patel', '9820334455',
    '27', false, true,
    650000, 0, 580357, 34821, 34822, 0, 650000,
    'final', 'Bridal lehenga stitching estimate', v_owner, true
  )
  returning id into v_est1;

  insert into public.invoice_items (
    invoice_id, line_type, description, hsn_sac, qty, unit,
    unit_price_paise, discount_paise, taxable_paise, tax_rate_bps,
    cgst_paise, sgst_paise, igst_paise, line_total_paise, is_demo
  )
  values (
    v_est1, 'service_job', 'Custom Bridal Lehenga Stitching (Estimate)', '9988', 1, 'job',
    650000, 0, 580357, 1200, 34821, 34822, 0, 650000, true
  );
end $$;
