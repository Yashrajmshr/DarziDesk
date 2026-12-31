import { describe, expect, it } from 'vitest'
import {
  classifyCustomerType,
  defaultDueDateISO,
  filterTemplatesByGender,
  GARMENT_PRESETS,
  normalizePhoneDigits,
} from '../quickIntakeHelpers'
import type { MeasurementTemplate } from '../customerTypes'

const MOCK_TEMPLATES: MeasurementTemplate[] = [
  { id: '1', name: 'Shirt', slug: 'shirt', diagram_key: 'upper_male', gender_category: 'gents', style_options_schema: [], sort_order: 1, is_active: true, is_demo: false },
  { id: '2', name: 'Blouse', slug: 'blouse', diagram_key: 'upper_female', gender_category: 'ladies', style_options_schema: [], sort_order: 2, is_active: true, is_demo: false },
  { id: '3', name: 'Coat', slug: 'coat', diagram_key: 'full_male', gender_category: 'unisex', style_options_schema: [], sort_order: 3, is_active: true, is_demo: false },
]

describe('quickIntakeHelpers', () => {
  it('normalizes Indian mobile numbers consistently', () => {
    expect(normalizePhoneDigits('+91 98765-43210')).toBe('9876543210')
    expect(normalizePhoneDigits('919876543210')).toBe('9876543210')
    expect(normalizePhoneDigits('98765 43210')).toBe('9876543210')
  })

  it('classifies customer type from prior order count', () => {
    expect(classifyCustomerType(0)).toBe('new')
    expect(classifyCustomerType(1)).toBe('returning')
    expect(classifyCustomerType(2)).toBe('returning')
    expect(classifyCustomerType(3)).toBe('regular')
    expect(classifyCustomerType(10)).toBe('regular')
  })

  it('filters templates separately for gents and ladies (keeping unisex)', () => {
    expect(filterTemplatesByGender(MOCK_TEMPLATES, 'gents').map((t) => t.slug)).toEqual(['shirt', 'coat'])
    expect(filterTemplatesByGender(MOCK_TEMPLATES, 'ladies').map((t) => t.slug)).toEqual(['blouse', 'coat'])
  })

  it('provides distinct garment presets for gents and ladies across all services', () => {
    expect(GARMENT_PRESETS.gents.stitching.some((p) => p.name === 'Shirt')).toBe(true)
    expect(GARMENT_PRESETS.ladies.stitching.some((p) => p.name === 'Blouse')).toBe(true)
    expect(GARMENT_PRESETS.gents.dry_clean.length).toBeGreaterThan(0)
    expect(GARMENT_PRESETS.ladies.dry_clean.length).toBeGreaterThan(0)
  })

  it('computes default due dates cleanly', () => {
    expect(defaultDueDateISO('stitching', '2026-12-30')).toBe('2027-01-04')
    expect(defaultDueDateISO('dry_clean', '2026-12-30')).toBe('2027-01-01')
    expect(defaultDueDateISO('alteration', '2026-12-30')).toBe('2027-01-01')
  })
})
