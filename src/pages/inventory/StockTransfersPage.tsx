import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightLeft, CheckCircle2, Loader2, Plus, Send, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useLocationContext } from '@/contexts/LocationContext'
import { useEnrichedVariants } from '@/hooks/useInventory'
import { formatDateTimeDDMMYYYY } from '@/lib/dates'
import type { StockTransfer, StockTransferItem } from '@/lib/locationTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'

const STATUS_META: Record<string, { label: string; variant: 'secondary' | 'warning' | 'success' | 'destructive' }> = {
  requested: { label: 'Requested', variant: 'secondary' },
  in_transit: { label: 'In Transit', variant: 'warning' },
  received: { label: 'Received', variant: 'success' },
  received_with_mismatch: { label: 'Mismatch', variant: 'destructive' },
  cancelled: { label: 'Cancelled', variant: 'secondary' },
}

export function StockTransfersPage() {
  const queryClient = useQueryClient()
  const { locations, activeLocation } = useLocationContext()
  const variantsQuery = useEnrichedVariants()

  const [newOpen, setNewOpen] = useState(false)
  const [fromLoc, setFromLoc] = useState('')
  const [toLoc, setToLoc] = useState('')
  const [notes, setNotes] = useState('')
  const [variantId, setVariantId] = useState('')
  const [qty, setQty] = useState('1')

  const [receiveTarget, setReceiveTarget] = useState<StockTransfer | null>(null)
  const [recvQtys, setRecvQtys] = useState<Record<string, string>>({})
  const [recvReasons, setRecvReasons] = useState<Record<string, string>>({})

  const transfersQuery = useQuery({
    queryKey: ['stock_transfers'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stock_transfers')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as StockTransfer[]
    },
  })

  const itemsQuery = useQuery({
    queryKey: ['stock_transfer_items'],
    queryFn: async () => {
      const { data, error } = await supabase.from('stock_transfer_items').select('*')
      if (error) throw error
      return data as StockTransferItem[]
    },
  })

  const createTransfer = useMutation({
    mutationFn: async () => {
      if (!fromLoc || !toLoc) throw new Error('Select source and destination showrooms')
      if (fromLoc === toLoc) throw new Error('Source and destination must be different')
      if (!variantId) throw new Error('Select a product variant')
      const nQty = Number(qty)
      if (!Number.isFinite(nQty) || nQty <= 0) throw new Error('Enter a valid quantity > 0')
      const { error } = await supabase.rpc('create_stock_transfer', {
        p_from_location_id: fromLoc,
        p_to_location_id: toLoc,
        p_notes: notes.trim(),
        p_items: [{ variant_id: variantId, requested_qty: nQty }],
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['stock_transfers'] }),
        queryClient.invalidateQueries({ queryKey: ['stock_transfer_items'] }),
      ])
      setNewOpen(false)
      setNotes('')
      toast.success('Stock transfer requested')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const sendTransfer = useMutation({
    mutationFn: async (transferId: string) => {
      const { error } = await supabase.rpc('send_stock_transfer', {
        p_transfer_id: transferId,
        p_items: null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['stock_transfers'] }),
        queryClient.invalidateQueries({ queryKey: ['stock_transfer_items'] }),
        queryClient.invalidateQueries({ queryKey: ['variants_enriched'] }),
      ])
      toast.success('Transfer dispatched (stock deducted from source)')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const receiveTransfer = useMutation({
    mutationFn: async () => {
      if (!receiveTarget) return
      const items = (itemsQuery.data ?? []).filter((i) => i.transfer_id === receiveTarget.id)
      const payload = items.map((i) => ({
        item_id: i.id,
        received_qty: Number(recvQtys[i.id] ?? i.sent_qty),
        mismatch_reason: recvReasons[i.id] ?? '',
      }))
      const { error } = await supabase.rpc('receive_stock_transfer', {
        p_transfer_id: receiveTarget.id,
        p_items: payload,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['stock_transfers'] }),
        queryClient.invalidateQueries({ queryKey: ['stock_transfer_items'] }),
        queryClient.invalidateQueries({ queryKey: ['variants_enriched'] }),
      ])
      setReceiveTarget(null)
      toast.success('Transfer received into destination stock')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const locMap = new Map(locations.map((l) => [l.id, l]))
  const varMap = new Map((variantsQuery.data ?? []).map((v) => [v.id, v]))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Stock Transfers</h1>
          <p className="text-sm text-muted-foreground">
            Request, dispatch, and receive inventory between showrooms &amp; central workshop with mismatch tracking.
          </p>
        </div>
        <Button
          onClick={() => {
            setFromLoc(activeLocation?.id ?? locations[0]?.id ?? '')
            setToLoc(locations.find((l) => l.id !== (activeLocation?.id ?? locations[0]?.id))?.id ?? '')
            setVariantId(variantsQuery.data?.[0]?.id ?? '')
            setNewOpen(true)
          }}
          disabled={locations.length < 2}
        >
          <Plus className="h-4 w-4" /> New Transfer
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ArrowRightLeft className="h-4 w-4 text-primary" /> Transfer Ledger
          </CardTitle>
          <CardDescription>
            Sending deducts from source showroom; receiving credits destination showroom.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {transfersQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={4} /></div>
          ) : transfersQuery.error ? (
            <div className="p-6"><ErrorState message={(transfersQuery.error as Error).message} /></div>
          ) : (transfersQuery.data ?? []).length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No stock transfers yet"
                description="Create a transfer to move garments or fabric between your showrooms and central workshop."
              />
            </div>
          ) : (
            <div className="divide-y divide-border">
              {(transfersQuery.data ?? []).map((tr) => {
                const from = locMap.get(tr.from_location_id)
                const to = locMap.get(tr.to_location_id)
                const items = (itemsQuery.data ?? []).filter((i) => i.transfer_id === tr.id)
                const meta = STATUS_META[tr.status] ?? STATUS_META.requested
                return (
                  <div key={tr.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sm">{tr.transfer_no}</span>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                        <span className="text-xs text-muted-foreground">{formatDateTimeDDMMYYYY(tr.created_at)}</span>
                      </div>
                      <div className="text-sm font-medium">
                        {from?.name ?? 'Source'} <span className="text-muted-foreground">→</span> {to?.name ?? 'Destination'}
                      </div>
                      <div className="text-xs text-muted-foreground space-y-0.5">
                        {items.map((it) => {
                          const v = varMap.get(it.variant_id)
                          return (
                            <div key={it.id}>
                              {v?.product_name ?? 'Item'} ({v?.sku}) — Req: {it.requested_qty}
                              {tr.status !== 'requested' && ` · Sent: ${it.sent_qty}`}
                              {(tr.status === 'received' || tr.status === 'received_with_mismatch') && ` · Recv: ${it.received_qty}`}
                              {it.mismatch_qty !== 0 && (
                                <span className="ml-1 text-destructive font-semibold">
                                  (Mismatch {it.mismatch_qty}: {it.mismatch_reason || 'No reason'})
                                </span>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {tr.status === 'requested' && (
                        <Button size="sm" onClick={() => sendTransfer.mutate(tr.id)} disabled={sendTransfer.isPending}>
                          <Send className="h-3.5 w-3.5" /> Send Stock
                        </Button>
                      )}
                      {tr.status === 'in_transit' && (
                        <Button
                          size="sm"
                          onClick={() => {
                            const initQ: Record<string, string> = {}
                            items.forEach((i) => { initQ[i.id] = String(i.sent_qty) })
                            setRecvQtys(initQ)
                            setRecvReasons({})
                            setReceiveTarget(tr)
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Receive Stock
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* New Transfer Dialog */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Truck className="h-4 w-4 text-primary" /> Request Stock Transfer</DialogTitle>
            <DialogDescription>Move ready-made garments, fabric (metres), or accessories.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>From Showroom</Label>
                <Select value={fromLoc} onValueChange={setFromLoc}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {locations.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>To Showroom</Label>
                <Select value={toLoc} onValueChange={setToLoc}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {locations.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Item Variant</Label>
              <Select value={variantId} onValueChange={setVariantId}>
                <SelectTrigger><SelectValue placeholder="Choose variant" /></SelectTrigger>
                <SelectContent>
                  {(variantsQuery.data ?? []).map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.product_name} ({v.sku}) — {v.on_hand_qty} {v.unit}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Quantity</Label>
              <Input type="number" step="0.25" min="0.01" value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Notes (optional)</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Urgent bridal stock" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={() => createTransfer.mutate()} disabled={createTransfer.isPending}>
              {createTransfer.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Receive Transfer Dialog (with Mismatch reason) */}
      <Dialog open={Boolean(receiveTarget)} onOpenChange={(o) => !o && setReceiveTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Receive Transfer — {receiveTarget?.transfer_no}</DialogTitle>
            <DialogDescription>Confirm received quantities. Enter a reason if any quantity differs from sent.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {(itemsQuery.data ?? [])
              .filter((i) => i.transfer_id === receiveTarget?.id)
              .map((it) => {
                const v = varMap.get(it.variant_id)
                const rQty = Number(recvQtys[it.id] ?? it.sent_qty)
                const isMismatch = rQty !== it.sent_qty
                return (
                  <div key={it.id} className="space-y-2 rounded-lg border border-border p-3">
                    <div className="text-sm font-semibold">{v?.product_name} ({v?.sku})</div>
                    <div className="text-xs text-muted-foreground">Sent: {it.sent_qty} {v?.unit}</div>
                    <div className="space-y-1">
                      <Label className="text-xs">Received Qty</Label>
                      <Input
                        type="number"
                        step="0.25"
                        value={recvQtys[it.id] ?? ''}
                        onChange={(e) => setRecvQtys((prev) => ({ ...prev, [it.id]: e.target.value }))}
                      />
                    </div>
                    {isMismatch && (
                      <div className="space-y-1">
                        <Label className="text-xs text-destructive">Mismatch Reason</Label>
                        <Input
                          placeholder="e.g. 1 piece damaged in transit"
                          value={recvReasons[it.id] ?? ''}
                          onChange={(e) => setRecvReasons((prev) => ({ ...prev, [it.id]: e.target.value }))}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiveTarget(null)}>Cancel</Button>
            <Button onClick={() => receiveTransfer.mutate()} disabled={receiveTransfer.isPending}>
              Confirm Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
