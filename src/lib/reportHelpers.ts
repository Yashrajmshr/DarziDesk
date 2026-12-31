import * as XLSX from 'xlsx'
import type { Invoice, InvoiceItem } from './billingTypes'
import type { EnrichedVariant } from './inventoryTypes'
import type { EnrichedJob, OrderType } from './orderTypes'
import { ORDER_TYPE_LABELS } from './orderHelpers'
import { formatTaxBps } from './money'

export function exportRowsToExcel(
  sheetName: string,
  fileName: string,
  rows: Array<Record<string, string | number>>,
) {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.json_to_sheet(rows)
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31))
  XLSX.writeFile(wb, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`)
}

export interface GstSummaryRow {
  key: string
  tax_rate_bps: number
  hsn_sac: string
  taxable_paise: number
  cgst_paise: number
  sgst_paise: number
  igst_paise: number
  total_tax_paise: number
  gross_paise: number
  line_count: number
}

export function buildGstSummary(items: InvoiceItem[]): GstSummaryRow[] {
  const map = new Map<string, GstSummaryRow>()
  for (const it of items) {
    const hsn = it.hsn_sac || '—'
    const key = `${it.tax_rate_bps}:${hsn}`
    const existing = map.get(key) ?? {
      key,
      tax_rate_bps: it.tax_rate_bps,
      hsn_sac: hsn,
      taxable_paise: 0,
      cgst_paise: 0,
      sgst_paise: 0,
      igst_paise: 0,
      total_tax_paise: 0,
      gross_paise: 0,
      line_count: 0,
    }
    existing.taxable_paise += Number(it.taxable_paise)
    existing.cgst_paise += Number(it.cgst_paise)
    existing.sgst_paise += Number(it.sgst_paise)
    existing.igst_paise += Number(it.igst_paise)
    existing.total_tax_paise += Number(it.cgst_paise) + Number(it.sgst_paise) + Number(it.igst_paise)
    existing.gross_paise += Number(it.line_total_paise)
    existing.line_count += 1
    map.set(key, existing)
  }
  return Array.from(map.values()).sort((a, b) => a.tax_rate_bps - b.tax_rate_bps || a.hsn_sac.localeCompare(b.hsn_sac))
}

export interface ProfitSummary {
  revenue_paise: number
  cost_paise: number
  profit_paise: number
  margin_percent: number
}

export function computeProfitSummary(
  items: InvoiceItem[],
  costMap: Map<string, number>,
): ProfitSummary {
  let revenue = 0
  let cost = 0
  for (const it of items) {
    revenue += Number(it.taxable_paise)
    cost += Number(costMap.get(it.id) ?? 0)
  }
  const profit = revenue - cost
  const margin = revenue > 0 ? Math.round((profit / revenue) * 10000) / 100 : 0
  return {
    revenue_paise: revenue,
    cost_paise: cost,
    profit_paise: profit,
    margin_percent: margin,
  }
}

export interface StockValueRow {
  variant_id: string
  sku: string
  name: string
  category: string
  unit: string
  on_hand_qty: number
  cost_paise: number
  sell_paise: number
  cost_value_paise: number
  retail_value_paise: number
}

export function buildStockValueRows(variants: EnrichedVariant[]): StockValueRow[] {
  return variants
    .filter((v) => Number(v.on_hand_qty) > 0)
    .map((v) => {
      const qty = Number(v.on_hand_qty)
      const cost = Number(v.cost_paise ?? 0)
      const sell = Number(v.sell_price_paise)
      return {
        variant_id: v.id,
        sku: v.sku,
        name: `${v.product_name}${v.variant_label ? ` (${v.variant_label})` : ''}`,
        category: v.category_name,
        unit: v.unit,
        on_hand_qty: qty,
        cost_paise: cost,
        sell_paise: sell,
        cost_value_paise: Math.round(qty * cost),
        retail_value_paise: Math.round(qty * sell),
      }
    })
    .sort((a, b) => b.cost_value_paise - a.cost_value_paise)
}

export interface SlowMoverRow {
  variant_id: string
  sku: string
  name: string
  on_hand_qty: number
  unit: string
  sold_qty: number
}

export function buildSlowMovers(
  variants: EnrichedVariant[],
  soldItems: InvoiceItem[],
): SlowMoverRow[] {
  const soldByVariant = new Map<string, number>()
  for (const it of soldItems) {
    if (it.line_type === 'retail' && it.variant_id) {
      soldByVariant.set(it.variant_id, (soldByVariant.get(it.variant_id) ?? 0) + Number(it.qty))
    }
  }
  return variants
    .filter((v) => Number(v.on_hand_qty) > 0)
    .map((v) => ({
      variant_id: v.id,
      sku: v.sku,
      name: `${v.product_name}${v.variant_label ? ` (${v.variant_label})` : ''}`,
      on_hand_qty: Number(v.on_hand_qty),
      unit: v.unit,
      sold_qty: soldByVariant.get(v.id) ?? 0,
    }))
    .sort((a, b) => a.sold_qty - b.sold_qty || b.on_hand_qty - a.on_hand_qty)
}

export interface StaffWorkloadRow {
  staff_name: string
  active_count: number
  overdue_count: number
  completed_count: number
}

export function buildStaffWorkload(jobs: EnrichedJob[]): StaffWorkloadRow[] {
  const map = new Map<string, StaffWorkloadRow>()
  for (const j of jobs) {
    if (j.special_state === 'cancelled') continue
    const key = j.assigned_staff_name || 'Unassigned'
    const row = map.get(key) ?? { staff_name: key, active_count: 0, overdue_count: 0, completed_count: 0 }
    if (j.is_terminal) {
      row.completed_count += 1
    } else {
      row.active_count += 1
      if (j.is_overdue) row.overdue_count += 1
    }
    map.set(key, row)
  }
  return Array.from(map.values()).sort((a, b) => b.active_count - a.active_count)
}

export interface TurnaroundRow {
  order_type: OrderType
  label: string
  delivered_count: number
  avg_days: number
}

export function buildTurnaroundReport(jobs: EnrichedJob[]): TurnaroundRow[] {
  const types: OrderType[] = ['stitching', 'alteration', 'dry_clean']
  return types.map((t) => {
    const done = jobs.filter((j) => j.order_type === t && j.delivered_at)
    if (done.length === 0) {
      return { order_type: t, label: ORDER_TYPE_LABELS[t], delivered_count: 0, avg_days: 0 }
    }
    const totalDays = done.reduce((acc, j) => {
      const start = new Date(j.created_at).getTime()
      const end = new Date(j.delivered_at!).getTime()
      return acc + Math.max(0, (end - start) / (1000 * 60 * 60 * 24))
    }, 0)
    return {
      order_type: t,
      label: ORDER_TYPE_LABELS[t],
      delivered_count: done.length,
      avg_days: Math.round((totalDays / done.length) * 10) / 10,
    }
  })
}

export function formatSalesRowsForExcel(invoices: Invoice[]) {
  return invoices.map((i) => ({
    'Invoice No': i.invoice_no,
    Date: i.invoice_date,
    Customer: i.customer_name_snapshot,
    Phone: i.customer_phone_snapshot,
    'Taxable (INR)': Number((i.taxable_paise / 100).toFixed(2)),
    'CGST (INR)': Number((i.cgst_paise / 100).toFixed(2)),
    'SGST (INR)': Number((i.sgst_paise / 100).toFixed(2)),
    'IGST (INR)': Number((i.igst_paise / 100).toFixed(2)),
    'Total (INR)': Number((i.total_paise / 100).toFixed(2)),
    Status: i.status,
  }))
}

export function formatGstRowsForExcel(rows: GstSummaryRow[]) {
  return rows.map((r) => ({
    'GST Rate': formatTaxBps(r.tax_rate_bps),
    'HSN/SAC': r.hsn_sac,
    'Line Items': r.line_count,
    'Taxable (INR)': Number((r.taxable_paise / 100).toFixed(2)),
    'CGST (INR)': Number((r.cgst_paise / 100).toFixed(2)),
    'SGST (INR)': Number((r.sgst_paise / 100).toFixed(2)),
    'IGST (INR)': Number((r.igst_paise / 100).toFixed(2)),
    'Total Tax (INR)': Number((r.total_tax_paise / 100).toFixed(2)),
    'Gross (INR)': Number((r.gross_paise / 100).toFixed(2)),
  }))
}
