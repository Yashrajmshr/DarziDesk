export type ProductType = 'ready_made' | 'fabric' | 'accessory'
export type ItemKind = 'garment' | 'fabric' | 'accessory' | 'service'
export type StockUnit = 'piece' | 'metre' | 'set' | 'box' | 'roll' | 'pair'
export type MovementType =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'sale_return'
  | 'purchase_return'
  | 'damage'
  | 'adjustment'
  | 'used_in_stitching'
  | 'count_variance'
  | 'transfer_in'
  | 'transfer_out'

export interface Category {
  id: string
  name: string
  item_kind: ItemKind
  tax_rate_id: string | null
  hsn_sac: string
  low_stock_threshold: number
  is_active: boolean
  is_demo: boolean
}

export interface Brand {
  id: string
  name: string
  is_active: boolean
  is_demo: boolean
}

export interface Product {
  id: string
  name: string
  category_id: string
  brand_id: string | null
  product_type: ProductType
  unit: StockUnit
  hsn_code: string
  description: string
  is_active: boolean
  is_demo: boolean
  created_at: string
  updated_at: string
}

export interface ProductVariant {
  id: string
  product_id: string
  sku: string
  barcode: string | null
  size: string
  colour: string
  variant_label: string
  sell_price_paise: number
  mrp_paise: number | null
  reorder_level: number
  tax_override_id: string | null
  is_active: boolean
  is_demo: boolean
  created_at: string
  updated_at: string
}

export interface VariantCost {
  variant_id: string
  cost_paise: number
  last_purchase_paise: number | null
  updated_at: string
}

export interface ProductPhoto {
  id: string
  product_id: string
  variant_id: string | null
  storage_path: string
  public_url: string
  sort_order: number
}

export interface StockLevelRow {
  variant_id: string
  product_id: string
  on_hand_qty: number
  last_movement_at: string | null
}

export interface StockLedgerEntry {
  id: number
  variant_id: string
  movement_type: MovementType
  qty_delta: number
  reference_type: string
  reference_id: string | null
  reference_no: string
  reason: string
  created_by: string | null
  is_demo: boolean
  created_at: string
}

export interface Supplier {
  id: string
  name: string
  contact_person: string
  phone: string
  email: string
  gstin: string
  address: string
  notes: string
  is_active: boolean
  is_demo: boolean
  created_at: string
}

export interface PurchaseOrder {
  id: string
  po_no: string
  supplier_id: string
  order_date: string
  expected_date: string | null
  status: 'draft' | 'sent' | 'partial' | 'received' | 'cancelled'
  notes: string
  is_demo: boolean
  created_at: string
}

export interface PurchaseOrderItem {
  id: string
  po_id: string
  variant_id: string
  ordered_qty: number
  received_qty: number
}

export interface GoodsReceipt {
  id: string
  grn_no: string
  po_id: string | null
  supplier_id: string
  supplier_invoice_no: string
  received_date: string
  notes: string
  is_demo: boolean
  created_at: string
}

export interface StockCount {
  id: string
  count_no: string
  count_date: string
  status: 'draft' | 'posted' | 'cancelled'
  notes: string
  posted_at: string | null
  is_demo: boolean
  created_at: string
}

export interface EnrichedVariant extends ProductVariant {
  product_name: string
  product_type: ProductType
  unit: StockUnit
  hsn_code: string
  category_name: string
  brand_name: string
  tax_rate_bps: number
  on_hand_qty: number
  cost_paise: number | null // null for Sales/Staff
  photo_url: string | null
}
