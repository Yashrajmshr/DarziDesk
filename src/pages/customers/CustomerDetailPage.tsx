import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2, Phone, Plus, Ruler, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from '@/lib/dates'
import { formatPaise } from '@/lib/money'
import type {
  Customer,
  CustomerMember,
  MeasurementSet,
  MeasurementTemplate,
} from '@/lib/customerTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>()
  const queryClient = useQueryClient()

  const [memberOpen, setMemberOpen] = useState(false)
  const [memberName, setMemberName] = useState('')
  const [memberRelation, setMemberRelation] = useState('Spouse')
  const [memberGender, setMemberGender] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [editNotes, setEditNotes] = useState('')
  const [editAddress, setEditAddress] = useState('')

  const customerQuery = useQuery({
    queryKey: ['customer', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.from('customers').select('*').eq('id', id!).single()
      if (error) throw error
      return data as Customer
    },
  })

  const membersQuery = useQuery({
    queryKey: ['customer_members', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customer_members')
        .select('*')
        .eq('customer_id', id!)
        .eq('is_active', true)
        .order('name')
      if (error) throw error
      return data as CustomerMember[]
    },
  })

  const setsQuery = useQuery({
    queryKey: ['measurement_sets', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('measurement_sets')
        .select('*')
        .eq('customer_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as MeasurementSet[]
    },
  })

  const templatesQuery = useQuery({
    queryKey: ['measurement_templates'],
    queryFn: async () => {
      const { data, error } = await supabase.from('measurement_templates').select('*').order('sort_order')
      if (error) throw error
      return data as MeasurementTemplate[]
    },
  })

  const duesQuery = useQuery({
    queryKey: ['customer_dues', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customer_dues_v')
        .select('total_due_paise, open_invoices_count')
        .eq('customer_id', id!)
        .maybeSingle()
      if (error) throw error
      return (data ?? { total_due_paise: 0, open_invoices_count: 0 }) as {
        total_due_paise: number
        open_invoices_count: number
      }
    },
  })

  const addMember = useMutation({
    mutationFn: async () => {
      if (!memberName.trim()) throw new Error('Enter family member name')
      const { error } = await supabase.from('customer_members').insert({
        customer_id: id!,
        name: memberName.trim(),
        relation: memberRelation.trim() || 'Family',
        gender: memberGender.trim(),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['customer_members', id] })
      setMemberName('')
      setMemberOpen(false)
      toast.success('Family member added')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const saveProfile = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('customers')
        .update({ address: editAddress, notes: editNotes })
        .eq('id', id!)
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['customer', id] })
      setEditOpen(false)
      toast.success('Customer updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  if (customerQuery.isLoading) return <LoadingState rows={5} />
  if (customerQuery.error) return <ErrorState message={(customerQuery.error as Error).message} />
  const customer = customerQuery.data
  if (!customer) return <EmptyState title="Customer not found" description="Check the link and try again." />

  const tplMap = new Map((templatesQuery.data ?? []).map((t) => [t.id, t]))
  const memberMap = new Map((membersQuery.data ?? []).map((m) => [m.id, m]))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link to="/customers" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Customers
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{customer.name}</h1>
            {customer.is_demo && <Badge variant="warning">Demo</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-mono">
              <Phone className="h-3.5 w-3.5" /> {customer.phone}
            </span>
            <span>Joined {formatDateDDMMYYYY(customer.created_at)}</span>
            {customer.whatsapp_opt_in && <Badge variant="success">WhatsApp Opt-in</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setEditAddress(customer.address)
              setEditNotes(customer.notes)
              setEditOpen(true)
            }}
          >
            Edit Details
          </Button>
          <Button asChild>
            <Link to={`/customers/${customer.id}/measurements`}>
              <Ruler className="h-4 w-4" /> Take Measurements
            </Link>
          </Button>
        </div>
      </div>

      {/* Info & Family Members */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Profile &amp; Notes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Address</div>
              <div>{customer.address || 'Not recorded'}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Notes</div>
              <div>{customer.notes || '—'}</div>
            </div>
            {customer.gstin && (
              <div>
                <div className="text-xs text-muted-foreground">GSTIN</div>
                <div className="font-mono text-xs">{customer.gstin}</div>
              </div>
            )}
            <div className="pt-2 border-t border-border">
              <div className="text-xs text-muted-foreground">Pending Dues</div>
              <div className={`text-lg font-bold ${(duesQuery.data?.total_due_paise ?? 0) > 0 ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {formatPaise(duesQuery.data?.total_due_paise ?? 0)}
              </div>
              {(duesQuery.data?.open_invoices_count ?? 0) > 0 && (
                <Link to="/invoices" className="text-[11px] font-medium text-primary hover:underline">
                  {duesQuery.data?.open_invoices_count} unpaid invoice(s) →
                </Link>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" /> Family Members
              </CardTitle>
              <CardDescription>Each family member keeps their own versioned measurement sets.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => setMemberOpen(true)}>
              <UserPlus className="h-4 w-4" /> Add Member
            </Button>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <div className="font-medium">{customer.name} <Badge variant="secondary">Primary</Badge></div>
                  <div className="text-xs text-muted-foreground">Account holder</div>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link to={`/customers/${customer.id}/measurements`}>
                    <Ruler className="h-3.5 w-3.5" /> Measurements
                  </Link>
                </Button>
              </div>
              {(membersQuery.data ?? []).map((m) => (
                <div key={m.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <div className="font-medium">{m.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {[m.relation, m.gender].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link to={`/customers/${customer.id}/measurements?member=${m.id}`}>
                      <Ruler className="h-3.5 w-3.5" /> Measurements
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Measurement History */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Saved Measurement Versions</CardTitle>
            <CardDescription>Immutable dated snapshots — never overwritten.</CardDescription>
          </div>
          <Button size="sm" variant="outline" asChild>
            <Link to={`/customers/${customer.id}/measurements`}>
              <Plus className="h-4 w-4" /> New Version
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {(setsQuery.data ?? []).length === 0 ? (
            <EmptyState
              title="No measurements saved yet"
              description="Record measurements using the interactive body diagram."
              action={
                <Button asChild><Link to={`/customers/${customer.id}/measurements`}>Take Measurements</Link></Button>
              }
            />
          ) : (
            <div className="divide-y divide-border text-sm">
              {(setsQuery.data ?? []).map((s) => {
                const tpl = tplMap.get(s.template_id)
                const mem = s.member_id ? memberMap.get(s.member_id) : null
                return (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <div className="flex items-center gap-2 font-medium">
                        <span>{tpl?.name ?? 'Garment'}</span>
                        <Badge variant="default">v{s.version_no}</Badge>
                        <Badge variant="outline" className="capitalize">{s.fit_preference} fit</Badge>
                        {mem && <Badge variant="secondary">{mem.name}</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatDateTimeDDMMYYYY(s.created_at)} {s.notes ? `· ${s.notes}` : ''}
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" asChild>
                      <Link to={`/customers/${customer.id}/measurements?template=${s.template_id}${s.member_id ? `&member=${s.member_id}` : ''}`}>
                        View / Compare
                      </Link>
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Family Member Dialog */}
      <Dialog open={memberOpen} onOpenChange={setMemberOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Family Member</DialogTitle>
            <DialogDescription>Under {customer.name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Name *</Label><Input value={memberName} onChange={(e) => setMemberName(e.target.value)} placeholder="Rohan Kulkarni" /></div>
            <div className="space-y-1"><Label>Relation</Label><Input value={memberRelation} onChange={(e) => setMemberRelation(e.target.value)} placeholder="Son / Spouse / Father" /></div>
            <div className="space-y-1"><Label>Gender (optional)</Label><Input value={memberGender} onChange={(e) => setMemberGender(e.target.value)} placeholder="Male / Female" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMemberOpen(false)}>Cancel</Button>
            <Button onClick={() => addMember.mutate()} disabled={addMember.isPending}>
              {addMember.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Notes/Address Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Edit Customer Details</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Address</Label><Textarea rows={2} value={editAddress} onChange={(e) => setEditAddress(e.target.value)} /></div>
            <div className="space-y-1"><Label>Notes</Label><Textarea rows={2} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button onClick={() => saveProfile.mutate()} disabled={saveProfile.isPending}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
