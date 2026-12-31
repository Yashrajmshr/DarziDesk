import { describe, expect, it } from 'vitest'
import {
  calculateGstLine,
  formatPaise,
  formatTaxBps,
  paiseToRupeesString,
  percentToBps,
  rupeesToPaise,
} from '@/lib/money'

describe('money helpers (integer paise)', () => {
  it('converts rupees to integer paise without floating point drift', () => {
    expect(rupeesToPaise(1250.5)).toBe(125050)
    expect(rupeesToPaise('19.99')).toBe(1999)
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30)
    expect(paiseToRupeesString(125050)).toBe('1250.50')
  })

  it('formats paise in Indian rupee style', () => {
    expect(formatPaise(12345678)).toBe('₹1,23,456.78')
    expect(formatPaise(50000, { trimZeroDecimals: true })).toBe('₹500')
  })

  it('converts GST percentages to basis points accurately', () => {
    expect(percentToBps(5)).toBe(500)
    expect(percentToBps(12)).toBe(1200)
    expect(percentToBps(0.25)).toBe(25)
    expect(formatTaxBps(1800)).toBe('18%')
    expect(formatTaxBps(250)).toBe('2.50%')
  })

  it('calculates GST-exclusive intrastate split (CGST + SGST)', () => {
    const res = calculateGstLine({
      amountPaise: 100000, // ₹1,000.00
      rateBps: 1200, // 12%
      pricesIncludeGst: false,
      isInterstate: false,
    })
    expect(res.taxablePaise).toBe(100000)
    expect(res.taxTotalPaise).toBe(12000)
    expect(res.cgstPaise).toBe(6000)
    expect(res.sgstPaise).toBe(6000)
    expect(res.igstPaise).toBe(0)
    expect(res.lineTotalPaise).toBe(112000)
  })

  it('calculates GST-inclusive intrastate split with odd-paisa conservation', () => {
    const res = calculateGstLine({
      amountPaise: 100001,
      rateBps: 500,
      pricesIncludeGst: true,
      isInterstate: false,
    })
    expect(res.cgstPaise + res.sgstPaise).toBe(res.taxTotalPaise)
    expect(res.taxablePaise + res.taxTotalPaise).toBe(res.lineTotalPaise)
    expect(res.lineTotalPaise).toBe(100001)
  })

  it('calculates GST interstate split (IGST)', () => {
    const res = calculateGstLine({
      amountPaise: 200000,
      discountPaise: 20000,
      rateBps: 1800,
      pricesIncludeGst: false,
      isInterstate: true,
    })
    expect(res.taxablePaise).toBe(180000)
    expect(res.igstPaise).toBe(32400)
    expect(res.cgstPaise).toBe(0)
    expect(res.sgstPaise).toBe(0)
    expect(res.lineTotalPaise).toBe(212400)
  })
})
