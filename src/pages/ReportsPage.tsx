import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileSpreadsheet, Printer } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/lib/roles'
import { formatDateDDMMYYYY, todayISO } from '@/lib/dates'
import { formatPaise, formatTaxBps } from '@/lib/money'
import { formatQty } from '@/lib/stockHelpers'
import { useEnrichedVariants } from '@/hooks/useInventory'
import { useEnrichedJobs } from '@/hooks/useOrders'
import {
  buildGstSummary,
  buildSlowMovers,
  buildStaffWorkload,
  buildStockValueRows,
  buildTurnaroundReport,
  computeProfitSummary,
  exportRowsToExcel,
  formatGstRowsForExcel,
  formatSalesRowsForExcel,
} from '@/lib/reportHelpers'
import type { Invoice, InvoiceItem } from '@/lib/billingTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

function firstOfMonthISO(): string {
  const t = todayISO()
  return `${t.slice(0, 7)}-01`
}

export function ReportsPage() {
  const { profile } = useAuth()
  const canViewProfit = hasPermission(profile?.role, 'view_profit')

  const [tab, setTab] = useState('sales')
  const [fromDate, setFromDate] = useState(firstOfMonthISO())
  const [toDate, setToDate] = useState(todayISO())
  const [printOpen, setPrintOpen] = useState(false)

  const variantsQuery = useEnrichedVariants()
  const jobsQuery = useEnrichedJobs()

  const invoicesQuery = useQuery({
    queryKey: ['report_invoices', fromDate, toDate],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select('*')
        .eq('doc_type', 'tax_invoice')
        .neq('status', 'cancelled')
        .gte('invoice_date', fromDate)
        .lte('invoice_date', toDate)
        .order('invoice_date', { ascending: false })
      if (error) throw error
      return data as Invoice[]
    },
  })

  const invoiceIds = (invoicesQuery.data ?? []).map((i) => i.id)
  const itemsQuery = useQuery({
    queryKey: ['report_invoice_items', invoiceIds.join(',')],
    enabled: invoiceIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('invoice_items').select('*').in('invoice_id', invoiceIds)
      if (error) throw error
      return data as InvoiceItem[]
    },
  })

  const costsQuery = useQuery({
    queryKey: ['report_item_costs', invoiceIds.join(',')],
    enabled: canViewProfit && invoiceIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('invoice_item_costs').select('*')
      if (error) throw error
      return new Map(
        (data ?? []).map((c: { invoice_item_id: string; total_cost_paise: number }) => [
          c.invoice_item_id,
          Number(c.total_cost_paise),
        ]),
      )
    },
  })

  const invoices = invoicesQuery.data ?? []
  const items = itemsQuery.data ?? []

  const gstSummary = useMemo(() => buildGstSummary(items), [items])
  const profitSummary = useMemo(
    () => computeProfitSummary(items, costsQuery.data ?? new Map()),
    [items, costsQuery.data],
  )
  const stockValueRows = useMemo(() => buildStockValueRows(variantsQuery.data ?? []), [variantsQuery.data])
  const slowMovers = useMemo(() => buildSlowMovers(variantsQuery.data ?? [], items), [variantsQuery.data, items])
  const workload = useMemo(() => buildStaffWorkload(jobsQuery.data ?? []), [jobsQuery.data])
  const turnaround = useMemo(() => buildTurnaroundReport(jobsQuery.data ?? []), [jobsQuery.data])

  const totalSalesPaise = invoices.reduce((a, i) => a + Number(i.total_paise), 0)
  const totalCostValPaise = stockValueRows.reduce((a, r) => a + r.cost_value_paise, 0)
  const totalRetailValPaise = stockValueRows.reduce((a, r) => a + r.retail_value_paise, 0)

  const handleExportExcel = () => {
    const suffix = `${fromDate}-to-${toDate}`
    if (tab === 'sales' || tab === 'profit') {
      exportRowsToExcel('Sales', `darzidesk-sales-${suffix}`, formatSalesRowsForExcel(invoices))
    } else if (tab === 'gst') {
      exportRowsToExcel('GST Summary', `darzidesk-gst-${suffix}`, formatGstRowsForExcel(gstSummary))
    } else if (tab === 'stock') {
      exportRowsToExcel(
        'Stock Value',
        `darzidesk-stock-value-${todayISO()}`,
        stockValueRows.map((r) => ({
          SKU: r.sku,
          Item: r.name,
          Category: r.category,
          Qty: r.on_hand_qty,
          Unit: r.unit,
          'Cost Value (INR)': Number((r.cost_value_paise / 100).toFixed(2)),
          'Retail Value (INR)': Number((r.retail_value_paise / 100).toFixed(2)),
        })),
      )
    } else if (tab === 'slow') {
      exportRowsToExcel(
        'Slow Movers',
        `darzidesk-slow-movers-${suffix}`,
        slowMovers.map((r) => ({ SKU: r.sku, Item: r.name, 'On Hand': r.on_hand_qty, Unit: r.unit, 'Sold in Period': r.sold_qty })),
      )
    } else if (tab === 'workload') {
      exportRowsToExcel(
        'Staff Workload',
        `darzidesk-workload-${todayISO()}`,
        workload.map((w) => ({ Staff: w.staff_name, Active: w.active_count, Overdue: w.overdue_count, Completed: w.completed_count })),
      )
    } else if (tab === 'turnaround') {
      exportRowsToExcel(
        'Turnaround',
        `darzidesk-turnaround-${todayISO()}`,
        turnaround.map((t) => ({ Type: t.label, 'Delivered Jobs': t.delivered_count, 'Avg Days': t.avg_days })),
      )
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports &amp; Exports</h1>
          <p className="text-sm text-muted-foreground">
            Filter by date, export to Excel (.xlsx), or print / download PDF with repeating table headers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleExportExcel}>
            <FileSpreadsheet className="h-4 w-4" /> Export Excel
          </Button>
          <Button onClick={() => setPrintOpen(true)}>
            <Printer className="h-4 w-4" /> Print / PDF
          </Button>
        </div>
      </div>

      {/* Date Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <div className="space-y-1">
          <Label className="text-xs">From Date</Label>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">To Date</Label>
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={() => { setFromDate(todayISO()); setToDate(todayISO()) }}>Today</Button>
          <Button size="sm" variant="outline" onClick={() => { setFromDate(firstOfMonthISO()); setToDate(todayISO()) }}>This Month</Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="sales">Sales</TabsTrigger>
          {canViewProfit && <TabsTrigger value="profit">Profit</TabsTrigger>}
          {canViewProfit && <TabsTrigger value="stock">Stock Value</TabsTrigger>}
          <TabsTrigger value="slow">Slow Movers</TabsTrigger>
          <TabsTrigger value="workload">Staff Workload</TabsTrigger>
          <TabsTrigger value="turnaround">Turnaround</TabsTrigger>
          <TabsTrigger value="gst">GST Summary</TabsTrigger>
        </TabsList>

        <TabsContent value="sales">
          <Card>
            <CardHeader>
              <CardTitle>Sales Report</CardTitle>
              <CardDescription>
                {invoices.length} invoice(s) · Total: <strong>{formatPaise(totalSalesPaise)}</strong>
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {invoicesQuery.isLoading ? (
                <div className="p-6"><LoadingState rows={4} /></div>
              ) : invoicesQuery.error ? (
                <div className="p-6"><ErrorState message={(invoicesQuery.error as Error).message} /></div>
              ) : invoices.length === 0 ? (
                <div className="p-6"><EmptyState title="No sales in this period" description="Try expanding the date range." /></div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-3">Invoice</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3 text-right">Taxable</th>
                        <th className="px-4 py-3 text-right">GST</th>
                        <th className="px-4 py-3 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {invoices.map((i) => (
                        <tr key={i.id}>
                          <td className="px-4 py-2.5 font-mono text-xs font-semibold">{i.invoice_no}</td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">{formatDateDDMMYYYY(i.invoice_date)}</td>
                          <td className="px-4 py-2.5">{i.customer_name_snapshot}</td>
                          <td className="px-4 py-2.5 text-right">{formatPaise(i.taxable_paise)}</td>
                          <td className="px-4 py-2.5 text-right text-muted-foreground">{formatPaise(i.cgst_paise + i.sgst_paise + i.igst_paise)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold">{formatPaise(i.total_paise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {canViewProfit && (
          <TabsContent value="profit">
            <div className="grid gap-4 sm:grid-cols-4">
              <Card><CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Taxable Revenue</CardTitle></CardHeader><CardContent className="text-xl font-bold">{formatPaise(profitSummary.revenue_paise)}</CardContent></Card>
              <Card><CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Cost of Goods</CardTitle></CardHeader><CardContent className="text-xl font-bold text-muted-foreground">{formatPaise(profitSummary.cost_paise)}</CardContent></Card>
              <Card><CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Gross Profit</CardTitle></CardHeader><CardContent className="text-xl font-bold text-emerald-700 dark:text-emerald-400">{formatPaise(profitSummary.profit_paise)}</CardContent></Card>
              <Card><CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Margin %</CardTitle></CardHeader><CardContent className="text-xl font-bold">{profitSummary.margin_percent}%</CardContent></Card>
            </div>
          </TabsContent>
        )}

        {canViewProfit && (
          <TabsContent value="stock">
            <Card>
              <CardHeader>
                <CardTitle>Stock Value Report</CardTitle>
                <CardDescription>
                  Cost Value: <strong>{formatPaise(totalCostValPaise)}</strong> · Retail Value: <strong>{formatPaise(totalRetailValPaise)}</strong>
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Item</th>
                        <th className="px-4 py-3 text-right">Qty</th>
                        <th className="px-4 py-3 text-right">Cost Value</th>
                        <th className="px-4 py-3 text-right">Retail Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {stockValueRows.map((r) => (
                        <tr key={r.variant_id}>
                          <td className="px-4 py-2.5 font-mono text-xs">{r.sku}</td>
                          <td className="px-4 py-2.5 font-medium">{r.name}</td>
                          <td className="px-4 py-2.5 text-right">{formatQty(r.on_hand_qty, r.unit as 'piece' | 'metre')}</td>
                          <td className="px-4 py-2.5 text-right font-semibold">{formatPaise(r.cost_value_paise)}</td>
                          <td className="px-4 py-2.5 text-right text-muted-foreground">{formatPaise(r.retail_value_paise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="slow">
          <Card>
            <CardHeader>
              <CardTitle>Slow Movers</CardTitle>
              <CardDescription>Stocked items sorted by lowest quantity sold in the selected date range.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3 text-right">On Hand</th>
                      <th className="px-4 py-3 text-right">Sold in Period</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {slowMovers.map((r) => (
                      <tr key={r.variant_id}>
                        <td className="px-4 py-2.5 font-mono text-xs">{r.sku}</td>
                        <td className="px-4 py-2.5 font-medium">{r.name}</td>
                        <td className="px-4 py-2.5 text-right">{formatQty(r.on_hand_qty, r.unit as 'piece' | 'metre')}</td>
                        <td className="px-4 py-2.5 text-right">
                          <Badge variant={r.sold_qty === 0 ? 'warning' : 'secondary'}>{r.sold_qty}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="workload">
          <Card>
            <CardHeader>
              <CardTitle>Staff Workload</CardTitle>
              <CardDescription>Active, overdue, and completed jobs per tailor / dry-clean staff.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3 text-right">Active</th>
                    <th className="px-4 py-3 text-right">Overdue</th>
                    <th className="px-4 py-3 text-right">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {workload.map((w) => (
                    <tr key={w.staff_name}>
                      <td className="px-4 py-2.5 font-medium">{w.staff_name}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{w.active_count}</td>
                      <td className="px-4 py-2.5 text-right">
                        <Badge variant={w.overdue_count > 0 ? 'destructive' : 'secondary'}>{w.overdue_count}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-700 dark:text-emerald-400">{w.completed_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="turnaround">
          <Card>
            <CardHeader>
              <CardTitle>Job Turnaround Time</CardTitle>
              <CardDescription>Average days from order booking to delivery per service type.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              {turnaround.map((t) => (
                <div key={t.order_type} className="rounded-xl border border-border p-4">
                  <div className="text-sm font-medium text-muted-foreground">{t.label}</div>
                  <div className="mt-1 text-2xl font-bold">{t.delivered_count > 0 ? `${t.avg_days} days` : '—'}</div>
                  <div className="text-xs text-muted-foreground">{t.delivered_count} delivered job(s)</div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="gst">
          <Card>
            <CardHeader>
              <CardTitle>GST Summary</CardTitle>
              <CardDescription>Grouped by GST rate and HSN/SAC for return filing.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {gstSummary.length === 0 ? (
                <div className="p-6"><EmptyState title="No GST data" description="Finalize tax invoices in the selected period." /></div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-3">GST Rate</th>
                        <th className="px-4 py-3">HSN/SAC</th>
                        <th className="px-4 py-3 text-right">Taxable</th>
                        <th className="px-4 py-3 text-right">CGST</th>
                        <th className="px-4 py-3 text-right">SGST</th>
                        <th className="px-4 py-3 text-right">IGST</th>
                        <th className="px-4 py-3 text-right">Total Tax</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {gstSummary.map((r) => (
                        <tr key={r.key}>
                          <td className="px-4 py-2.5 font-semibold">{formatTaxBps(r.tax_rate_bps)}</td>
                          <td className="px-4 py-2.5 font-mono text-xs">{r.hsn_sac}</td>
                          <td className="px-4 py-2.5 text-right">{formatPaise(r.taxable_paise)}</td>
                          <td className="px-4 py-2.5 text-right">{formatPaise(r.cgst_paise)}</td>
                          <td className="px-4 py-2.5 text-right">{formatPaise(r.sgst_paise)}</td>
                          <td className="px-4 py-2.5 text-right">{formatPaise(r.igst_paise)}</td>
                          <td className="px-4 py-2.5 text-right font-bold">{formatPaise(r.total_tax_paise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Printable Report Modal */}
      <PrintPreviewModal
        open={printOpen}
        onOpenChange={setPrintOpen}
        title={`Report: ${tab.toUpperCase()} (${formatDateDDMMYYYY(fromDate)} to ${formatDateDDMMYYYY(toDate)})`}
        defaultSize="a4"
        availableSizes={['a4', 'a5']}
      >
        {() => (
          <div className="space-y-3 text-[11px]">
            {tab === 'gst' && (
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100"><tr><th className="border border-slate-300 px-2 py-1 text-left">Rate</th><th className="border border-slate-300 px-2 py-1 text-left">HSN/SAC</th><th className="border border-slate-300 px-2 py-1 text-right">Taxable</th><th className="border border-slate-300 px-2 py-1 text-right">CGST</th><th className="border border-slate-300 px-2 py-1 text-right">SGST</th><th className="border border-slate-300 px-2 py-1 text-right">IGST</th></tr></thead>
                <tbody>
                  {gstSummary.map((r) => (
                    <tr key={r.key}>
                      <td className="border border-slate-300 px-2 py-1">{formatTaxBps(r.tax_rate_bps)}</td>
                      <td className="border border-slate-300 px-2 py-1 font-mono">{r.hsn_sac}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(r.taxable_paise)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(r.cgst_paise)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(r.sgst_paise)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(r.igst_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === 'profit' && canViewProfit && (
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100"><tr><th className="border border-slate-300 px-2 py-1 text-left">Metric</th><th className="border border-slate-300 px-2 py-1 text-right">Value</th></tr></thead>
                <tbody>
                  <tr><td className="border border-slate-300 px-2 py-1.5">Taxable Revenue</td><td className="border border-slate-300 px-2 py-1.5 text-right">{formatPaise(profitSummary.revenue_paise)}</td></tr>
                  <tr><td className="border border-slate-300 px-2 py-1.5">Cost of Goods</td><td className="border border-slate-300 px-2 py-1.5 text-right">{formatPaise(profitSummary.cost_paise)}</td></tr>
                  <tr><td className="border border-slate-300 px-2 py-1.5 font-bold">Gross Profit</td><td className="border border-slate-300 px-2 py-1.5 text-right font-bold">{formatPaise(profitSummary.profit_paise)}</td></tr>
                  <tr><td className="border border-slate-300 px-2 py-1.5">Margin %</td><td className="border border-slate-300 px-2 py-1.5 text-right font-semibold">{profitSummary.margin_percent}%</td></tr>
                </tbody>
              </table>
            )}
            {tab === 'stock' && canViewProfit && (
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100"><tr><th className="border border-slate-300 px-2 py-1 text-left">SKU</th><th className="border border-slate-300 px-2 py-1 text-left">Item</th><th className="border border-slate-300 px-2 py-1 text-right">Qty</th><th className="border border-slate-300 px-2 py-1 text-right">Cost Value</th><th className="border border-slate-300 px-2 py-1 text-right">Retail Value</th></tr></thead>
                <tbody>
                  {stockValueRows.map((r) => (
                    <tr key={r.variant_id}>
                      <td className="border border-slate-300 px-2 py-1 font-mono">{r.sku}</td>
                      <td className="border border-slate-300 px-2 py-1">{r.name}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{formatQty(r.on_hand_qty, r.unit as 'piece' | 'metre')}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{formatPaise(r.cost_value_paise)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(r.retail_value_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === 'slow' && (
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100"><tr><th className="border border-slate-300 px-2 py-1 text-left">SKU</th><th className="border border-slate-300 px-2 py-1 text-left">Item</th><th className="border border-slate-300 px-2 py-1 text-right">On Hand</th><th className="border border-slate-300 px-2 py-1 text-right">Sold</th></tr></thead>
                <tbody>
                  {slowMovers.map((r) => (
                    <tr key={r.variant_id}>
                      <td className="border border-slate-300 px-2 py-1 font-mono">{r.sku}</td>
                      <td className="border border-slate-300 px-2 py-1">{r.name}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{formatQty(r.on_hand_qty, r.unit as 'piece' | 'metre')}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{r.sold_qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === 'workload' && (
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100"><tr><th className="border border-slate-300 px-2 py-1 text-left">Staff</th><th className="border border-slate-300 px-2 py-1 text-right">Active</th><th className="border border-slate-300 px-2 py-1 text-right">Overdue</th><th className="border border-slate-300 px-2 py-1 text-right">Completed</th></tr></thead>
                <tbody>
                  {workload.map((w) => (
                    <tr key={w.staff_name}>
                      <td className="border border-slate-300 px-2 py-1 font-medium">{w.staff_name}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{w.active_count}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{w.overdue_count}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{w.completed_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === 'turnaround' && (
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100"><tr><th className="border border-slate-300 px-2 py-1 text-left">Order Type</th><th className="border border-slate-300 px-2 py-1 text-right">Delivered</th><th className="border border-slate-300 px-2 py-1 text-right">Avg Days</th></tr></thead>
                <tbody>
                  {turnaround.map((t) => (
                    <tr key={t.order_type}>
                      <td className="border border-slate-300 px-2 py-1">{t.label}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{t.delivered_count}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{t.delivered_count > 0 ? t.avg_days : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === 'sales' && (
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100"><tr><th className="border border-slate-300 px-2 py-1 text-left">Invoice</th><th className="border border-slate-300 px-2 py-1 text-left">Date</th><th className="border border-slate-300 px-2 py-1 text-left">Customer</th><th className="border border-slate-300 px-2 py-1 text-right">Total</th></tr></thead>
                <tbody>
                  {invoices.map((i) => (
                    <tr key={i.id}>
                      <td className="border border-slate-300 px-2 py-1 font-mono">{i.invoice_no}</td>
                      <td className="border border-slate-300 px-2 py-1">{formatDateDDMMYYYY(i.invoice_date)}</td>
                      <td className="border border-slate-300 px-2 py-1">{i.customer_name_snapshot}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{formatPaise(i.total_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </PrintPreviewModal>
    </div>
  )
}
