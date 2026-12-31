import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Loader2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useEnrichedVariants } from '@/hooks/useInventory'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { formatQty } from '@/lib/stockHelpers'
import type { StockCount } from '@/lib/inventoryTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function StockCountsPage() {
  const queryClient = useQueryClient()
  const variantsQuery = useEnrichedVariants()
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState('')
  const [printOpen, setPrintOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const sessionsQuery = useQuery({
    queryKey: ['stock_counts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('stock_counts').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as StockCount[]
    },
  })

  const variants = variantsQuery.data ?? []

  const changedItems = variants
    .filter((v) => counts[v.id] !== undefined && counts[v.id].trim() !== '')
    .map((v) => ({
      variant: v,
      counted_qty: Number(counts[v.id]),
      variance: Math.round((Number(counts[v.id]) - Number(v.on_hand_qty)) * 1000) / 1000,
    }))
    .filter((x) => Number.isFinite(x.counted_qty) && x.counted_qty >= 0)

  const postCount = useMutation({
    mutationFn: async () => {
      if (changedItems.length === 0) throw new Error('Enter physical counted quantities for at least one item')
      const { data, error } = await supabase.rpc('save_and_post_stock_count', {
        p_notes: notes,
        p_items: changedItems.map((i) => ({ variant_id: i.variant.id, counted_qty: i.counted_qty })),
        p_post_now: true,
      })
      if (error) throw error
      return data as { count_no: string; adjusted_items: number }
    },
    onSuccess: async (res) => {
      setConfirmOpen(false)
      setCounts({})
      setNotes('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['stock_counts'] }),
        queryClient.invalidateQueries({ queryKey: ['enriched_variants'] }),
        queryClient.invalidateQueries({ queryKey: ['stock_ledger_all'] }),
      ])
      toast.success(`Posted ${res.count_no} (${res.adjusted_items} variance entry/entries added to ledger)`)
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Stock Count</h1>
          <p className="text-sm text-muted-foreground">
            Compare physical shelf counts with ledger stock. Posting appends exact variance rows atomically.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setPrintOpen(true)}>
            <Printer className="h-4 w-4" /> Print Count Sheet
          </Button>
          <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <AlertDialogTrigger asChild>
              <Button disabled={changedItems.length === 0}>
                <CheckCircle2 className="h-4 w-4" /> Post Count ({changedItems.length})
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Post physical stock count?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will record {changedItems.length} item(s) and append immutable <code>count_variance</code> entries for any differences.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => postCount.mutate()} disabled={postCount.isPending}>
                  {postCount.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirm & Post'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Active Count Sheet</CardTitle>
            <CardDescription>Leave blank to skip an item. Use decimals for fabric metres.</CardDescription>
          </div>
          <Input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Session note (e.g. Monthly shelf check)"
            className="sm:max-w-xs"
          />
        </CardHeader>
        <CardContent className="p-0">
          {variantsQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={5} /></div>
          ) : variantsQuery.error ? (
            <div className="p-6"><ErrorState message={(variantsQuery.error as Error).message} /></div>
          ) : variants.length === 0 ? (
            <div className="p-6"><EmptyState title="No items to count" description="Add products in Inventory first." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Item / SKU</th>
                    <th className="px-4 py-3 text-right">System Qty</th>
                    <th className="px-4 py-3 w-40">Physical Count</th>
                    <th className="px-4 py-3 text-right">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {variants.map((v) => {
                    const raw = counts[v.id]
                    const hasVal = raw !== undefined && raw.trim() !== ''
                    const variance = hasVal ? Math.round((Number(raw) - Number(v.on_hand_qty)) * 1000) / 1000 : null
                    return (
                      <tr key={v.id}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium">{v.product_name} {v.variant_label ? `(${v.variant_label})` : ''}</div>
                          <div className="font-mono text-xs text-muted-foreground">{v.sku}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground">
                          {formatQty(v.on_hand_qty, v.unit)}
                        </td>
                        <td className="px-4 py-2.5">
                          <Input
                            type="number"
                            min="0"
                            step={v.unit === 'metre' ? '0.001' : '1'}
                            placeholder={String(v.on_hand_qty)}
                            value={raw ?? ''}
                            onChange={(e) => setCounts((p) => ({ ...p, [v.id]: e.target.value }))}
                            className="h-9"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold">
                          {variance === null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : variance === 0 ? (
                            <Badge variant="success">Match</Badge>
                          ) : (
                            <Badge variant={variance > 0 ? 'warning' : 'destructive'}>
                              {variance > 0 ? '+' : ''}{formatQty(variance, v.unit)}
                            </Badge>
                          )}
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

      <Card>
        <CardHeader>
          <CardTitle>Past Stock Count Sessions</CardTitle>
        </CardHeader>
        <CardContent>
          {(sessionsQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No stock count sessions recorded yet.</p>
          ) : (
            <div className="divide-y divide-border text-sm">
              {(sessionsQuery.data ?? []).map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-mono font-semibold">{s.count_no}</div>
                    <div className="text-xs text-muted-foreground">{formatDateDDMMYYYY(s.count_date)} · {s.notes || 'No notes'}</div>
                  </div>
                  <Badge variant={s.status === 'posted' ? 'success' : 'secondary'} className="capitalize">{s.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <PrintPreviewModal open={printOpen} onOpenChange={setPrintOpen} title="Physical Stock Count Sheet" defaultSize="a4" availableSizes={['a4']}>
        {() => (
          <table className="w-full text-[11px] border border-slate-300">
            <thead className="bg-slate-100">
              <tr className="text-left">
                <th className="border border-slate-300 px-2 py-1.5">SKU</th>
                <th className="border border-slate-300 px-2 py-1.5">Item &amp; Variant</th>
                <th className="border border-slate-300 px-2 py-1.5 text-right">System</th>
                <th className="border border-slate-300 px-2 py-1.5 w-24">Counted</th>
                <th className="border border-slate-300 px-2 py-1.5 w-24">Diff</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v) => (
                <tr key={v.id}>
                  <td className="border border-slate-300 px-2 py-2 font-mono">{v.sku}</td>
                  <td className="border border-slate-300 px-2 py-2">{v.product_name} {v.variant_label}</td>
                  <td className="border border-slate-300 px-2 py-2 text-right">{formatQty(v.on_hand_qty, v.unit)}</td>
                  <td className="border border-slate-300 px-2 py-2"></td>
                  <td className="border border-slate-300 px-2 py-2"></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </PrintPreviewModal>
    </div>
  )
}
