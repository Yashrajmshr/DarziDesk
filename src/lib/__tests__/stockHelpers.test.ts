import { describe, expect, it } from 'vitest'
import {
  calculateLedgerBalance,
  formatQty,
  isLowStock,
  normalizeMovementDelta,
} from '@/lib/stockHelpers'

describe('stock ledger helpers', () => {
  it('formats decimal fabric metres cleanly and strips trailing zeros', () => {
    expect(formatQty(2.75, 'metre')).toBe('2.75 m')
    expect(formatQty(10, 'metre')).toBe('10 m')
    expect(formatQty(1.125, 'metre')).toBe('1.125 m')
    expect(formatQty(14, 'piece')).toBe('14 pcs')
  })

  it('computes stock balance strictly by folding ledger deltas', () => {
    expect(calculateLedgerBalance([12.5, 7.25, -2.125, -0.625])).toBe(17)
    expect(calculateLedgerBalance([10, -3, -7])).toBe(0)
  })

  it('detects low stock against reorder level', () => {
    expect(isLowStock(3, 5)).toBe(true)
    expect(isLowStock(5, 5)).toBe(true)
    expect(isLowStock(6, 5)).toBe(false)
    expect(isLowStock(0, 0)).toBe(false)
  })

  it('enforces movement direction signs', () => {
    expect(normalizeMovementDelta('damage', 2)).toBe(-2)
    expect(normalizeMovementDelta('used_in_stitching', 2.5)).toBe(-2.5)
    expect(normalizeMovementDelta('purchase_return', 4)).toBe(-4)
    expect(normalizeMovementDelta('opening', -10)).toBe(10)
    expect(normalizeMovementDelta('sale_return', -1)).toBe(1)
    expect(normalizeMovementDelta('adjustment', -3)).toBe(-3)
    expect(normalizeMovementDelta('adjustment', 3)).toBe(3)
  })
})
