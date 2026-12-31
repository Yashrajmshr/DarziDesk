import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Printer, Scissors, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useLocationContext } from '@/contexts/LocationContext'
import { useSettings } from '@/contexts/SettingsContext'
import { formatDateDDMMYYYY } from '@/lib/dates'
import type { Customer } from '@/lib/customerTypes'
import type { CustomerFabric } from '@/lib/operationsTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, LoadingState } from '@/components/common/StateViews'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function CustomerFabricPage() {
  const queryClient = useQueryClient()
  const { activeLocation, activeLocationId, locations } = useLocationContext()
  const { shopName } = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)

  const [newOpen, setNewOpen] = useState(false)
  const [customerId, setCustomerId] = useState('')
  const [desc, setDesc] = useState('')
  const [colour, setColour] = useState('')
  const [metres, setMetres] = useState('2.5')
  const [notes, setNotes] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)

  const [moveTarget, setMoveTarget] = useState<CustomerFabric | null>(null)
  const [moveType, setMoveType] = useState<'used' | 'wasted' | 'returned'>('used')
  const [moveMetres, setMoveMetres] = useState('')
  const [moveNote, setMoveNote] = useState('')

  const [printTarget, setPrintTarget] = useState<CustomerFabric | null>(null)

  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('customers').select('id, name, phone').order('name')
      if (error) throw error
      return data as Pick<Customer, 'id' | 'name' | 'phone'>[]
    },
  })

  const fabricsQuery = useQuery({
    queryKey: ['customer_fabrics', activeLocationId],
    queryFn: async () => {
      let q = supabase.from('customer_fabrics').select('*').order('created_at', { ascending: false })
      if (activeLocationId && activeLocationId !== 'all') q = q.eq('location_id', activeLocationId)
      const { data, error } = await q
      if (error) throw error
      return data as CustomerFabric[]
    },
  })

  const createFabric = useMutation({
    mutationFn: async () => {
      const locId = activeLocation?.id ?? locations[0]?.id
      if (!locId) throw new Error('Select a showroom')
      if (!customerId) throw new Error('Select a customer')
      if (desc.trim().length < 2) throw new Error('Enter fabric description')

      let path = ''
      let url = ''
      if (photoFile) {
        path = `cfab-${Date.now()}-${photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
        const { error: upErr } = await supabase.storage.from('customer-fabric-photos').upload(path, photoFile)
        if (upErr) throw upErr
        url = supabase.storage.from('customer-fabric-photos').getPublicUrl(path).data.publicUrl
      }

      const { error } = await supabase.rpc('create_customer_fabric', {
        p_location_id: locId,
        p_customer_id: customerId,
        p_job_id: null,
        p_description: desc.trim(),
        p_colour: colour.trim(),
        p_metres_received: Number(metres),
        p_photo_path: path,
        p_photo_url: url,
        p_notes: notes.trim(),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['customer_fabrics'] })
      setNewOpen(false)
      setDesc('')
      setColour('')
      setNotes('')
      setPhotoFile(null)
      toast.success('Customer fabric receipt created')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const recordMove = useMutation({
    mutationFn: async () => {
      if (!moveTarget) return
      const { error } = await supabase.rpc('record_customer_fabric_movement', {
        p_fabric_id: moveTarget.id,
        p_event_type: moveType,
        p_metres: Number(moveMetres),
        p_note: moveNote.trim(),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['customer_fabrics'] })
      setMoveTarget(null)
      setMoveMetres('')
      setMoveNote('')
      toast.success('Fabric balance updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const custMap = new Map((customersQuery.data ?? []).map((c) => [c.id, c]))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customer&apos;s Own Fabric</h1>
          <p className="text-sm text-muted-foreground">
            Track metres brought by customers (used, wasted, returned) with printed receipts — kept separate from shop stock.
          </p>
        </div>
        <Button onClick={() => setNewOpen(true)}>
          <Plus className="h-4 w-4" /> Receive Customer Fabric
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Scissors className="h-4 w-4 text-primary" /> Fabric Receipts
          </CardTitle>
          <CardDescription>Zero impact on shop inventory ledger.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {fabricsQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={4} /></div>
          ) : (fabricsQuery.data ?? []).length === 0 ? (
            <div className="p-6">
              <EmptyState title="No customer fabric logged" description="Log fabric brought in by a customer for custom stitching." />
            </div>
          ) : (
            <div className="divide-y divide-border">
              {(fabricsQuery.data ?? []).map((f) => {
                const cust = custMap.get(f.customer_id)
                return (
                  <div key={f.id} className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sm">{f.receipt_no}</span>
                        <span className="font-semibold text-sm">{f.fabric_description}</span>
                        {f.colour && <Badge variant="outline">{f.colour}</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {cust ? `${cust.name} (${cust.phone})` : 'Customer'} · {formatDateDDMMYYYY(f.created_at)}
                      </div>
                      <div className="text-xs tabular-nums">
                        Received: <strong>{f.metres_received} m</strong> · Used: {f.metres_used} m · Wasted: {f.metres_wasted} m · Returned: {f.metres_returned} m ·{' '}
                        <Badge variant={f.metres_balance > 0 ? 'default' : 'secondary'}>Balance: {f.metres_balance} m</Badge>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => setPrintTarget(f)}>
                        <Printer className="h-3.5 w-3.5" /> Receipt
                      </Button>
                      {f.metres_balance > 0 && (
                        <Button size="sm" onClick={() => { setMoveTarget(f); setMoveMetres(String(f.metres_balance)) }}>
                          Update Used/Returned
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

      {/* Receive Fabric Dialog */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Receive Customer&apos;s Own Fabric</DialogTitle>
            <DialogDescription>Generates a printable receipt separate from shop inventory.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Customer *</Label>
              <Select value={customerId} onValueChange={setCustomerId}>
                <SelectTrigger><SelectValue placeholder="Choose customer" /></SelectTrigger>
                <SelectContent>
                  {(customersQuery.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name} ({c.phone})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Fabric Description *</Label>
              <Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Customer silk brocade 44in" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Colour</Label>
                <Input value={colour} onChange={(e) => setColour(e.target.value)} placeholder="Emerald" />
              </div>
              <div className="space-y-1">
                <Label>Metres Received *</Label>
                <Input type="number" step="0.1" min="0.1" value={metres} onChange={(e) => setMetres(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Photo (optional)</Label>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> {photoFile ? photoFile.name : 'Upload Fabric Photo'}
              </Button>
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={() => createFabric.mutate()} disabled={createFabric.isPending}>
              {createFabric.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save &amp; Generate Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Update Used/Wasted/Returned Dialog */}
      <Dialog open={Boolean(moveTarget)} onOpenChange={(o) => !o && setMoveTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Update Fabric — {moveTarget?.receipt_no}</DialogTitle>
            <DialogDescription>Balance remaining: {moveTarget?.metres_balance} m</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Action</Label>
              <Select value={moveType} onValueChange={(v) => setMoveType(v as 'used' | 'wasted' | 'returned')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="used">Used in Stitching</SelectItem>
                  <SelectItem value="wasted">Wasted / Cutting Scrap</SelectItem>
                  <SelectItem value="returned">Returned to Customer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Metres *</Label>
              <Input type="number" step="0.05" min="0.05" value={moveMetres} onChange={(e) => setMoveMetres(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Note</Label>
              <Input value={moveNote} onChange={(e) => setMoveNote(e.target.value)} placeholder="Optional note" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoveTarget(null)}>Cancel</Button>
            <Button onClick={() => recordMove.mutate()} disabled={recordMove.isPending}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Printable Receipt */}
      <PrintPreviewModal
        open={Boolean(printTarget)}
        onOpenChange={(o) => !o && setPrintTarget(null)}
        title={`Customer Fabric Receipt — ${printTarget?.receipt_no ?? ''}`}
        defaultSize="80mm"
        availableSizes={['80mm', '58mm', 'a5']}
      >
        {() =>
          printTarget ? (
            <div className="space-y-2 text-xs text-slate-900">
              <div className="border-b border-dashed border-slate-400 pb-2 text-center">
                <div className="text-sm font-bold">{shopName}</div>
                <div className="text-[11px] uppercase">Customer&apos;s Own Fabric Receipt</div>
              </div>
              <div className="font-mono font-bold">{printTarget.receipt_no}</div>
              <div>Date: {formatDateDDMMYYYY(printTarget.created_at)}</div>
              <div>Customer: {custMap.get(printTarget.customer_id)?.name ?? '—'}</div>
              <div>Fabric: {printTarget.fabric_description} {printTarget.colour ? `(${printTarget.colour})` : ''}</div>
              <div className="border-t border-dashed border-slate-400 pt-2 space-y-0.5 tabular-nums">
                <div>Received: {printTarget.metres_received} m</div>
                <div>Used: {printTarget.metres_used} m</div>
                <div>Wasted: {printTarget.metres_wasted} m</div>
                <div>Returned: {printTarget.metres_returned} m</div>
                <div className="font-bold">Balance: {printTarget.metres_balance} m</div>
              </div>
            </div>
          ) : null
        }
      </PrintPreviewModal>
    </div>
  )
}
