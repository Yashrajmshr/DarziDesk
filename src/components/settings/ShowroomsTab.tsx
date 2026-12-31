import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Loader2, MapPin, Plus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useLocationContext } from '@/contexts/LocationContext'
import type { ShopLocation, UserLocation } from '@/lib/locationTypes'
import type { Profile } from '@/lib/types'
import { ROLE_LABELS } from '@/lib/roles'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export function ShowroomsTab() {
  const queryClient = useQueryClient()
  const { refetchLocations } = useLocationContext()

  const [dlgOpen, setDlgOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [type, setType] = useState<'showroom' | 'workshop'>('showroom')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [gstin, setGstin] = useState('')
  const [stateCode, setStateCode] = useState('27')
  const [invoicePrefix, setInvoicePrefix] = useState('INV')
  const [orderPrefix, setOrderPrefix] = useState('ORD')
  const [tagPrefix, setTagPrefix] = useState('TAG')
  const [poPrefix, setPoPrefix] = useState('PO')

  const [assignUser, setAssignUser] = useState<Profile | null>(null)
  const [assignedIds, setAssignedIds] = useState<string[]>([])

  const locationsQuery = useQuery({
    queryKey: ['all_locations_admin'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('locations')
        .select('*')
        .order('is_default', { ascending: false })
        .order('name')
      if (error) throw error
      return data as ShopLocation[]
    },
  })

  const usersQuery = useQuery({
    queryKey: ['profiles_for_locations'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('full_name')
      if (error) throw error
      return data as Profile[]
    },
  })

  const userLocsQuery = useQuery({
    queryKey: ['user_locations_all'],
    queryFn: async () => {
      const { data, error } = await supabase.from('user_locations').select('*')
      if (error) throw error
      return data as UserLocation[]
    },
  })

  const openCreate = () => {
    setEditId(null)
    setName('')
    setCode('')
    setType('showroom')
    setAddress('')
    setPhone('')
    setGstin('')
    setStateCode('27')
    setInvoicePrefix('INV')
    setOrderPrefix('ORD')
    setTagPrefix('TAG')
    setPoPrefix('PO')
    setDlgOpen(true)
  }

  const openEdit = (loc: ShopLocation) => {
    setEditId(loc.id)
    setName(loc.name)
    setCode(loc.code)
    setType(loc.type)
    setAddress(loc.address)
    setPhone(loc.phone)
    setGstin(loc.gstin)
    setStateCode(loc.state_code)
    setInvoicePrefix(loc.invoice_prefix)
    setOrderPrefix(loc.order_prefix)
    setTagPrefix(loc.tag_prefix)
    setPoPrefix(loc.po_prefix)
    setDlgOpen(true)
  }

  const saveLocation = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 2) throw new Error('Enter showroom/workshop name')
      if (code.trim().length < 2) throw new Error('Enter short code (e.g. SHW-3)')
      const { error } = await supabase.rpc('upsert_location', {
        p_id: editId,
        p_name: name.trim(),
        p_code: code.trim().toUpperCase(),
        p_type: type,
        p_address: address.trim(),
        p_phone: phone.trim(),
        p_gstin: gstin.trim().toUpperCase(),
        p_state_code: stateCode.trim() || '27',
        p_invoice_prefix: invoicePrefix.trim().toUpperCase() || 'INV',
        p_order_prefix: orderPrefix.trim().toUpperCase() || 'ORD',
        p_tag_prefix: tagPrefix.trim().toUpperCase() || 'TAG',
        p_po_prefix: poPrefix.trim().toUpperCase() || 'PO',
        p_is_active: true,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['all_locations_admin'] })
      refetchLocations()
      setDlgOpen(false)
      toast.success('Showroom saved')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const saveAssignment = useMutation({
    mutationFn: async () => {
      if (!assignUser) return
      const { error } = await supabase.rpc('assign_user_locations', {
        p_user_id: assignUser.id,
        p_location_ids: assignedIds,
        p_primary_location_id: assignedIds[0] ?? null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['user_locations_all'] })
      setAssignUser(null)
      toast.success('Staff showroom access updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const locations = locationsQuery.data ?? []
  const userLocs = userLocsQuery.data ?? []

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" /> Showrooms &amp; Central Workshop
            </CardTitle>
            <CardDescription>
              Each showroom has its own stock, GSTIN, bill number series, and printer defaults.
            </CardDescription>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Showroom / Workshop
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {locations.map((loc) => (
            <div key={loc.id} className="flex flex-col justify-between rounded-xl border border-border bg-card/60 p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{loc.name}</span>
                  <div className="flex items-center gap-1">
                    <Badge variant={loc.type === 'workshop' ? 'warning' : 'default'}>
                      {loc.type === 'workshop' ? 'Workshop' : 'Showroom'}
                    </Badge>
                    {loc.is_demo && <Badge variant="secondary">Demo</Badge>}
                  </div>
                </div>
                <div className="font-mono text-xs text-muted-foreground">
                  Code: {loc.code} · Prefixes: {loc.invoice_prefix}/{loc.order_prefix}/{loc.tag_prefix}
                </div>
                <div className="flex items-start gap-1.5 text-xs text-muted-foreground pt-1">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{loc.address || 'No address'}</span>
                </div>
                {loc.gstin && <div className="font-mono text-[11px] text-muted-foreground">GSTIN: {loc.gstin}</div>}
              </div>
              <div className="mt-3 pt-3 border-t border-border/60 flex justify-end">
                <Button variant="outline" size="sm" onClick={() => openEdit(loc)}>
                  Edit Details
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Staff Showroom Assignment */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" /> Staff Showroom Access
          </CardTitle>
          <CardDescription>
            Owners can view all showrooms. Managers, Sales &amp; Staff see only their assigned showrooms (enforced by database RLS).
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border p-0">
          {(usersQuery.data ?? []).map((u) => {
            const uLocIds = userLocs.filter((ul) => ul.user_id === u.id).map((ul) => ul.location_id)
            const names = locations.filter((l) => uLocIds.includes(l.id)).map((l) => l.name)
            return (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5">
                <div>
                  <div className="font-semibold text-sm">{u.full_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {ROLE_LABELS[u.role]} ·{' '}
                    {u.role === 'owner'
                      ? 'All showrooms (Owner)'
                      : names.length > 0
                        ? names.join(', ')
                        : 'Default showroom only'}
                  </div>
                </div>
                {u.role !== 'owner' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setAssignUser(u)
                      setAssignedIds(uLocIds)
                    }}
                  >
                    Assign Showrooms
                  </Button>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>

      {/* Add / Edit Showroom Dialog */}
      <Dialog open={dlgOpen} onOpenChange={setDlgOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editId ? 'Edit Showroom / Workshop' : 'New Showroom / Workshop'}</DialogTitle>
            <DialogDescription>Configure address, GSTIN, and separate bill/order prefixes.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Name *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Andheri Flagship Showroom" />
            </div>
            <div className="space-y-1">
              <Label>Short Code *</Label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="SHW-3" className="font-mono uppercase" />
            </div>
            <div className="space-y-1">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as 'showroom' | 'workshop')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="showroom">Showroom</SelectItem>
                  <SelectItem value="workshop">Central Workshop</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>GSTIN</Label>
              <Input value={gstin} onChange={(e) => setGstin(e.target.value)} className="font-mono uppercase" />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Address</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Invoice Prefix</Label>
              <Input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} className="font-mono uppercase" />
            </div>
            <div className="space-y-1">
              <Label>Order Prefix</Label>
              <Input value={orderPrefix} onChange={(e) => setOrderPrefix(e.target.value)} className="font-mono uppercase" />
            </div>
            <div className="space-y-1">
              <Label>Tag Prefix</Label>
              <Input value={tagPrefix} onChange={(e) => setTagPrefix(e.target.value)} className="font-mono uppercase" />
            </div>
            <div className="space-y-1">
              <Label>State Code</Label>
              <Input value={stateCode} onChange={(e) => setStateCode(e.target.value)} className="font-mono" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDlgOpen(false)}>Cancel</Button>
            <Button onClick={() => saveLocation.mutate()} disabled={saveLocation.isPending}>
              {saveLocation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Staff Dialog */}
      <Dialog open={Boolean(assignUser)} onOpenChange={(o) => !o && setAssignUser(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Assign Showrooms — {assignUser?.full_name}</DialogTitle>
            <DialogDescription>Select which showrooms/workshops this user can access.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            {locations.map((loc) => {
              const checked = assignedIds.includes(loc.id)
              return (
                <label key={loc.id} className="flex items-center gap-2.5 rounded-lg border border-border p-2.5 cursor-pointer hover:bg-muted/40">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) setAssignedIds((prev) => [...prev, loc.id])
                      else setAssignedIds((prev) => prev.filter((x) => x !== loc.id))
                    }}
                    className="h-4 w-4 accent-primary"
                  />
                  <span className="text-sm font-medium">{loc.name}</span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">{loc.code}</span>
                </label>
              )
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignUser(null)}>Cancel</Button>
            <Button onClick={() => saveAssignment.mutate()} disabled={saveAssignment.isPending}>
              Save Access
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
