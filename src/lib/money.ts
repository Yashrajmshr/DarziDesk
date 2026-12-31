/**
 * Money helpers for DarziDesk.
 * All currency values are stored as integer PAISE (1 INR = 100 paise).
 * Tax rates are stored as integer basis points (500 bps = 5.00%, 1200 bps = 12.00%).
 */

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

export function formatPaise(paise: number, options?: { trimZeroDecimals?: boolean }): string {
  if (!Number.isFinite(paise)) return '₹0.00'
  const rupees = Math.round(paise) / 100
  return options?.trimZeroDecimals ? inrCompactFormatter.format(rupees) : inrFormatter.format(rupees)
}

export function rupeesToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? Number.parseFloat(rupees.trim()) : rupees
  if (!Number.isFinite(num)) return 0
  return Math.round(num * 100)
}

export function paiseToRupeesString(paise: number): string {
  return (Math.round(paise) / 100).toFixed(2)
}

export function formatTaxBps(rateBps: number): string {
  const pct = rateBps / 100
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`
}

export function percentToBps(percent: number): number {
  return Math.round(percent * 100)
}

export interface GstSplitResult {
  taxablePaise: number
  taxTotalPaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  lineTotalPaise: number
}

/**
 * Calculates GST split strictly in integer paise.
 * When `isInterstate` is false, tax splits evenly into CGST + SGST with any
 * odd 1-paisa remainder assigned deterministically to SGST so cgst + sgst === taxTotal.
 */
export function calculateGstLine(params: {
  amountPaise: number
  discountPaise?: number
  rateBps: number
  pricesIncludeGst: boolean
  isInterstate: boolean
}): GstSplitResult {
  const gross = Math.max(0, Math.round(params.amountPaise))
  const discount = Math.min(gross, Math.max(0, Math.round(params.discountPaise ?? 0)))
  const net = gross - discount
  const rateBps = Math.max(0, Math.round(params.rateBps))

  let taxablePaise: number
  let taxTotalPaise: number
  let lineTotalPaise: number

  if (rateBps === 0) {
    return {
      taxablePaise: net,
      taxTotalPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      lineTotalPaise: net,
    }
  }

  if (params.pricesIncludeGst) {
    taxablePaise = Math.round((net * 10000) / (10000 + rateBps))
    taxTotalPaise = net - taxablePaise
    lineTotalPaise = net
  } else {
    taxablePaise = net
    taxTotalPaise = Math.round((net * rateBps) / 10000)
    lineTotalPaise = taxablePaise + taxTotalPaise
  }

  if (params.isInterstate) {
    return {
      taxablePaise,
      taxTotalPaise,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: taxTotalPaise,
      lineTotalPaise,
    }
  }

  const cgstPaise = Math.floor(taxTotalPaise / 2)
  const sgstPaise = taxTotalPaise - cgstPaise

  return {
    taxablePaise,
    taxTotalPaise,
    cgstPaise,
    sgstPaise,
    igstPaise: 0,
    lineTotalPaise,
  }
}
