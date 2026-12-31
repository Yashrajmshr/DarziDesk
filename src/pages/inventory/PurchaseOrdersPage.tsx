import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Printer, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useEnrichedVariants, useSuppliers } from '@/hooks/useInventory'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { formatPaise, rupeesToPaise } from '@/lib/money'
import { formatQty } from '@/lib/stockHelpers'
import type { PurchaseOrder, PurchaseOrderItem } from '@/lib/inventoryTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

interface PoDraftLine {
  variant_id: string
  ordered_qty: string
  unit_cost: string
}

export function PurchaseOrdersPage() {
  const queryClient = useQueryClient()
  const suppliersQuery = useSuppliers()
  const variantsQuery = useEnrichedVariants()

  const [createOpen, setCreateOpen] = useState(false)
  const [supplierId, setSupplierId] = useState('')
  const [expectedDate, setExpectedDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<PoDraftLine[]>([{ variant_id: '', ordered_qty: '1', unit_cost: '0' }])
  const [printPo, setPrintPo] = useState<PurchaseOrder | null>(null)

  const poQuery = useQuery({
    queryKey: ['purchase_orders'],
    queryFn: async () => {
      const { data, error } = await supabase.from('purchase_orders').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as PurchaseOrder[]
    },
  })

  const poItemsQuery = useQuery({
    queryKey: ['purchase_order_items', printPo?.id],
    enabled: Boolean(printPo?.id),
    queryFn: async () => {
      const [itemsRes, costsRes] = await Promise.all([
        supabase.from('purchase_order_items').select('*').eq('po_id', printPo!.id),
        supabase.from('po_item_costs').select('*'),
      ])
      if (itemsRes.error) throw itemsRes.error
      const costMap = new Map((costsRes.data ?? []).map((c: { po_item_id: string; unit_cost_paise: number }) => [c.po_item_id, c.unit_cost_paise]))
      return (itemsRes.data as PurchaseOrderItem[]).map((it) => ({ ...it, unit_cost_paise: costMap.get(it.id) ?? 0 }))
    },
  })

  const createPo = useMutation({
    mutationFn: async () => {
      if (!supplierId) throw new Error('Select a supplier')
      const cleanLines = lines.filter((l) => l.variant_id && Number(l.ordered_qty) > 0)
      if (cleanLines.length === 0) throw new Error('Add at least one item line')
      const { error } = await supabase.rpc('create_purchase_order', {
        p_supplier_id: supplierId,
        p_expected_date: expectedDate || null,
        p_notes: notes,
        p_items: cleanLines.map((l) => {
          const v = variantsQuery.data?.find((x) => x.id === l.variant_id)
          return {
            variant_id: l.variant_id,
            ordered_qty: Number(l.ordered_qty),
            unit_cost_paise: rupeesToPaise(l.unit_cost),
            tax_rate_bps: v?.tax_rate_bps ?? 0,
          }
        }),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['purchase_orders'] })
      setCreateOpen(false)
      setLines([{ variant_id: '', ordered_qty: '1', unit_cost: '0' }])
      setNotes('')
      toast.success('Purchase Order created')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const supplierMap = new Map((suppliersQuery.data ?? []).map((s) => [s.id, s]))
  const variantMap = new Map((variantsQuery.data ?? []).map((v) => [v.id, v]))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Purchase Orders</h1>
          <p className="text-sm text-muted-foreground">Order garments, fabric rolls &amp; accessories from suppliers.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> New Purchase Order</Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {poQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={4} /></div>
          ) : poQuery.error ? (
            <div className="p-6"><ErrorState message={(poQuery.error as Error).message} onRetry={() => poQuery.refetch()} /></div>
          ) : (poQuery.data ?? []).length === 0 ? (
            <div className="p-6">
              <EmptyState title="No purchase orders" description="Create a PO to track incoming supplier orders." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">PO No.</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Order Date</th>
                    <th className="px-4 py-3">Expected</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Print</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(poQuery.data ?? []).map((po) => (
                    <tr key={po.id}>
                      <td className="px-4 py-3 font-mono font-semibold">{po.po_no}</td>
                      <td className="px-4 py-3">{supplierMap.get(po.supplier_id)?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDateDDMMYYYY(po.order_date)}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDateDDMMYYYY(po.expected_date)}</td>
                      <td className="px-4 py-3">
                        <Badge variant={po.status === 'received' ? 'success' : po.status === 'cancelled' ? 'destructive' : 'warning'} className="capitalize">
                          {po.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="outline" size="sm" onClick={() => setPrintPo(po)}>
                          <Printer className="h-3.5 w-3.5" /> Print PO
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Purchase Order</DialogTitle>
            <DialogDescription>Select supplier and items to order.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Supplier *</Label>
                <Select value={supplierId} onValueChange={setSupplierId}>
                  <SelectTrigger><SelectValue placeholder="Choose supplier" /></SelectTrigger>
                  <SelectContent>
                    {(suppliersQuery.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Expected Delivery</Label>
                <Input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Items</Label>
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-6">
                    <Select
                      value={line.variant_id}
                      onValueChange={(vid) => {
                        const v = variantMap.get(vid)
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === idx
                              ? { ...l, variant_id: vid, unit_cost: v?.cost_paise ? String(v.cost_paise / 100) : '0' }
                              : l,
                          ),
                        )
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Pick product variant" /></SelectTrigger>
                      <SelectContent>
                        {(variantsQuery.data ?? []).map((v) => (
                          <SelectItem key={v.id} value={v.id}>{v.product_name} · {v.sku}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Input
                    className="col-span-2"
                    type="number"
                    step="0.001"
                    placeholder="Qty"
                    value={line.ordered_qty}
                    onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ordered_qty: e.target.value } : l)))}
                  />
                  <Input
                    className="col-span-3"
                    type="number"
                    step="0.01"
                    placeholder="Rate ₹"
                    value={line.unit_cost}
                    onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, unit_cost: e.target.value } : l)))}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="col-span-1"
                    disabled={lines.length === 1}
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setLines((p) => [...p, { variant_id: '', ordered_qty: '1', unit_cost: '0' }])}>
                <Plus className="h-3.5 w-3.5" /> Add Line
              </Button>
            </div>

            <div className="space-y-1">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery instructions..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={() => createPo.mutate()} disabled={createPo.isPending}>
              {createPo.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Create PO
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PrintPreviewModal
        open={Boolean(printPo)}
        onOpenChange={(o) => !o && setPrintPo(null)}
        title={`Purchase Order — ${printPo?.po_no ?? ''}`}
        defaultSize="a4"
        availableSizes={['a4', 'a5']}
      >
        {() => (
          printPo && (
            <div className="space-y-4 text-xs">
              <div className="flex justify-between">
                <div>
                  <div className="font-semibold">Supplier</div>
                  <div>{supplierMap.get(printPo.supplier_id)?.name}</div>
                  <div className="text-slate-600">{supplierMap.get(printPo.supplier_id)?.address}</div>
                  <div className="text-slate-600">{supplierMap.get(printPo.supplier_id)?.gstin}</div>
                </div>
                <div className="text-right">
                  <div><strong>PO No:</strong> {printPo.po_no}</div>
                  <div><strong>Date:</strong> {formatDateDDMMYYYY(printPo.order_date)}</div>
                  <div><strong>Expected:</strong> {formatDateDDMMYYYY(printPo.expected_date)}</div>
                </div>
              </div>
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100">
                  <tr className="text-left">
                    <th className="border border-slate-300 px-2 py-1">SKU</th>
                    <th className="border border-slate-300 px-2 py-1">Item</th>
                    <th className="border border-slate-300 px-2 py-1 text-right">Qty</th>
                    <th className="border border-slate-300 px-2 py-1 text-right">Rate</th>
                    <th className="border border-slate-300 px-2 py-1 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(poItemsQuery.data ?? []).map((it) => {
                    const v = variantMap.get(it.variant_id)
                    const amt = Math.round(Number(it.ordered_qty) * it.unit_cost_paise)
                    return (
                      <tr key={it.id}>
                        <td className="border border-slate-300 px-2 py-1 font-mono">{v?.sku}</td>
                        <td className="border border-slate-300 px-2 py-1">{v?.product_name} {v?.variant_label}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right">{v ? formatQty(it.ordered_qty, v.unit) : it.ordered_qty}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(it.unit_cost_paise)}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{formatPaise(amt)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {printPo.notes && <div className="text-slate-600"><strong>Notes:</strong> {printPo.notes}</div>}
            </div>
          )
        )}
      </PrintPreviewModal>
    </div>
  )
}
