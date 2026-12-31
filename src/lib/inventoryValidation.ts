import { z } from 'zod'

const pgUuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Invalid ID')

export const categorySchema = z.object({
  name: z.string().trim().min(2, 'Category name is required').max(60),
  item_kind: z.enum(['garment', 'fabric', 'accessory', 'service']),
  tax_rate_id: pgUuid.or(z.literal('')),
  hsn_sac: z.string().trim().max(16),
  low_stock_threshold: z.number().finite().min(0, 'Must be 0 or more'),
})

export const productCreateSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(120),
  category_id: pgUuid,
  brand_id: pgUuid.or(z.literal('')),
  product_type: z.enum(['ready_made', 'fabric', 'accessory']),
  unit: z.enum(['piece', 'metre', 'set', 'box', 'roll', 'pair']),
  hsn_code: z.string().trim().max(16),
  description: z.string().max(600),
  sku: z.string().trim().min(2, 'SKU is required').max(40),
  barcode: z.string().trim().max(40),
  size: z.string().trim().max(30),
  colour: z.string().trim().max(30),
  sell_price_rupees: z.number().finite().min(0, 'Price must be 0 or more'),
  mrp_rupees: z.number().finite().min(0).optional(),
  cost_rupees: z.number().finite().min(0, 'Cost must be 0 or more'),
  reorder_level: z.number().finite().min(0, 'Reorder level must be 0 or more'),
  opening_qty: z.number().finite().min(0, 'Opening stock cannot be negative'),
})

export const variantSchema = z.object({
  sku: z.string().trim().min(2, 'SKU is required').max(40),
  barcode: z.string().trim().max(40),
  size: z.string().trim().max(30),
  colour: z.string().trim().max(30),
  sell_price_rupees: z.number().finite().min(0, 'Price must be 0 or more'),
  mrp_rupees: z.number().finite().min(0).optional(),
  cost_rupees: z.number().finite().min(0, 'Cost must be 0 or more'),
  reorder_level: z.number().finite().min(0, 'Reorder level must be 0 or more'),
  opening_qty: z.number().finite().min(0).optional(),
  is_active: z.boolean(),
})

export const stockMovementSchema = z.object({
  variant_id: pgUuid,
  movement_type: z.enum([
    'opening',
    'damage',
    'adjustment',
    'used_in_stitching',
    'purchase_return',
    'sale_return',
  ]),
  qty_delta: z
    .number()
    .finite()
    .refine((v) => v !== 0, 'Quantity change cannot be zero'),
  reason: z.string().trim().min(3, 'Enter a reason (at least 3 characters)').max(300),
})

export const supplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(120),
  contact_person: z.string().trim().max(80),
  phone: z.string().trim().max(30),
  email: z.string().trim().email('Invalid email').or(z.literal('')),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9A-Z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .or(z.literal('')),
  address: z.string().max(400),
  notes: z.string().max(500),
})

export type ProductCreateInput = z.infer<typeof productCreateSchema>
export type VariantInput = z.infer<typeof variantSchema>
export type StockMovementInput = z.infer<typeof stockMovementSchema>
export type SupplierInput = z.infer<typeof supplierSchema>
export type CategoryInput = z.infer<typeof categorySchema>
