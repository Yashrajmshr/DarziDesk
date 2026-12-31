import { describe, expect, it } from 'vitest'
import { loginSchema, shopSettingsSchema, taxRateSchema } from '@/lib/validation'

describe('Zod validation schemas', () => {
  it('validates login credentials', () => {
    expect(loginSchema.safeParse({ email: 'bad', password: '123' }).success).toBe(false)
    expect(loginSchema.safeParse({ email: 'owner@shop.in', password: 'password123' }).success).toBe(true)
  })

  it('validates GSTIN format in shop settings', () => {
    const base = {
      app_name: 'DarziDesk',
      shop_name: 'Royal Tailors',
      address: '',
      phone: '',
      email: '',
      gstin: 'INVALID',
      state_code: '27',
      state_name: 'Maharashtra',
      default_unit: 'in' as const,
      prices_include_gst: true,
      invoice_prefix: 'INV',
      order_prefix: 'ORD',
      po_prefix: 'PO',
      grn_prefix: 'GRN',
      receipt_prefix: 'RCP',
      tag_prefix: 'TAG',
      block_delivery_on_dues: true,
      allow_sales_refund: false,
      thermal_footer: '',
      a4_terms: '',
    }
    expect(shopSettingsSchema.safeParse(base).success).toBe(false)
    expect(shopSettingsSchema.safeParse({ ...base, gstin: '27ABCDE1234F1Z5' }).success).toBe(true)
    expect(shopSettingsSchema.safeParse({ ...base, gstin: '' }).success).toBe(true)
  })

  it('enforces tax rate bounds (0% to 50%)', () => {
    expect(
      taxRateSchema.safeParse({ name: 'GST 5%', rate_percent: 5, hsn_default: '6205', description: '', is_active: true }).success,
    ).toBe(true)
    expect(
      taxRateSchema.safeParse({ name: 'Bad', rate_percent: 60, hsn_default: '', description: '', is_active: true }).success,
    ).toBe(false)
  })
})
