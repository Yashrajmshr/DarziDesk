-- =============================================================================
-- DarziDesk — Phase 3: Customers, Family Members, Configurable Measurement
-- Templates (8 defaults), Immutable Versioned Measurements & Reference Photos
-- Target: PostgreSQL 15+ (Supabase)
-- Measurements are canonically stored in INCHES (numeric(6,2)).
-- Every save creates a NEW version — measurement_sets/values are immutable.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CUSTOMERS & FAMILY MEMBERS
-- -----------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  phone text not null unique check (char_length(trim(phone)) >= 7),
  alt_phone text not null default '',
  email text not null default '',
  address text not null default '',
  gstin text not null default '',
  notes text not null default '',
  dob date,
  whatsapp_opt_in boolean not null default false,
  sms_opt_in boolean not null default false,
  promo_opt_out boolean not null default false,
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_phone on public.customers (phone);
create index if not exists idx_customers_name on public.customers (lower(name));

create table if not exists public.customer_members (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  name text not null check (char_length(trim(name)) >= 1),
  relation text not null default 'Family',
  gender text not null default '',
  notes text not null default '',
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customer_members_customer on public.customer_members (customer_id);

-- -----------------------------------------------------------------------------
-- 2. MEASUREMENT TEMPLATES & FIELDS (Owner can add/edit)
-- -----------------------------------------------------------------------------
create table if not exists public.measurement_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) >= 2),
  slug text not null unique,
  diagram_key text not null check (diagram_key in ('upper_male', 'lower', 'full_male', 'upper_female', 'full_female')) default 'upper_male',
  style_options_schema jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.measurement_fields (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.measurement_templates (id) on delete cascade,
  field_key text not null,
  label text not null check (char_length(trim(label)) >= 1),
  body_region_key text not null,
  normal_min_in numeric(6, 2) check (normal_min_in is null or normal_min_in > 0),
  normal_max_in numeric(6, 2) check (normal_max_in is null or normal_max_in > 0),
  max_delta_warn_in numeric(6, 2) not null default 2.00 check (max_delta_warn_in > 0),
  is_required boolean not null default false,
  sort_order integer not null default 0,
  unique (template_id, field_key)
);

create index if not exists idx_measurement_fields_template on public.measurement_fields (template_id, sort_order);

-- -----------------------------------------------------------------------------
-- 3. IMMUTABLE VERSIONED MEASUREMENT SETS, VALUES & PHOTOS
-- -----------------------------------------------------------------------------
create table if not exists public.measurement_sets (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  member_id uuid references public.customer_members (id) on delete cascade,
  template_id uuid not null references public.measurement_templates (id),
  version_no integer not null check (version_no >= 1),
  fit_preference text not null check (fit_preference in ('slim', 'regular', 'loose')) default 'regular',
  style_options jsonb not null default '{}'::jsonb,
  notes text not null default '',
  taken_by uuid references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_measurement_sets_unique_ver
  on public.measurement_sets (
    customer_id,
    coalesce(member_id, '00000000-0000-0000-0000-000000000000'::uuid),
    template_id,
    version_no
  );

create index if not exists idx_measurement_sets_lookup
  on public.measurement_sets (customer_id, template_id, created_at desc);

create table if not exists public.measurement_values (
  id uuid primary key default gen_random_uuid(),
  measurement_set_id uuid not null references public.measurement_sets (id) on delete cascade,
  field_id uuid not null references public.measurement_fields (id),
  value_in numeric(6, 2) not null check (value_in > 0),
  entered_unit text not null check (entered_unit in ('in', 'cm')) default 'in',
  warning_acknowledged boolean not null default false,
  unique (measurement_set_id, field_id)
);

create table if not exists public.measurement_photos (
  id uuid primary key default gen_random_uuid(),
  measurement_set_id uuid not null references public.measurement_sets (id) on delete cascade,
  storage_path text not null,
  public_url text not null,
  caption text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- Immutability guards (never overwrite saved measurements; allow cascade demo cleanup only)
create or replace function public.guard_measurement_immutable()
returns trigger
language plpgsql
as $$
begin
  if current_setting('darzidesk.allow_demo_cleanup', true) = 'on' then
    return old;
  end if;
  raise exception 'Saved measurement versions are immutable. Save a new version instead.';
end;
$$;

drop trigger if exists trg_measurement_sets_immutable on public.measurement_sets;
create trigger trg_measurement_sets_immutable
  before update or delete on public.measurement_sets
  for each row execute function public.guard_measurement_immutable();

drop trigger if exists trg_measurement_values_immutable on public.measurement_values;
create trigger trg_measurement_values_immutable
  before update or delete on public.measurement_values
  for each row execute function public.guard_measurement_immutable();

-- updated_at triggers
drop trigger if exists trg_customers_updated_at on public.customers;
create trigger trg_customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_customer_members_updated_at on public.customer_members;
create trigger trg_customer_members_updated_at before update on public.customer_members
  for each row execute function public.set_updated_at();

drop trigger if exists trg_measurement_templates_updated_at on public.measurement_templates;
create trigger trg_measurement_templates_updated_at before update on public.measurement_templates
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. ATOMIC RPC: SAVE NEW VERSIONED MEASUREMENT SET
-- -----------------------------------------------------------------------------
create or replace function public.save_measurement_version(
  p_customer_id uuid,
  p_member_id uuid,
  p_template_id uuid,
  p_fit_preference text,
  p_style_options jsonb,
  p_notes text,
  p_values jsonb,
  p_entered_unit text default 'in'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next_ver integer;
  v_set_id uuid;
  v_val jsonb;
begin
  if not public.is_sales_or_above() then
    raise exception 'Permission denied: only sales, manager, or owner can record measurements';
  end if;

  if jsonb_array_length(coalesce(p_values, '[]'::jsonb)) = 0 then
    raise exception 'Enter at least one measurement value';
  end if;

  -- Serialize concurrent version numbering per customer/member/template
  perform pg_advisory_xact_lock(
    hashtext(p_customer_id::text || ':' || coalesce(p_member_id::text, 'self') || ':' || p_template_id::text)
  );

  select coalesce(max(version_no), 0) + 1
  into v_next_ver
  from public.measurement_sets
  where customer_id = p_customer_id
    and coalesce(member_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(p_member_id, '00000000-0000-0000-0000-000000000000'::uuid)
    and template_id = p_template_id;

  insert into public.measurement_sets (
    customer_id, member_id, template_id, version_no, fit_preference, style_options, notes, taken_by
  )
  values (
    p_customer_id,
    p_member_id,
    p_template_id,
    v_next_ver,
    coalesce(nullif(p_fit_preference, ''), 'regular'),
    coalesce(p_style_options, '{}'::jsonb),
    coalesce(trim(p_notes), ''),
    auth.uid()
  )
  returning id into v_set_id;

  for v_val in select * from jsonb_array_elements(p_values)
  loop
    insert into public.measurement_values (
      measurement_set_id, field_id, value_in, entered_unit, warning_acknowledged
    )
    values (
      v_set_id,
      (v_val ->> 'field_id')::uuid,
      (v_val ->> 'value_in')::numeric,
      coalesce(nullif(p_entered_unit, ''), 'in'),
      coalesce((v_val ->> 'warning_acknowledged')::boolean, false)
    );
  end loop;

  perform public.log_audit(
    'measurement.version_saved',
    'measurement_sets',
    v_set_id::text,
    jsonb_build_object('customer_id', p_customer_id, 'member_id', p_member_id, 'template_id', p_template_id, 'version_no', v_next_ver)
  );

  return jsonb_build_object('measurement_set_id', v_set_id, 'version_no', v_next_ver);
end;
$$;

-- Owner-only template + field upsert helper
create or replace function public.upsert_measurement_template(
  p_id uuid,
  p_name text,
  p_diagram_key text,
  p_style_options_schema jsonb,
  p_sort_order integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_slug text := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g');
begin
  if not public.is_owner() then
    raise exception 'Permission denied: only owner can manage measurement templates';
  end if;

  if p_id is null then
    insert into public.measurement_templates (name, slug, diagram_key, style_options_schema, sort_order)
    values (trim(p_name), v_slug, p_diagram_key, coalesce(p_style_options_schema, '[]'::jsonb), p_sort_order)
    returning id into v_id;
  else
    update public.measurement_templates
    set
      name = trim(p_name),
      diagram_key = p_diagram_key,
      style_options_schema = coalesce(p_style_options_schema, style_options_schema),
      sort_order = p_sort_order
    where id = p_id
    returning id into v_id;
  end if;

  perform public.log_audit('measurement_template.saved', 'measurement_templates', v_id::text, jsonb_build_object('name', p_name));
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. SEED THE 8 DEFAULT GARMENT TEMPLATES & FIELDS
-- -----------------------------------------------------------------------------
do $$
declare
  v_t uuid;
begin
  -- 1. Shirt
  insert into public.measurement_templates (name, slug, diagram_key, sort_order, style_options_schema)
  values (
    'Shirt', 'shirt', 'upper_male', 1,
    '[
      {"key":"collar","label":"Collar","options":["Regular","Spread","Mandarin","Button-down","Cutaway"]},
      {"key":"cuff","label":"Cuff","options":["Single Round","Single Angle","French Double","Short Sleeve"]},
      {"key":"pocket","label":"Pocket","options":["No Pocket","Single Left","Single Flap","Double Flap"]},
      {"key":"back","label":"Back","options":["Plain","Box Pleat","Side Pleats","Darted"]}
    ]'::jsonb
  ) on conflict (slug) do nothing;
  select id into v_t from public.measurement_templates where slug = 'shirt';
  insert into public.measurement_fields (template_id, field_key, label, body_region_key, normal_min_in, normal_max_in, max_delta_warn_in, is_required, sort_order)
  values
    (v_t, 'length', 'Shirt Length', 'length_upper', 24, 34, 2, true, 1),
    (v_t, 'chest', 'Chest', 'chest', 30, 56, 2.5, true, 2),
    (v_t, 'waist', 'Stomach / Waist', 'waist', 26, 54, 2.5, true, 3),
    (v_t, 'seat', 'Seat / Hip', 'hip', 30, 58, 2.5, false, 4),
    (v_t, 'shoulder', 'Shoulder', 'shoulder', 14, 23, 1.5, true, 5),
    (v_t, 'sleeve', 'Sleeve Length', 'sleeve', 8, 30, 1.5, true, 6),
    (v_t, 'bicep', 'Bicep / Arm', 'bicep', 10, 22, 1.5, false, 7),
    (v_t, 'cuff', 'Cuff / Wrist', 'cuff', 6.5, 11.5, 1, false, 8),
    (v_t, 'neck', 'Neck / Collar', 'neck', 13, 20, 1, true, 9)
  on conflict (template_id, field_key) do nothing;

  -- 2. Trouser
  insert into public.measurement_templates (name, slug, diagram_key, sort_order, style_options_schema)
  values (
    'Trouser', 'trouser', 'lower', 2,
    '[
      {"key":"pleats","label":"Pleats","options":["Flat Front","Single Pleat","Double Pleat"]},
      {"key":"pocket","label":"Pocket","options":["Cross","Straight","Jeans Style"]},
      {"key":"bottom","label":"Bottom Finish","options":["Plain","Turn-up / Cuff","Slim Hem"]},
      {"key":"waistband","label":"Waistband","options":["Standard Belt","Extended Tab","Side Adjusters"]}
    ]'::jsonb
  ) on conflict (slug) do nothing;
  select id into v_t from public.measurement_templates where slug = 'trouser';
  insert into public.measurement_fields (template_id, field_key, label, body_region_key, normal_min_in, normal_max_in, max_delta_warn_in, is_required, sort_order)
  values
    (v_t, 'length', 'Outseam Length', 'outseam', 32, 48, 2, true, 1),
    (v_t, 'waist', 'Waist', 'waist', 24, 52, 2, true, 2),
    (v_t, 'hip', 'Hip / Seat', 'hip', 30, 58, 2.5, true, 3),
    (v_t, 'thigh', 'Thigh', 'thigh', 18, 34, 2, true, 4),
    (v_t, 'knee', 'Knee', 'knee', 13, 24, 1.5, false, 5),
    (v_t, 'bottom', 'Bottom Opening', 'ankle', 11, 22, 1.5, true, 6),
    (v_t, 'rise', 'Fork / Rise', 'rise', 18, 34, 2, false, 7),
    (v_t, 'inseam', 'Inseam', 'inseam', 24, 38, 1.5, false, 8)
  on conflict (template_id, field_key) do nothing;

  -- 3. Suit / Blazer
  insert into public.measurement_templates (name, slug, diagram_key, sort_order, style_options_schema)
  values (
    'Suit / Blazer', 'suit-blazer', 'full_male', 3,
    '[
      {"key":"lapel","label":"Lapel","options":["Notch","Peak","Shawl"]},
      {"key":"buttons","label":"Front","options":["Single Breasted 2-Btn","Single Breasted 1-Btn","Double Breasted"]},
      {"key":"vent","label":"Back Vent","options":["Double Vent","Single Vent","No Vent"]},
      {"key":"lining","label":"Lining","options":["Full Canvas","Half Lining","Unlined"]}
    ]'::jsonb
  ) on conflict (slug) do nothing;
  select id into v_t from public.measurement_templates where slug = 'suit-blazer';
  insert into public.measurement_fields (template_id, field_key, label, body_region_key, normal_min_in, normal_max_in, max_delta_warn_in, is_required, sort_order)
  values
    (v_t, 'jacket_length', 'Jacket Length', 'length_upper', 26, 36, 1.5, true, 1),
    (v_t, 'chest', 'Chest', 'chest', 32, 56, 2, true, 2),
    (v_t, 'waist', 'Stomach', 'waist', 26, 54, 2, true, 3),
    (v_t, 'hip', 'Hip', 'hip', 32, 58, 2, true, 4),
    (v_t, 'shoulder', 'Shoulder', 'shoulder', 15, 23, 1, true, 5),
    (v_t, 'sleeve', 'Sleeve Length', 'sleeve', 21, 29, 1, true, 6),
    (v_t, 'neck', 'Neck', 'neck', 13, 20, 1, false, 7),
    (v_t, 'cross_back', 'Cross Back', 'shoulder', 14, 22, 1, false, 8),
    (v_t, 'trouser_length', 'Trouser Length', 'outseam', 34, 48, 2, false, 9),
    (v_t, 'trouser_waist', 'Trouser Waist', 'waist', 26, 52, 2, false, 10)
  on conflict (template_id, field_key) do nothing;

  -- 4. Kurta
  insert into public.measurement_templates (name, slug, diagram_key, sort_order, style_options_schema)
  values (
    'Kurta', 'kurta', 'full_male', 4,
    '[
      {"key":"collar","label":"Neck / Collar","options":["Mandarin / Band","Round Neck","V-Neck","Keyhole"]},
      {"key":"placket","label":"Placket","options":["Concealed","Visible Buttons","Contrast Piping","Embroidered"]},
      {"key":"sleeve","label":"Sleeve","options":["Full Straight","Churidar Sleeve","Rolled Tab","Three-Quarter"]},
      {"key":"side_slit","label":"Side Cut","options":["Open Slit","Pocket Slit","Closed"]}
    ]'::jsonb
  ) on conflict (slug) do nothing;
  select id into v_t from public.measurement_templates where slug = 'kurta';
  insert into public.measurement_fields (template_id, field_key, label, body_region_key, normal_min_in, normal_max_in, max_delta_warn_in, is_required, sort_order)
  values
    (v_t, 'length', 'Kurta Length', 'length_full', 32, 52, 2.5, true, 1),
    (v_t, 'chest', 'Chest', 'chest', 30, 56, 2.5, true, 2),
    (v_t, 'waist', 'Waist', 'waist', 26, 54, 2.5, true, 3),
    (v_t, 'hip', 'Hip / Daman', 'hip', 32, 60, 2.5, true, 4),
    (v_t, 'shoulder', 'Shoulder', 'shoulder', 14, 23, 1.5, true, 5),
    (v_t, 'sleeve', 'Sleeve Length', 'sleeve', 14, 30, 1.5, true, 6),
    (v_t, 'neck', 'Neck', 'neck', 12.5, 20, 1, true, 7),
    (v_t, 'bicep', 'Bicep', 'bicep', 10, 22, 1.5, false, 8)
  on conflict (template_id, field_key) do nothing;

  -- 5. Blouse
  insert into public.measurement_templates (name, slug, diagram_key, sort_order, style_options_schema)
  values (
    'Blouse', 'blouse', 'upper_female', 5,
    '[
      {"key":"front_neck","label":"Front Neck","options":["Round","Sweetheart","Boat","V-Neck","Square","High Collar"]},
      {"key":"back_neck","label":"Back Neck","options":["Deep Round","Potli Button","Keyhole","Dori Tie","Closed Back","Square"]},
      {"key":"opening","label":"Opening","options":["Front Hook","Back Hook","Side Zip"]},
      {"key":"lining","label":"Padding / Cut","options":["Padded Princess","Non-Padded Princess","Katori","4-Dart"]}
    ]'::jsonb
  ) on conflict (slug) do nothing;
  select id into v_t from public.measurement_templates where slug = 'blouse';
  insert into public.measurement_fields (template_id, field_key, label, body_region_key, normal_min_in, normal_max_in, max_delta_warn_in, is_required, sort_order)
  values
    (v_t, 'length', 'Blouse Length', 'length_upper', 12, 19, 1.5, true, 1),
    (v_t, 'bust', 'Bust / Chest', 'chest', 28, 50, 2, true, 2),
    (v_t, 'upper_chest', 'Upper Chest', 'chest', 26, 48, 2, false, 3),
    (v_t, 'waist', 'Under Bust / Waist', 'waist', 22, 46, 2, true, 4),
    (v_t, 'shoulder', 'Shoulder', 'shoulder', 12, 18, 1, true, 5),
    (v_t, 'sleeve', 'Sleeve Length', 'sleeve', 3, 24, 1.5, true, 6),
    (v_t, 'armhole', 'Armhole', 'bicep', 12, 22, 1.5, true, 7),
    (v_t, 'sleeve_round', 'Sleeve Round', 'cuff', 8, 18, 1.5, false, 8),
    (v_t, 'front_neck_depth', 'Front Neck Depth', 'neck', 4, 10, 1, false, 9),
    (v_t, 'back_neck_depth', 'Back Neck Depth', 'neck', 2, 12, 1, false, 10),
    (v_t, 'apex', 'Apex Point', 'chest', 7, 13, 1, false, 11)
  on conflict (template_id, field_key) do nothing;

  -- 6. Salwar
  insert into public.measurement_templates (name, slug, diagram_key, sort_order, style_options_schema)
  values (
    'Salwar', 'salwar', 'lower', 6,
    '[
      {"key":"style","label":"Bottom Style","options":["Classic Salwar","Patiala","Palazzo","Cigarette Pant","Churidar","Sharara"]},
      {"key":"waistband","label":"Waistband","options":["Drawstring (Nada)","Full Elastic","Front Belt Back Elastic"]}
    ]'::jsonb
  ) on conflict (slug) do nothing;
  select id into v_t from public.measurement_templates where slug = 'salwar';
  insert into public.measurement_fields (template_id, field_key, label, body_region_key, normal_min_in, normal_max_in, max_delta_warn_in, is_required, sort_order)
  values
    (v_t, 'length', 'Full Length', 'outseam', 32, 48, 2, true, 1),
    (v_t, 'waist', 'Waist / Belt', 'waist', 24, 52, 2.5, true, 2),
    (v_t, 'hip', 'Hip', 'hip', 30, 58, 2.5, true, 3),
    (v_t, 'thigh', 'Thigh', 'thigh', 18, 34, 2, false, 4),
    (v_t, 'knee', 'Knee', 'knee', 12, 24, 1.5, false, 5),
    (v_t, 'mohri', 'Poncha / Mohri', 'ankle', 9, 26, 2, true, 6),
    (v_t, 'rise', 'Asan / Rise', 'rise', 12, 22, 1.5, false, 7)
  on conflict (template_id, field_key) do nothing;

  -- 7. Lehenga
  insert into public.measurement_templates (name, slug, diagram_key, sort_order, style_options_schema)
  values (
    'Lehenga', 'lehenga', 'full_female', 7,
    '[
      {"key":"flare","label":"Silhouette","options":["A-Line","Heavy Kali Flare","Fish Cut","Pleated"]},
      {"key":"cancan","label":"Can-Can","options":["Double Can-Can","Single Can-Can","No Can-Can"]},
      {"key":"closure","label":"Closure","options":["Side Zip + Dori","Hook + Zip","Elasticated"]}
    ]'::jsonb
  ) on conflict (slug) do nothing;
  select id into v_t from public.measurement_templates where slug = 'lehenga';
  insert into public.measurement_fields (template_id, field_key, label, body_region_key, normal_min_in, normal_max_in, max_delta_warn_in, is_required, sort_order)
  values
    (v_t, 'skirt_length', 'Lehenga Length', 'outseam', 34, 48, 2, true, 1),
    (v_t, 'waist', 'Waist', 'waist', 22, 48, 2, true, 2),
    (v_t, 'hip', 'Hip', 'hip', 30, 58, 2.5, true, 3),
    (v_t, 'choli_length', 'Choli Length', 'length_upper', 12, 20, 1.5, false, 4),
    (v_t, 'bust', 'Choli Bust', 'chest', 28, 50, 2, false, 5),
    (v_t, 'shoulder', 'Shoulder', 'shoulder', 12, 18, 1, false, 6),
    (v_t, 'sleeve', 'Sleeve Length', 'sleeve', 3, 24, 1.5, false, 7)
  on conflict (template_id, field_key) do nothing;

  -- 8. Sherwani
  insert into public.measurement_templates (name, slug, diagram_key, sort_order, style_options_schema)
  values (
    'Sherwani', 'sherwani', 'full_male', 8,
    '[
      {"key":"collar","label":"Collar","options":["Mandarin / Bandhgala","High Embroidered","Open Achkan"]},
      {"key":"front","label":"Front Opening","options":["Full Buttons","Concealed Placket","Angrakha Wrap"]},
      {"key":"cut","label":"Bottom Cut","options":["Straight","A-Line Flare","Asymmetric"]}
    ]'::jsonb
  ) on conflict (slug) do nothing;
  select id into v_t from public.measurement_templates where slug = 'sherwani';
  insert into public.measurement_fields (template_id, field_key, label, body_region_key, normal_min_in, normal_max_in, max_delta_warn_in, is_required, sort_order)
  values
    (v_t, 'length', 'Sherwani Length', 'length_full', 36, 50, 2, true, 1),
    (v_t, 'chest', 'Chest', 'chest', 32, 56, 2, true, 2),
    (v_t, 'waist', 'Stomach / Waist', 'waist', 26, 54, 2, true, 3),
    (v_t, 'hip', 'Hip', 'hip', 32, 58, 2, true, 4),
    (v_t, 'shoulder', 'Shoulder', 'shoulder', 15, 23, 1, true, 5),
    (v_t, 'sleeve', 'Sleeve Length', 'sleeve', 21, 29, 1, true, 6),
    (v_t, 'neck', 'Neck / Collar', 'neck', 13, 20, 1, true, 7),
    (v_t, 'bicep', 'Bicep', 'bicep', 11, 22, 1.5, false, 8),
    (v_t, 'cuff', 'Cuff', 'cuff', 7, 12, 1, false, 9)
  on conflict (template_id, field_key) do nothing;
end $$;

-- -----------------------------------------------------------------------------
-- 6. EXTEND clear_demo_data() & export_backup_snapshot()
-- -----------------------------------------------------------------------------
create or replace function public.clear_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cust_del integer := 0;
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

  delete from public.measurement_sets where is_demo = true;
  delete from public.customers where is_demo = true;
  get diagnostics v_cust_del = row_count;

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
    'demo_data.cleared', 'system', 'all',
    jsonb_build_object(
      'customers_deleted', v_cust_del,
      'stock_ledger_deleted', v_ledger_del,
      'products_deleted', v_products_del,
      'suppliers_deleted', v_suppliers_del,
      'tax_rates_deleted', v_tax_del
    )
  );

  return jsonb_build_object(
    'customers_deleted', v_cust_del,
    'stock_ledger_deleted', v_ledger_del,
    'products_deleted', v_products_del,
    'suppliers_deleted', v_suppliers_del,
    'tax_rates_deleted', v_tax_del
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. ROW-LEVEL SECURITY (RLS) & STORAGE
-- -----------------------------------------------------------------------------
alter table public.customers enable row level security;
alter table public.customer_members enable row level security;
alter table public.measurement_templates enable row level security;
alter table public.measurement_fields enable row level security;
alter table public.measurement_sets enable row level security;
alter table public.measurement_values enable row level security;
alter table public.measurement_photos enable row level security;

create policy customers_sales_all on public.customers
  for all to authenticated using (public.is_sales_or_above()) with check (public.is_sales_or_above());

create policy members_sales_all on public.customer_members
  for all to authenticated using (public.is_sales_or_above()) with check (public.is_sales_or_above());

create policy templates_read_auth on public.measurement_templates
  for select to authenticated using (true);
create policy templates_write_owner on public.measurement_templates
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy fields_read_auth on public.measurement_fields
  for select to authenticated using (true);
create policy fields_write_owner on public.measurement_fields
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy meas_sets_sales_read on public.measurement_sets
  for select to authenticated using (public.is_sales_or_above());

create policy meas_values_sales_read on public.measurement_values
  for select to authenticated using (public.is_sales_or_above());

create policy meas_photos_sales_all on public.measurement_photos
  for all to authenticated using (public.is_sales_or_above()) with check (public.is_sales_or_above());

-- Storage bucket for measurement reference photos
insert into storage.buckets (id, name, public)
values ('measurement-photos', 'measurement-photos', true)
on conflict (id) do nothing;

drop policy if exists meas_photos_public_read on storage.objects;
create policy meas_photos_public_read on storage.objects
  for select using (bucket_id = 'measurement-photos');

drop policy if exists meas_photos_sales_write on storage.objects;
create policy meas_photos_sales_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'measurement-photos' and public.is_sales_or_above());

drop policy if exists meas_photos_sales_delete on storage.objects;
create policy meas_photos_sales_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'measurement-photos' and public.is_sales_or_above());
