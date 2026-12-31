export type OrderType = 'stitching' | 'alteration' | 'dry_clean'
export type SpecialJobState = 'none' | 'on_hold' | 'cancelled' | 'rework'
export type JobPriority = 'normal' | 'urgent'

export interface WorkflowStage {
  id: string
  order_type: OrderType
  name: string
  code: string
  color_hex: string
  sort_order: number
  is_terminal: boolean
  is_active: boolean
}

export interface ServiceOrder {
  id: string
  order_no: string
  customer_id: string
  customer_name_snapshot: string
  invoice_id: string | null
  status: 'active' | 'completed' | 'cancelled'
  notes: string
  is_demo: boolean
  created_at: string
}

export interface ServiceJob {
  id: string
  order_id: string
  tag_number: string
  qr_token: string
  order_type: OrderType
  gender_category?: 'gents' | 'ladies' | 'unisex'
  garment_name: string
  member_id: string | null
  measurement_set_id: string | null
  current_stage_id: string
  special_state: SpecialJobState
  rework_reason: string
  priority: JobPriority
  trial_date: string | null
  due_date: string
  delivered_at: string | null
  assigned_staff_id: string | null
  notes: string
  is_demo: boolean
  created_at: string
  updated_at: string
}

export interface JobIntakeCondition {
  id: string
  job_id: string
  stains: string
  tears: string
  missing_buttons: string
  other_notes: string
  signature_storage_path: string
  signature_url: string
  signed_at: string | null
}

export interface JobPhoto {
  id: string
  job_id: string
  kind: 'intake' | 'progress' | 'reference' | 'issue' | 'done'
  storage_path: string
  public_url: string
  caption: string
  created_at: string
}

export interface JobEvent {
  id: number
  job_id: string
  event_type: string
  from_stage_id: string | null
  to_stage_id: string | null
  reason: string
  note: string
  actor_id: string | null
  actor_name: string
  created_at: string
}

export interface AssignableStaff {
  id: string
  full_name: string
  role: string
  staff_specialty: string | null
}

export interface Vendor {
  id: string
  name: string
  service_type: 'dry_clean' | 'embroidery' | 'dyeing' | 'other'
  phone: string
  address: string
  notes: string
  is_active: boolean
  is_demo: boolean
}

export interface VendorDispatch {
  id: string
  job_id: string
  vendor_id: string
  work_description: string
  sent_date: string
  due_date: string | null
  returned_date: string | null
  status: 'sent' | 'returned' | 'cancelled'
  notes: string
  cost_paise?: number | null
}

export interface EnrichedJob extends ServiceJob {
  order_no: string
  customer_id: string
  customer_name: string
  stage_name: string
  stage_color: string
  stage_order: number
  is_terminal: boolean
  assigned_staff_name: string
  is_overdue: boolean
  unit_price_paise: number | null // null for Staff role
}
