import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/lib/roles'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { formatPaise } from '@/lib/money'
import type { Vendor, VendorDispatch } from '@/lib/orderTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'

export function VendorsPage() {
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const canViewCosts = hasPermission(profile?.role, 'view_cost_prices')

  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [serviceType, setServiceType] = useState<Vendor['service_type']>('embroidery')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')

  const vendorsQuery = useQuery({
    queryKey: ['vendors'],
    queryFn: async () => {
      const { data, error } = await supabase.from('vendors').select('*').order('name')
      if (error) throw error
      return data as Vendor[]
    },
  })

  const dispatchesQuery = useQuery({
    queryKey: ['vendor_dispatches', canViewCosts],
    queryFn: async () => {
      const { data, error } = await supabase.from('vendor_dispatches').select('*').order('sent_date', { ascending: false })
      if (error) throw error
      let costMap = new Map<string, number>()
      if (canViewCosts) {
        const c = await supabase.from('vendor_dispatch_costs').select('*')
        if (!c.error && c.data) {
          costMap = new Map(c.data.map((r: { dispatch_id: string; cost_paise: number }) => [r.dispatch_id, r.cost_paise]))
        }
      }
      return (data as VendorDispatch[]).map((d) => ({ ...d, cost_paise: canViewCosts ? (costMap.get(d.id) ?? 0) : null }))
    },
  })

  const addVendor = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 2) throw new Error('Enter vendor name')
      const { error } = await supabase.from('vendors').insert({ name: name.trim(), service_type: serviceType, phone, address })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['vendors'] })
      setOpen(false)
      setName('')
      setPhone('')
      setAddress('')
      toast.success('Vendor added')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const markReturned = useMutation({
    mutationFn: async (dispatchId: string) => {
      const { error } = await supabase.rpc('mark_vendor_returned', { p_dispatch_id: dispatchId })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['vendor_dispatches'] })
      toast.success('Marked returned from vendor')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const vendorMap = new Map((vendorsQuery.data ?? []).map((v) => [v.id, v]))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Outside Vendors</h1>
          <p className="text-sm text-muted-foreground">Track embroidery, dyeing &amp; external dry-clean dispatches.</p>
        </div>
        <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add Vendor</Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Active &amp; Past Dispatches</CardTitle>
          <CardDescription>Sent date, due date, return date{canViewCosts ? ' & vendor cost' : ''}.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {dispatchesQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={3} /></div>
          ) : dispatchesQuery.error ? (
            <div className="p-6"><ErrorState message={(dispatchesQuery.error as Error).message} /></div>
          ) : (dispatchesQuery.data ?? []).length === 0 ? (
            <div className="p-6"><EmptyState title="No vendor dispatches" description="Send a garment to a vendor from its Job Detail page." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Vendor</th>
                    <th className="px-4 py-3">Work</th>
                    <th className="px-4 py-3">Sent / Due</th>
                    {canViewCosts && <th className="px-4 py-3 text-right">Cost</th>}
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(dispatchesQuery.data ?? []).map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-3 font-medium">{vendorMap.get(d.vendor_id)?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{d.work_description || '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        Sent {formatDateDDMMYYYY(d.sent_date)} · Due {formatDateDDMMYYYY(d.due_date)}
                      </td>
                      {canViewCosts && (
                        <td className="px-4 py-3 text-right font-medium">{d.cost_paise !== null && d.cost_paise !== undefined ? formatPaise(d.cost_paise) : '—'}</td>
                      )}
                      <td className="px-4 py-3">
                        <Badge variant={d.status === 'returned' ? 'success' : 'warning'} className="capitalize">{d.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {d.status === 'sent' && (
                          <Button size="sm" variant="outline" onClick={() => markReturned.mutate(d.id)}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Returned
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Vendor Directory</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(vendorsQuery.data ?? []).map((v) => (
            <div key={v.id} className="rounded-lg border border-border p-3 text-sm space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{v.name}</span>
                <Badge variant="secondary" className="capitalize">{v.service_type.replace('_', ' ')}</Badge>
              </div>
              <div className="text-xs text-muted-foreground">{v.phone || 'No phone'}</div>
              <div className="text-xs text-muted-foreground">{v.address || '—'}</div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Add Outside Vendor</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Name *</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="space-y-1">
              <Label>Service Type</Label>
              <Select value={serviceType} onValueChange={(v) => setServiceType(v as Vendor['service_type'])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="embroidery">Embroidery</SelectItem>
                  <SelectItem value="dry_clean">Dry Cleaning</SelectItem>
                  <SelectItem value="dyeing">Dyeing</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div className="space-y-1"><Label>Address</Label><Input value={address} onChange={(e) => setAddress(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => addVendor.mutate()} disabled={addVendor.isPending}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
