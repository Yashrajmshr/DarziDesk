import { describe, expect, it } from 'vitest'
import { cmToInches, convertFromInches, convertToInches, formatMeasurement, inchesToCm } from '@/lib/units'

describe('measurement unit helpers (in <-> cm)', () => {
  it('converts inches to cm and back cleanly', () => {
    expect(inchesToCm(40)).toBe(101.6)
    expect(cmToInches(101.6)).toBe(40)
    expect(convertToInches(convertFromInches(38.5, 'cm'), 'cm')).toBeCloseTo(38.5, 1)
  })

  it('formats measurements cleanly with unit label', () => {
    expect(formatMeasurement(40, 'in')).toBe('40 in')
    expect(formatMeasurement(40, 'cm')).toBe('101.6 cm')
    expect(formatMeasurement(38.25, 'in')).toBe('38.25 in')
  })
})
