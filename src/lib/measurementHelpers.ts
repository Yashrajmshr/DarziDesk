import { z } from 'zod'
import type { MeasurementField } from './customerTypes'
import type { MeasurementUnit } from './types'
import { formatMeasurement } from './units'

export const customerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required').max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,15}$/, 'Enter a valid unique phone number'),
  alt_phone: z.string().trim().max(20),
  email: z.string().trim().email('Invalid email').or(z.literal('')),
  address: z.string().max(400),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9A-Z]{15}$/, 'GSTIN must be 15 characters')
    .or(z.literal('')),
  notes: z.string().max(600),
  dob: z.string().optional(),
  whatsapp_opt_in: z.boolean(),
  sms_opt_in: z.boolean(),
  promo_opt_out: z.boolean(),
})

export const memberSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  relation: z.string().trim().min(1, 'Relation is required').max(40),
  gender: z.string().trim().max(20),
  notes: z.string().max(300),
})

export type CustomerInput = z.infer<typeof customerSchema>
export type MemberInput = z.infer<typeof memberSchema>

export interface MeasurementWarning {
  kind: 'out_of_range' | 'large_delta'
  message: string
}

/**
 * Checks a single measurement (in canonical inches) against the field's normal
 * range and against the previous saved version's value.
 */
export function evaluateMeasurementWarnings(params: {
  field: MeasurementField
  valueIn: number
  previousValueIn: number | null
  displayUnit: MeasurementUnit
}): MeasurementWarning[] {
  const { field, valueIn, previousValueIn, displayUnit } = params
  const warnings: MeasurementWarning[] = []
  if (!Number.isFinite(valueIn) || valueIn <= 0) return warnings

  if (field.normal_min_in !== null && valueIn < Number(field.normal_min_in)) {
    warnings.push({
      kind: 'out_of_range',
      message: `Below normal range (min ${formatMeasurement(Number(field.normal_min_in), displayUnit)})`,
    })
  } else if (field.normal_max_in !== null && valueIn > Number(field.normal_max_in)) {
    warnings.push({
      kind: 'out_of_range',
      message: `Above normal range (max ${formatMeasurement(Number(field.normal_max_in), displayUnit)})`,
    })
  }

  if (previousValueIn !== null && Number.isFinite(previousValueIn)) {
    const deltaIn = Math.abs(valueIn - previousValueIn)
    const maxDelta = Number(field.max_delta_warn_in || 2)
    if (deltaIn > maxDelta) {
      const sign = valueIn > previousValueIn ? '+' : '-'
      warnings.push({
        kind: 'large_delta',
        message: `${sign}${formatMeasurement(deltaIn, displayUnit)} from last version (${formatMeasurement(previousValueIn, displayUnit)})`,
      })
    }
  }

  return warnings
}

export function formatDelta(currentIn: number, previousIn: number, unit: MeasurementUnit): string {
  const diff = currentIn - previousIn
  if (Math.abs(diff) < 0.01) return '0'
  const sign = diff > 0 ? '+' : '−'
  return `${sign}${formatMeasurement(Math.abs(diff), unit)}`
}
