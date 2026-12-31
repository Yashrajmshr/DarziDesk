import type { MeasurementTemplate } from './customerTypes'
import type { OrderType } from './orderTypes'
import { todayISO } from './dates'

export type IntakeGender = 'gents' | 'ladies'
export type CustomerType = 'new' | 'returning' | 'regular'

export interface GarmentPreset {
  name: string
  templateSlug?: string
}

export interface LookupLastMeasurement {
  measurement_set_id: string
  template_id: string
  version_no: number
  fit_preference: 'slim' | 'regular' | 'loose'
  style_options: Record<string, string>
  notes: string
  created_at: string
  values_in: Record<string, number>
}

export interface CustomerLookupResult {
  found: boolean
  customer_id?: string
  name?: string
  phone?: string
  order_count: number
  customer_type: CustomerType
  last_measurements: LookupLastMeasurement[]
}

export interface QuickIntakeSubmitResult {
  order_id: string
  order_no: string
  job_id: string
  tag_number: string
  qr_token: string
  customer_id: string
  customer_name: string
  customer_type: CustomerType
  order_count: number
  measurement_set_id: string | null
  measurement_version_no: number | null
  order_type: OrderType
  gender_category: IntakeGender
  garment_name: string
  due_date: string
}

export const CUSTOMER_TYPE_META: Record<
  CustomerType,
  { label: string; hint: string; variant: 'secondary' | 'warning' | 'success' }
> = {
  new: {
    label: 'New Customer',
    hint: 'First order from this number',
    variant: 'secondary',
  },
  returning: {
    label: 'Returning Customer',
    hint: 'Repeat customer (1–2 prior orders)',
    variant: 'warning',
  },
  regular: {
    label: 'Regular Customer',
    hint: 'Loyal customer (3+ prior orders)',
    variant: 'success',
  },
}

export const GARMENT_PRESETS: Record<IntakeGender, Record<OrderType, GarmentPreset[]>> = {
  gents: {
    stitching: [
      { name: 'Shirt', templateSlug: 'shirt' },
      { name: 'Trouser', templateSlug: 'trouser' },
      { name: 'Suit / Blazer', templateSlug: 'suit-blazer' },
      { name: 'Kurta', templateSlug: 'kurta' },
      { name: 'Sherwani', templateSlug: 'sherwani' },
      { name: 'Kurta Pajama', templateSlug: 'kurta' },
      { name: 'Nehru Jacket / Waistcoat', templateSlug: 'suit-blazer' },
      { name: 'Pathani Suit', templateSlug: 'kurta' },
    ],
    alteration: [
      { name: 'Shirt Alteration', templateSlug: 'shirt' },
      { name: 'Trouser / Jeans Hem', templateSlug: 'trouser' },
      { name: 'Coat / Blazer Fitting', templateSlug: 'suit-blazer' },
      { name: 'Kurta Fitting', templateSlug: 'kurta' },
      { name: 'Sherwani Fitting', templateSlug: 'sherwani' },
      { name: 'Waist Adjust', templateSlug: 'trouser' },
    ],
    dry_clean: [
      { name: 'Shirt' },
      { name: 'Trouser / Pant' },
      { name: '2-Piece Suit' },
      { name: '3-Piece Suit' },
      { name: 'Blazer / Coat' },
      { name: 'Kurta Pajama' },
      { name: 'Sherwani' },
      { name: 'Jacket / Sweater' },
    ],
  },
  ladies: {
    stitching: [
      { name: 'Blouse', templateSlug: 'blouse' },
      { name: 'Salwar', templateSlug: 'salwar' },
      { name: 'Lehenga', templateSlug: 'lehenga' },
      { name: 'Salwar Kameez / Suit', templateSlug: 'salwar' },
      { name: 'Kurti / Top', templateSlug: 'blouse' },
      { name: 'Anarkali / Gown', templateSlug: 'lehenga' },
      { name: 'Palazzo / Pant', templateSlug: 'salwar' },
      { name: 'Petticoat', templateSlug: 'salwar' },
    ],
    alteration: [
      { name: 'Blouse Fitting', templateSlug: 'blouse' },
      { name: 'Kurti / Dress Fitting', templateSlug: 'blouse' },
      { name: 'Salwar / Palazzo Hem', templateSlug: 'salwar' },
      { name: 'Lehenga Waist / Length', templateSlug: 'lehenga' },
      { name: 'Saree Fall & Pico' },
      { name: 'Gown Fitting', templateSlug: 'lehenga' },
    ],
    dry_clean: [
      { name: 'Silk Saree' },
      { name: 'Designer Saree' },
      { name: 'Lehenga Set' },
      { name: 'Salwar Suit' },
      { name: 'Blouse' },
      { name: 'Kurti / Tunic' },
      { name: 'Dupatta / Shawl' },
      { name: 'Gown / Dress' },
    ],
  },
}

export function normalizePhoneDigits(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2)
  }
  return digits
}

export function classifyCustomerType(orderCount: number): CustomerType {
  if (orderCount >= 3) return 'regular'
  if (orderCount >= 1) return 'returning'
  return 'new'
}

export function filterTemplatesByGender(
  templates: MeasurementTemplate[],
  gender: IntakeGender,
): MeasurementTemplate[] {
  const matching = templates.filter(
    (t) => t.gender_category === gender || t.gender_category === 'unisex',
  )
  return matching.length > 0 ? matching : templates
}

export function defaultDueDateISO(orderType: OrderType, baseISO?: string): string {
  const base = baseISO ?? todayISO()
  const [y, m, d] = base.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  const addDays = orderType === 'stitching' ? 5 : 2
  dt.setUTCDate(dt.getUTCDate() + addDays)
  const yy = dt.getUTCFullYear()
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(dt.getUTCDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}
