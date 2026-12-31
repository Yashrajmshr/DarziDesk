export type UserRole = 'owner' | 'manager' | 'sales' | 'staff'
export type StaffSpecialty = 'tailor' | 'dry_clean' | 'both' | 'rider' | 'other'
export type MeasurementUnit = 'in' | 'cm'

export interface Profile {
  id: string
  full_name: string
  email: string | null
  phone: string | null
  role: UserRole
  staff_specialty: StaffSpecialty | null
  is_active: boolean
  preferred_locale: string
  is_demo: boolean
  created_at: string
  updated_at: string
}

export interface ShopSettings {
  id: number
  app_name: string
  shop_name: string
  logo_url: string | null
  address: string
  phone: string
  email: string
  gstin: string
  state_code: string
  state_name: string
  currency: 'INR'
  default_unit: MeasurementUnit
  date_format: 'DD-MM-YYYY'
  prices_include_gst: boolean
  invoice_prefix: string
  order_prefix: string
  po_prefix: string
  grn_prefix: string
  receipt_prefix: string
  tag_prefix: string
  block_delivery_on_dues: boolean
  allow_sales_refund: boolean
  thermal_footer: string
  a4_terms: string
  updated_by: string | null
  updated_at: string
}

export interface TaxRate {
  id: string
  name: string
  rate_bps: number
  hsn_default: string
  description: string
  is_active: boolean
  is_demo: boolean
  created_at: string
  updated_at: string
}

export interface AuditLog {
  id: number
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string
  payload: Record<string, unknown>
  created_at: string
}

export interface BackupLog {
  id: string
  triggered_by: string | null
  format: 'json' | 'csv' | 'sql'
  file_name: string
  size_bytes: number
  row_counts: Record<string, number>
  status: 'completed' | 'failed'
  created_at: string
}

export const INDIAN_STATES: ReadonlyArray<{ code: string; name: string }> = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
]
