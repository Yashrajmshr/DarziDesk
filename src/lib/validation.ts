import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
})

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,15}$/, 'Enter a valid phone number')
    .or(z.literal('')),
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

export const shopSettingsSchema = z.object({
  app_name: z.string().trim().min(2, 'App name is required').max(40),
  shop_name: z.string().trim().min(1, 'Shop name is required').max(80),
  address: z.string().max(400),
  phone: z.string().max(30),
  email: z.string().trim().email('Invalid email').or(z.literal('')),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9A-Z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .or(z.literal('')),
  state_code: z.string().regex(/^[0-9]{2}$/, 'Select a valid state'),
  state_name: z.string().min(2),
  default_unit: z.enum(['in', 'cm']),
  prices_include_gst: z.boolean(),
  invoice_prefix: z.string().trim().toUpperCase().min(1).max(10).regex(/^[A-Z0-9]+$/, 'Letters/numbers only'),
  order_prefix: z.string().trim().toUpperCase().min(1).max(10).regex(/^[A-Z0-9]+$/, 'Letters/numbers only'),
  po_prefix: z.string().trim().toUpperCase().min(1).max(10).regex(/^[A-Z0-9]+$/, 'Letters/numbers only'),
  grn_prefix: z.string().trim().toUpperCase().min(1).max(10).regex(/^[A-Z0-9]+$/, 'Letters/numbers only'),
  receipt_prefix: z.string().trim().toUpperCase().min(1).max(10).regex(/^[A-Z0-9]+$/, 'Letters/numbers only'),
  tag_prefix: z.string().trim().toUpperCase().min(1).max(10).regex(/^[A-Z0-9]+$/, 'Letters/numbers only'),
  block_delivery_on_dues: z.boolean(),
  allow_sales_refund: z.boolean(),
  thermal_footer: z.string().max(240),
  a4_terms: z.string().max(1000),
})

export const taxRateSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(50),
  rate_percent: z
    .number()
    .finite()
    .min(0, 'Must be 0% or higher')
    .max(50, 'Cannot exceed 50%'),
  hsn_default: z.string().trim().max(16),
  description: z.string().trim().max(200),
  is_active: z.boolean(),
})

export const userRoleSchema = z.object({
  full_name: z.string().trim().min(2, 'Name is required').max(80),
  role: z.enum(['owner', 'manager', 'sales', 'staff']),
  staff_specialty: z.enum(['tailor', 'dry_clean', 'both', 'rider', 'other']).nullable(),
  is_active: z.boolean(),
})

export type LoginInput = z.infer<typeof loginSchema>
export type SignupInput = z.infer<typeof signupSchema>
export type ShopSettingsInput = z.infer<typeof shopSettingsSchema>
export type TaxRateInput = z.infer<typeof taxRateSchema>
export type UserRoleInput = z.infer<typeof userRoleSchema>
