import { describe, expect, it } from 'vitest'
import { productCreateSchema, stockMovementSchema, supplierSchema } from '@/lib/inventoryValidation'

describe('inventory validation schemas', () => {
  it('accepts decimal fabric opening stock and rejects negative', () => {
    const base = {
      name: 'Pure Linen',
      category_id: '00000000-0000-0000-0000-000000000001',
      brand_id: '',
      product_type: 'fabric' as const,
      unit: 'metre' as const,
      hsn_code: '5208',
      description: '',
      sku: 'LIN-001',
      barcode: '',
      size: '58 in',
      colour: 'Navy',
      sell_price_rupees: 1200,
      cost_rupees: 750,
      reorder_level: 10,
      opening_qty: 12.75,
    }
    expect(productCreateSchema.safeParse(base).success).toBe(true)
    expect(productCreateSchema.safeParse({ ...base, opening_qty: -2 }).success).toBe(false)
  })

  it('rejects zero qty delta and missing reason for stock movements', () => {
    expect(
      stockMovementSchema.safeParse({
        variant_id: '00000000-0000-0000-0000-000000000001',
        movement_type: 'damage',
        qty_delta: 0,
        reason: 'Tear',
      }).success,
    ).toBe(false)
    expect(
      stockMovementSchema.safeParse({
        variant_id: '00000000-0000-0000-0000-000000000001',
        movement_type: 'used_in_stitching',
        qty_delta: -2.25,
        reason: 'Used for Kurta TAG-0012',
      }).success,
    ).toBe(true)
  })

  it('validates supplier GSTIN format when provided', () => {
    const base = {
      name: 'Shree Mills',
      contact_person: 'Amit',
      phone: '9820011223',
      email: '',
      gstin: 'BAD',
      address: '',
      notes: '',
    }
    expect(supplierSchema.safeParse(base).success).toBe(false)
    expect(supplierSchema.safeParse({ ...base, gstin: '27AABCS1234F1Z5' }).success).toBe(true)
    expect(supplierSchema.safeParse({ ...base, gstin: '' }).success).toBe(true)
  })
})
