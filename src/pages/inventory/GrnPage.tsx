import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Printer, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useEnrichedVariants, useSuppliers } from '@/hooks/useInventory'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { rupeesToPaise } from '@/lib/money'
import { formatQty } from '@/lib/stockHelpers'
import type { GoodsReceipt, PurchaseOrder } from '@/lib/inventoryTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

interface GrnLine {
  variant_id: string
  qty_received: string
  unit_cost: string
}

export function GrnPage() {
  const queryClient = useQueryClient()
  const suppliersQuery = useSuppliers()
  const variantsQuery = useEnrichedVariants()

  const [open, setOpen] = useState(false)
  const [supplierId, setSupplierId] = useState('')
  const [poId, setPoId] = useState('none')
  const [supplierInv, setSupplierInv] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<GrnLine[]>([{ variant_id: '', qty_received: '1', unit_cost: '0' }])
  const [printGrn, setPrintGrn] = useState<GoodsReceipt | null>(null)

  const grnQuery = useQuery({
    queryKey: ['goods_receipts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('goods_receipts').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as GoodsReceipt[]
    },
  })

  const openPosQuery = useQuery({
    queryKey: ['purchase_orders_open'],
    queryFn: async () => {
      const { data, error } = await supabase.from('purchase_orders').select('*').in('status', ['sent', 'partial'])
      if (error) throw error
      return data as PurchaseOrder[]
    },
  })

  const grnPrintItemsQuery = useQuery({
    queryKey: ['grn_items', printGrn?.id],
    enabled: Boolean(printGrn?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from('goods_receipt_items').select('*').eq('grn_id', printGrn!.id)
      if (error) throw error
      return data as Array<{ id: string; variant_id: string; qty_received: number }>
    },
  })

  const confirm = useMutation({
    mutationFn: async () => {
      if (!supplierId) throw new Error('Select a supplier')
      const clean = lines.filter((l) => l.variant_id && Number(l.qty_received) > 0)
      if (clean.length === 0) throw new Error('Add at least one received item')
      const { error } = await supabase.rpc('confirm_grn', {
        p_supplier_id: supplierId,
        p_po_id: poId === 'none' ? null : poId,
        p_supplier_invoice_no: supplierInv,
        p_notes: notes,
        p_items: clean.map((l) => {
          const v = variantsQuery.data?.find((x) => x.id === l.variant_id)
          return {
            variant_id: l.variant_id,
            qty_received: Number(l.qty_received),
            unit_cost_paise: rupeesToPaise(l.unit_cost),
            tax_rate_bps: v?.tax_rate_bps ?? 0,
          }
        }),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['goods_receipts'] }),
        queryClient.invalidateQueries({ queryKey: ['enriched_variants'] }),
        queryClient.invalidateQueries({ queryKey: ['stock_ledger_all'] }),
        queryClient.invalidateQueries({ queryKey: ['purchase_orders'] }),
        queryClient.invalidateQueries({ queryKey: ['purchase_orders_open'] }),
      ])
      setOpen(false)
      setLines([{ variant_id: '', qty_received: '1', unit_cost: '0' }])
      setSupplierInv('')
      setNotes('')
      toast.success('Goods received & added to immutable stock ledger')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const supplierMap = new Map((suppliersQuery.data ?? []).map((s) => [s.id, s]))
  const variantMap = new Map((variantsQuery.data ?? []).map((v) => [v.id, v]))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Goods Received Notes (GRN)</h1>
          <p className="text-sm text-muted-foreground">Confirming a GRN atomically appends purchase entries to the stock ledger.</p>
        </div>
        <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Receive Goods</Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {grnQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={4} /></div>
          ) : grnQuery.error ? (
            <div className="p-6"><ErrorState message={(grnQuery.error as Error).message} onRetry={() => grnQuery.refetch()} /></div>
          ) : (grnQuery.data ?? []).length === 0 ? (
            <div className="p-6">
              <EmptyState title="No GRNs yet" description="Receive incoming stock from suppliers here." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">GRN No.</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Bill Ref</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Print</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(grnQuery.data ?? []).map((g) => (
                    <tr key={g.id}>
                      <td className="px-4 py-3 font-mono font-semibold">{g.grn_no}</td>
                      <td className="px-4 py-3">{supplierMap.get(g.supplier_id)?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{g.supplier_invoice_no || '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDateDDMMYYYY(g.received_date)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="outline" size="sm" onClick={() => setPrintGrn(g)}>
                          <Printer className="h-3.5 w-3.5" /> Print GRN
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Receive Goods (Create GRN)</DialogTitle>
            <DialogDescription>Decimal quantities allowed for fabric metres (e.g. 12.750).</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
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
                <Label>Link PO (optional)</Label>
                <Select value={poId} onValueChange={(id) => {
                  setPoId(id)
                  const po = openPosQuery.data?.find((p) => p.id === id)
                  if (po) setSupplierId(po.supplier_id)
                }}>
                  <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Direct receipt (no PO)</SelectItem>
                    {(openPosQuery.data ?? []).map((po) => (
                      <SelectItem key={po.id} value={po.id}>{po.po_no}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Supplier Bill No.</Label>
                <Input value={supplierInv} onChange={(e) => setSupplierInv(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Received Items</Label>
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-6">
                    <Select value={line.variant_id} onValueChange={(vid) => {
                      const v = variantMap.get(vid)
                      setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, variant_id: vid, unit_cost: v?.cost_paise ? String(v.cost_paise / 100) : '0' } : l)))
                    }}>
                      <SelectTrigger><SelectValue placeholder="Pick variant" /></SelectTrigger>
                      <SelectContent>
                        {(variantsQuery.data ?? []).map((v) => (
                          <SelectItem key={v.id} value={v.id}>{v.product_name} · {v.sku}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Input className="col-span-2" type="number" step="0.001" placeholder="Qty" value={line.qty_received} onChange={(e) => setLines((p) => p.map((l, i) => (i === idx ? { ...l, qty_received: e.target.value } : l)))} />
                  <Input className="col-span-3" type="number" step="0.01" placeholder="Unit Cost ₹" value={line.unit_cost} onChange={(e) => setLines((p) => p.map((l, i) => (i === idx ? { ...l, unit_cost: e.target.value } : l)))} />
                  <Button type="button" variant="ghost" size="icon" className="col-span-1" disabled={lines.length === 1} onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}>
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setLines((p) => [...p, { variant_id: '', qty_received: '1', unit_cost: '0' }])}>
                <Plus className="h-3.5 w-3.5" /> Add Line
              </Button>
            </div>
            <div className="space-y-1"><Label>Notes</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => confirm.mutate()} disabled={confirm.isPending}>
              {confirm.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Confirm GRN &amp; Add Stock
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PrintPreviewModal
        open={Boolean(printGrn)}
        onOpenChange={(o) => !o && setPrintGrn(null)}
        title={`Goods Received Note — ${printGrn?.grn_no ?? ''}`}
        defaultSize="a4"
        availableSizes={['a4', 'a5']}
      >
        {() => (
          printGrn && (
            <div className="space-y-4 text-xs">
              <div className="flex justify-between">
                <div>
                  <div className="font-semibold">Received From</div>
                  <div>{supplierMap.get(printGrn.supplier_id)?.name}</div>
                </div>
                <div className="text-right">
                  <div><strong>GRN No:</strong> {printGrn.grn_no}</div>
                  <div><strong>Date:</strong> {formatDateDDMMYYYY(printGrn.received_date)}</div>
                  <div><strong>Bill Ref:</strong> {printGrn.supplier_invoice_no || '—'}</div>
                </div>
              </div>
              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100">
                  <tr className="text-left">
                    <th className="border border-slate-300 px-2 py-1">SKU</th>
                    <th className="border border-slate-300 px-2 py-1">Item</th>
                    <th className="border border-slate-300 px-2 py-1 text-right">Qty Received</th>
                  </tr>
                </thead>
                <tbody>
                  {(grnPrintItemsQuery.data ?? []).map((it) => {
                    const v = variantMap.get(it.variant_id)
                    return (
                      <tr key={it.id}>
                        <td className="border border-slate-300 px-2 py-1 font-mono">{v?.sku}</td>
                        <td className="border border-slate-300 px-2 py-1">{v?.product_name} {v?.variant_label}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{v ? formatQty(it.qty_received, v.unit) : it.qty_received}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </PrintPreviewModal>
    </div>
  )
}
