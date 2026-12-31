import { describe, expect, it } from 'vitest'
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from '@/lib/dates'

describe('date formatting (DD-MM-YYYY)', () => {
  it('formats pure YYYY-MM-DD strings without timezone shift', () => {
    expect(formatDateDDMMYYYY('2026-12-30')).toBe('30-12-2026')
    expect(formatDateDDMMYYYY('2026-01-05')).toBe('05-01-2026')
  })

  it('formats UTC ISO timestamps in Asia/Kolkata timezone', () => {
    // 2026-12-30T20:00:00Z is 2026-12-31 01:30 AM IST
    expect(formatDateDDMMYYYY('2026-12-30T20:00:00Z')).toBe('31-12-2026')
    expect(formatDateTimeDDMMYYYY('2026-12-30T10:30:00Z')).toContain('30-12-2026')
  })

  it('returns em-dash for empty or invalid dates', () => {
    expect(formatDateDDMMYYYY(null)).toBe('—')
    expect(formatDateDDMMYYYY('')).toBe('—')
    expect(formatDateDDMMYYYY('not-a-date')).toBe('—')
  })
})
