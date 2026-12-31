import { describe, expect, it } from 'vitest'
import {
  buildGstSummary,
  buildSlowMovers,
  buildStaffWorkload,
  buildStockValueRows,
  buildTurnaroundReport,
  computeProfitSummary,
} from '@/lib/reportHelpers'
import type { InvoiceItem } from '@/lib/billingTypes'
import type { EnrichedVariant } from '@/lib/inventoryTypes'
import type { EnrichedJob } from '@/lib/orderTypes'

const items: InvoiceItem[] = [
  {
    id: 'i1', invoice_id: 'inv1', line_type: 'retail', variant_id: 'v1', job_id: null,
    description: 'Shirt', hsn_sac: '6205', qty: 2, unit: 'piece', unit_price_paise: 100000,
    discount_paise: 0, taxable_paise: 178571, tax_rate_bps: 1200,
    cgst_paise: 10714, sgst_paise: 10715, igst_paise: 0, line_total_paise: 200000,
  },
  {
    id: 'i2', invoice_id: 'inv1', line_type: 'service_job', variant_id: null, job_id: 'j1',
    description: 'Stitching', hsn_sac: '9997', qty: 1, unit: 'piece', unit_price_paise: 100000,
    discount_paise: 0, taxable_paise: 84746, tax_rate_bps: 1800,
    cgst_paise: 7627, sgst_paise: 7627, igst_paise: 0, line_total_paise: 100000,
  },
]

const variants: EnrichedVariant[] = [
  {
    id: 'v1', product_id: 'p1', sku: 'S1', barcode: '1', size: 'M', colour: 'White', variant_label: 'M / White',
    sell_price_paise: 100000, mrp_paise: null, reorder_level: 5, tax_override_id: null, is_active: true, is_demo: false,
    created_at: '', updated_at: '', product_name: 'Shirt', product_type: 'ready_made', unit: 'piece',
    hsn_code: '6205', category_name: 'Shirts', brand_name: '', tax_rate_bps: 1200, on_hand_qty: 10, cost_paise: 60000, photo_url: null,
  },
  {
    id: 'v2', product_id: 'p2', sku: 'F1', barcode: '2', size: '', colour: 'Navy', variant_label: 'Navy',
    sell_price_paise: 120000, mrp_paise: null, reorder_level: 5, tax_override_id: null, is_active: true, is_demo: false,
    created_at: '', updated_at: '', product_name: 'Linen', product_type: 'fabric', unit: 'metre',
    hsn_code: '5208', category_name: 'Fabric', brand_name: '', tax_rate_bps: 500, on_hand_qty: 5.5, cost_paise: 80000, photo_url: null,
  },
]

describe('report aggregators', () => {
  it('groups GST summary by rate and HSN/SAC', () => {
    const summary = buildGstSummary(items)
    expect(summary).toHaveLength(2)
    expect(summary[0].tax_rate_bps).toBe(1200)
    expect(summary[0].total_tax_paise).toBe(21429)
    expect(summary[1].tax_rate_bps).toBe(1800)
  })

  it('computes profit and margin percentage accurately', () => {
    const costs = new Map<string, number>([['i1', 120000], ['i2', 0]])
    const p = computeProfitSummary(items, costs)
    expect(p.revenue_paise).toBe(263317)
    expect(p.cost_paise).toBe(120000)
    expect(p.profit_paise).toBe(143317)
    expect(p.margin_percent).toBeGreaterThan(50)
  })

  it('computes stock value including decimal fabric metres', () => {
    const rows = buildStockValueRows(variants)
    expect(rows.find((r) => r.sku === 'S1')?.cost_value_paise).toBe(600000)
    expect(rows.find((r) => r.sku === 'F1')?.cost_value_paise).toBe(440000)
  })

  it('identifies slow movers with zero sales first', () => {
    const slow = buildSlowMovers(variants, items)
    expect(slow[0].sku).toBe('F1')
    expect(slow[0].sold_qty).toBe(0)
    expect(slow[1].sold_qty).toBe(2)
  })

  it('computes staff workload and average job turnaround days', () => {
    const jobs: EnrichedJob[] = [
      {
        id: 'j1', order_id: 'o1', tag_number: 'T1', qr_token: 'q1', order_type: 'stitching', garment_name: 'Shirt',
        member_id: null, measurement_set_id: null, current_stage_id: 's1', special_state: 'none', rework_reason: '',
        priority: 'normal', trial_date: null, due_date: '2026-12-20', delivered_at: '2026-12-05T00:00:00Z',
        assigned_staff_id: 'u1', notes: '', is_demo: false, created_at: '2026-12-01T00:00:00Z', updated_at: '',
        order_no: 'O1', customer_id: 'c1', customer_name: 'A', stage_name: 'Delivered', stage_color: '#000',
        stage_order: 12, is_terminal: true, assigned_staff_name: 'Ramesh', is_overdue: false, unit_price_paise: 0,
      },
      {
        id: 'j2', order_id: 'o1', tag_number: 'T2', qr_token: 'q2', order_type: 'stitching', garment_name: 'Kurta',
        member_id: null, measurement_set_id: null, current_stage_id: 's2', special_state: 'none', rework_reason: '',
        priority: 'normal', trial_date: null, due_date: '2026-12-20', delivered_at: null,
        assigned_staff_id: 'u1', notes: '', is_demo: false, created_at: '2026-12-25T00:00:00Z', updated_at: '',
        order_no: 'O1', customer_id: 'c1', customer_name: 'A', stage_name: 'Cutting', stage_color: '#000',
        stage_order: 4, is_terminal: false, assigned_staff_name: 'Ramesh', is_overdue: true, unit_price_paise: 0,
      },
    ]
    const wl = buildStaffWorkload(jobs)
    expect(wl[0]).toEqual({ staff_name: 'Ramesh', active_count: 1, overdue_count: 1, completed_count: 1 })
    const ta = buildTurnaroundReport(jobs)
    expect(ta.find((t) => t.order_type === 'stitching')?.avg_days).toBe(4)
  })
})
