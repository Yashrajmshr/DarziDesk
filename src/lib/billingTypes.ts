export type DocType = 'tax_invoice' | 'estimate' | 'credit_note' | 'exchange_note'
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank' | 'loyalty'

export interface Invoice {
  id: string
  invoice_no: string
  doc_type: DocType
  customer_id: string | null
  customer_name_snapshot: string
  customer_phone_snapshot: string
  customer_gstin_snapshot: string
  parent_invoice_id: string | null
  invoice_date: string
  place_of_supply_code: string
  is_interstate: boolean
  prices_include_gst: boolean
  subtotal_paise: number
  discount_paise: number
  taxable_paise: number
  cgst_paise: number
  sgst_paise: number
  igst_paise: number
  round_off_paise: number
  total_paise: number
  status: 'draft' | 'final' | 'cancelled' | 'refunded' | 'partial_refund'
  notes: string
  is_demo: boolean
  created_at: string
}

export interface InvoiceItem {
  id: string
  invoice_id: string
  line_type: 'retail' | 'service_job'
  variant_id: string | null
  job_id: string | null
  description: string
  hsn_sac: string
  qty: number
  unit: string
  unit_price_paise: number
  discount_paise: number
  taxable_paise: number
  tax_rate_bps: number
  cgst_paise: number
  sgst_paise: number
  igst_paise: number
  line_total_paise: number
}

export interface Payment {
  id: string
  receipt_no: string
  invoice_id: string
  customer_id: string | null
  direction: 'in' | 'out'
  method: PaymentMethod
  amount_paise: number
  reference_no: string
  confirmed: boolean
  notes: string
  paid_at: string
}

export interface InvoiceBalance {
  invoice_id: string
  invoice_no: string
  total_paise: number
  received_paise: number
  refunded_paise: number
  net_paid_paise: number
  balance_paise: number
}

export interface CartLine {
  uid: string
  line_type: 'retail' | 'service_job'
  variant_id?: string
  job_id?: string
  description: string
  hsn_sac: string
  qty: number
  unit: string
  unit_price_paise: number
  discount_paise: number
  tax_rate_bps: number
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank: 'Bank Transfer',
  loyalty: 'Loyalty',
}
