export type DiagramKey = 'upper_male' | 'lower' | 'full_male' | 'upper_female' | 'full_female'
export type FitPreference = 'slim' | 'regular' | 'loose'
export type GenderCategory = 'gents' | 'ladies' | 'unisex'

export interface StyleOptionSchema {
  key: string
  label: string
  options: string[]
}

export interface Customer {
  id: string
  name: string
  phone: string
  alt_phone: string
  email: string
  address: string
  gstin: string
  notes: string
  dob: string | null
  whatsapp_opt_in: boolean
  sms_opt_in: boolean
  promo_opt_out: boolean
  is_demo: boolean
  created_at: string
  updated_at: string
}

export interface CustomerMember {
  id: string
  customer_id: string
  name: string
  relation: string
  gender: string
  notes: string
  is_active: boolean
  is_demo: boolean
  created_at: string
}

export interface MeasurementTemplate {
  id: string
  name: string
  slug: string
  diagram_key: DiagramKey
  gender_category: GenderCategory
  style_options_schema: StyleOptionSchema[]
  sort_order: number
  is_active: boolean
  is_demo: boolean
}

export interface MeasurementField {
  id: string
  template_id: string
  field_key: string
  label: string
  body_region_key: string
  normal_min_in: number | null
  normal_max_in: number | null
  max_delta_warn_in: number
  is_required: boolean
  sort_order: number
}

export interface MeasurementSet {
  id: string
  customer_id: string
  member_id: string | null
  template_id: string
  version_no: number
  fit_preference: FitPreference
  style_options: Record<string, string>
  notes: string
  taken_by: string | null
  is_demo: boolean
  created_at: string
}

export interface MeasurementValue {
  id: string
  measurement_set_id: string
  field_id: string
  value_in: number
  entered_unit: 'in' | 'cm'
  warning_acknowledged: boolean
}

export interface MeasurementPhoto {
  id: string
  measurement_set_id: string
  storage_path: string
  public_url: string
  caption: string
  created_at: string
}
