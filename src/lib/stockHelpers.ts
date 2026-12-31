import type { MovementType, StockUnit } from './inventoryTypes'

export const PRODUCT_TYPE_LABELS = {
  ready_made: 'Ready-made',
  fabric: 'Fabric',
  accessory: 'Accessory',
} as const

export const UNIT_LABELS: Record<StockUnit, string> = {
  piece: 'pcs',
  metre: 'm',
  set: 'set',
  box: 'box',
  roll: 'roll',
  pair: 'pair',
}

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  opening: 'Opening Stock',
  purchase: 'Purchase (GRN)',
  sale: 'Sale',
  sale_return: 'Sale Return',
  purchase_return: 'Purchase Return',
  damage: 'Damage / Loss',
  adjustment: 'Adjustment',
  used_in_stitching: 'Used in Stitching',
  count_variance: 'Stock Count Variance',
  transfer_in: 'Transfer In',
  transfer_out: 'Transfer Out',
}

export function formatQty(qty: number, unit: StockUnit): string {
  const num = Number(qty)
  if (!Number.isFinite(num)) return `0 ${UNIT_LABELS[unit]}`
  if (unit === 'metre') {
    const fixed = num.toFixed(3).replace(/\.?0+$/, '')
    return `${fixed} m`
  }
  const fixed = Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '')
  return `${fixed} ${UNIT_LABELS[unit]}`
}

export function isLowStock(onHandQty: number, reorderLevel: number): boolean {
  return reorderLevel > 0 && Number(onHandQty) <= Number(reorderLevel)
}

export function calculateLedgerBalance(deltas: number[]): number {
  const sum = deltas.reduce((acc, d) => acc + Number(d || 0), 0)
  return Math.round(sum * 1000) / 1000
}

export function getMovementBadgeVariant(type: MovementType): 'success' | 'destructive' | 'warning' | 'secondary' | 'default' {
  switch (type) {
    case 'opening':
    case 'purchase':
    case 'sale_return':
    case 'transfer_in':
      return 'success'
    case 'sale':
    case 'damage':
    case 'purchase_return':
    case 'used_in_stitching':
    case 'transfer_out':
      return 'destructive'
    case 'count_variance':
    case 'adjustment':
      return 'warning'
  }
}

/** Ensures outward movements carry a negative sign and inward movements positive. */
export function normalizeMovementDelta(type: MovementType, rawQty: number): number {
  const abs = Math.abs(rawQty)
  if (type === 'damage' || type === 'purchase_return' || type === 'used_in_stitching' || type === 'sale' || type === 'transfer_out') {
    return -abs
  }
  if (type === 'opening' || type === 'purchase' || type === 'sale_return' || type === 'transfer_in') {
    return abs
  }
  // adjustment & count_variance respect user's signed input
  return rawQty
}
