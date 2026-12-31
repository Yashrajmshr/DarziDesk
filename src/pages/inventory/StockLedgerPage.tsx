import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer, Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useEnrichedVariants } from '@/hooks/useInventory'
import { formatDateTimeDDMMYYYY } from '@/lib/dates'
import { formatQty, getMovementBadgeVariant, MOVEMENT_LABELS } from '@/lib/stockHelpers'
import type { MovementType, StockLedgerEntry } from '@/lib/inventoryTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function StockLedgerPage() {
  const [typeFilter, setTypeFilter] = useState<'all' | MovementType>('all')
  const [search, setSearch] = useState('')
  const [printOpen, setPrintOpen] = useState(false)

  const variantsQuery = useEnrichedVariants()
  const ledgerQuery = useQuery({
    queryKey: ['stock_ledger_all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stock_ledger')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300)
      if (error) throw error
      return data as StockLedgerEntry[]
    },
  })

  const variantMap = useMemo(
    () => new Map((variantsQuery.data ?? []).map((v) => [v.id, v])),
    [variantsQuery.data],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (ledgerQuery.data ?? []).filter((entry) => {
      if (typeFilter !== 'all' && entry.movement_type !== typeFilter) return false
      if (!q) return true
      const v = variantMap.get(entry.variant_id)
      return (
        (v?.product_name || '').toLowerCase().includes(q) ||
        (v?.sku || '').toLowerCase().includes(q) ||
        entry.reference_no.toLowerCase().includes(q) ||
        entry.reason.toLowerCase().includes(q)
      )
    })
  }, [ledgerQuery.data, typeFilter, search, variantMap])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Stock Movements Ledger</h1>
          <p className="text-sm text-muted-foreground">
            Append-only history of purchases, sales, returns, damage, adjustments &amp; fabric used in stitching.
          </p>
        </div>
        <Button variant="outline" onClick={() => setPrintOpen(true)}>
          <Printer className="h-4 w-4" /> Print Ledger
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter SKU, product, ref, reason..."
            className="pl-9"
          />
        </div>
        <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as typeof typeFilter)}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All movements</SelectItem>
            {(Object.keys(MOVEMENT_LABELS) as MovementType[]).map((t) => (
              <SelectItem key={t} value={t}>{MOVEMENT_LABELS[t]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {ledgerQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={6} /></div>
          ) : ledgerQuery.error ? (
            <div className="p-6"><ErrorState message={(ledgerQuery.error as Error).message} onRetry={() => ledgerQuery.refetch()} /></div>
          ) : filtered.length === 0 ? (
            <div className="p-6"><EmptyState title="No ledger entries" description="Stock movements will appear here automatically." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Item / SKU</th>
                    <th className="px-4 py-3">Movement</th>
                    <th className="px-4 py-3 text-right">Qty Delta</th>
                    <th className="px-4 py-3">Reference / Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((entry) => {
                    const v = variantMap.get(entry.variant_id)
                    const positive = Number(entry.qty_delta) > 0
                    return (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                          {formatDateTimeDDMMYYYY(entry.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{v?.product_name ?? 'Unknown'}</div>
                          <div className="font-mono text-xs text-muted-foreground">{v?.sku ?? entry.variant_id.slice(0, 8)}</div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={getMovementBadgeVariant(entry.movement_type)}>
                            {MOVEMENT_LABELS[entry.movement_type]}
                          </Badge>
                        </td>
                        <td className={`px-4 py-3 text-right font-semibold ${positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {positive ? '+' : ''}
                          {v ? formatQty(entry.qty_delta, v.unit) : entry.qty_delta}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {[entry.reference_no, entry.reason].filter(Boolean).join(' · ') || '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <PrintPreviewModal open={printOpen} onOpenChange={setPrintOpen} title="Stock Movements Ledger" defaultSize="a4" availableSizes={['a4', 'a5']}>
        {() => (
          <table className="w-full text-[10px] border border-slate-300">
            <thead className="bg-slate-100">
              <tr className="text-left">
                <th className="border border-slate-300 px-2 py-1">Date</th>
                <th className="border border-slate-300 px-2 py-1">Item / SKU</th>
                <th className="border border-slate-300 px-2 py-1">Type</th>
                <th className="border border-slate-300 px-2 py-1 text-right">Delta</th>
                <th className="border border-slate-300 px-2 py-1">Reason</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => {
                const v = variantMap.get(entry.variant_id)
                return (
                  <tr key={entry.id}>
                    <td className="border border-slate-300 px-2 py-1 whitespace-nowrap">{formatDateTimeDDMMYYYY(entry.created_at)}</td>
                    <td className="border border-slate-300 px-2 py-1">{v ? `${v.product_name} (${v.sku})` : '—'}</td>
                    <td className="border border-slate-300 px-2 py-1">{MOVEMENT_LABELS[entry.movement_type]}</td>
                    <td className="border border-slate-300 px-2 py-1 text-right font-semibold">
                      {Number(entry.qty_delta) > 0 ? '+' : ''}{v ? formatQty(entry.qty_delta, v.unit) : entry.qty_delta}
                    </td>
                    <td className="border border-slate-300 px-2 py-1">{[entry.reference_no, entry.reason].filter(Boolean).join(' · ')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </PrintPreviewModal>
    </div>
  )
}
