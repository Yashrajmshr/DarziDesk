export type LocationType = 'showroom' | 'workshop'

export interface ShopLocation {
  id: string
  name: string
  code: string
  type: LocationType
  address: string
  phone: string
  gstin: string
  state_code: string
  invoice_prefix: string
  order_prefix: string
  tag_prefix: string
  po_prefix: string
  printer_defaults: {
    invoice?: string
    slip?: string
    label?: string
  }
  is_default: boolean
  is_active: boolean
  is_demo: boolean
}

export interface UserLocation {
  user_id: string
  location_id: string
  is_primary: boolean
}

export type TransferStatus =
  | 'requested'
  | 'in_transit'
  | 'received'
  | 'received_with_mismatch'
  | 'cancelled'

export interface StockTransfer {
  id: string
  transfer_no: string
  from_location_id: string
  to_location_id: string
  status: TransferStatus
  notes: string
  requested_by: string | null
  sent_by: string | null
  received_by: string | null
  sent_at: string | null
  received_at: string | null
  is_demo: boolean
  created_at: string
}

export interface StockTransferItem {
  id: string
  transfer_id: string
  variant_id: string
  requested_qty: number
  sent_qty: number
  received_qty: number
  mismatch_qty: number
  mismatch_reason: string
}
