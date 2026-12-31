import { describe, expect, it } from 'vitest'
import { evaluateMeasurementWarnings, formatDelta } from '@/lib/measurementHelpers'
import type { MeasurementField } from '@/lib/customerTypes'

const chestField: MeasurementField = {
  id: 'f-chest',
  template_id: 't-shirt',
  field_key: 'chest',
  label: 'Chest',
  body_region_key: 'chest',
  normal_min_in: 30,
  normal_max_in: 56,
  max_delta_warn_in: 2.5,
  is_required: true,
  sort_order: 2,
}

describe('measurement outlier & comparison helpers', () => {
  it('flags out-of-range values below min or above max', () => {
    const low = evaluateMeasurementWarnings({ field: chestField, valueIn: 24, previousValueIn: null, displayUnit: 'in' })
    expect(low.some((w) => w.kind === 'out_of_range')).toBe(true)

    const high = evaluateMeasurementWarnings({ field: chestField, valueIn: 62, previousValueIn: null, displayUnit: 'in' })
    expect(high.some((w) => w.kind === 'out_of_range')).toBe(true)
  })

  it('flags large jump from previous saved version', () => {
    const jump = evaluateMeasurementWarnings({ field: chestField, valueIn: 44, previousValueIn: 40, displayUnit: 'in' })
    expect(jump.some((w) => w.kind === 'large_delta')).toBe(true)

    const normal = evaluateMeasurementWarnings({ field: chestField, valueIn: 41.5, previousValueIn: 40, displayUnit: 'in' })
    expect(normal).toHaveLength(0)
  })

  it('formats version comparison deltas in active unit', () => {
    expect(formatDelta(41.5, 40, 'in')).toBe('+1.5 in')
    expect(formatDelta(39, 40, 'in')).toBe('−1 in')
    expect(formatDelta(40, 40, 'cm')).toBe('0')
  })
})
