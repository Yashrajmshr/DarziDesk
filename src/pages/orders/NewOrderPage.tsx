import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAssignableStaff } from '@/hooks/useOrders'
import { todayISO } from '@/lib/dates'
import { rupeesToPaise } from '@/lib/money'
import type { Customer, MeasurementSet } from '@/lib/customerTypes'
import type { OrderType } from '@/lib/orderTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SignaturePad } from '@/components/orders/SignaturePad'

interface DraftJob {
  order_type: OrderType
  garment_name: string
  priority: 'normal' | 'urgent'
  trial_date: string
  due_date: string
  unit_price: string
  assigned_staff_id: string
  measurement_set_id: string
  notes: string
  stains: string
  tears: string
  missing_buttons: string
  other_notes: string
  signatureDataUrl: string | null
}

function emptyJob(): DraftJob {
  return {
    order_type: 'stitching',
    garment_name: '',
    priority: 'normal',
    trial_date: '',
    due_date: todayISO(),
    unit_price: '0',
    assigned_staff_id: 'none',
    measurement_set_id: 'none',
    notes: '',
    stains: '',
    tears: '',
    missing_buttons: '',
    other_notes: '',
    signatureDataUrl: null,
  }
}

export function NewOrderPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const staffQuery = useAssignableStaff()

  const [customerId, setCustomerId] = useState('')
  const [orderNotes, setOrderNotes] = useState('')
  const [jobs, setJobs] = useState<DraftJob[]>([emptyJob()])

  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('customers').select('*').order('name')
      if (error) throw error
      return data as Customer[]
    },
  })

  const measSetsQuery = useQuery({
    queryKey: ['measurement_sets_for_order', customerId],
    enabled: Boolean(customerId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('measurement_sets')
        .select('*')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as MeasurementSet[]
    },
  })

  const uploadSignature = async (dataUrl: string, idx: number) => {
    const res = await fetch(dataUrl)
    const blob = await res.blob()
    const path = `sig-${Date.now()}-${idx}.png`
    const { error } = await supabase.storage.from('intake-signatures').upload(path, blob, { contentType: 'image/png' })
    if (error) throw error
    const { data: pub } = supabase.storage.from('intake-signatures').getPublicUrl(path)
    return { path, url: pub.publicUrl }
  }

  const createOrder = useMutation({
    mutationFn: async () => {
      if (!customerId) throw new Error('Select a customer')
      for (const j of jobs) {
        if (j.garment_name.trim().length < 2) throw new Error('Enter garment name for every job')
        if (!j.due_date) throw new Error('Select due date for every job')
      }

      const payloadJobs = await Promise.all(
        jobs.map(async (j, idx) => {
          let sigPath = ''
          let sigUrl = ''
          if (j.signatureDataUrl) {
            const uploaded = await uploadSignature(j.signatureDataUrl, idx)
            sigPath = uploaded.path
            sigUrl = uploaded.url
          }
          const hasIntake = j.stains || j.tears || j.missing_buttons || j.other_notes || sigUrl
          return {
            order_type: j.order_type,
            garment_name: j.garment_name.trim(),
            priority: j.priority,
            trial_date: j.trial_date || null,
            due_date: j.due_date,
            unit_price_paise: rupeesToPaise(j.unit_price),
            tax_rate_bps: 1800,
            assigned_staff_id: j.assigned_staff_id === 'none' ? null : j.assigned_staff_id,
            measurement_set_id: j.measurement_set_id === 'none' ? null : j.measurement_set_id,
            notes: j.notes,
            intake: hasIntake
              ? {
                  stains: j.stains,
                  tears: j.tears,
                  missing_buttons: j.missing_buttons,
                  other_notes: j.other_notes,
                  signature_storage_path: sigPath,
                  signature_url: sigUrl,
                }
              : null,
          }
        }),
      )

      const { data, error } = await supabase.rpc('create_service_order', {
        p_customer_id: customerId,
        p_notes: orderNotes,
        p_jobs: payloadJobs,
      })
      if (error) throw error
      return data as { order_id: string; order_no: string; job_ids: string[] }
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['enriched_jobs'] })
      toast.success(`Order ${res.order_no} created with ${res.job_ids.length} garment tag(s)`)
      navigate(res.job_ids[0] ? `/orders/jobs/${res.job_ids[0]}` : '/orders')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const updateJob = (idx: number, patch: Partial<DraftJob>) => {
    setJobs((prev) => prev.map((j, i) => (i === idx ? { ...j, ...patch } : j)))
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <Link to="/orders" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Orders Board
        </Link>
        <h1 className="text-2xl font-bold tracking-tight mt-1">New Service Order</h1>
        <p className="text-sm text-muted-foreground">
          Mix new stitching, alteration &amp; dry-cleaning garments in one order. Each garment gets its own tag number &amp; QR code.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Customer &amp; Order Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Customer *</Label>
            <Select value={customerId} onValueChange={setCustomerId}>
              <SelectTrigger><SelectValue placeholder="Choose customer" /></SelectTrigger>
              <SelectContent>
                {(customersQuery.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name} · {c.phone}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Order Notes</Label>
            <Input value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder="Wedding pickup, packing notes..." />
          </div>
        </CardContent>
      </Card>

      {jobs.map((job, idx) => (
        <Card key={idx}>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">Garment #{idx + 1}</CardTitle>
              <CardDescription>Gets its own tag number, QR code &amp; stage timeline.</CardDescription>
            </div>
            {jobs.length > 1 && (
              <Button type="button" variant="ghost" size="icon" onClick={() => setJobs((p) => p.filter((_, i) => i !== idx))}>
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Service Type</Label>
                <Select value={job.order_type} onValueChange={(v) => updateJob(idx, { order_type: v as OrderType })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stitching">New Stitching</SelectItem>
                    <SelectItem value="alteration">Alteration</SelectItem>
                    <SelectItem value="dry_clean">Dry Cleaning</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Garment Description *</Label>
                <Input
                  placeholder="e.g. Navy Linen Shirt / Silk Saree"
                  value={job.garment_name}
                  onChange={(e) => updateJob(idx, { garment_name: e.target.value })}
                />
              </div>

              <div className="space-y-1">
                <Label>Trial Date</Label>
                <Input type="date" value={job.trial_date} onChange={(e) => updateJob(idx, { trial_date: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Due Date *</Label>
                <Input type="date" value={job.due_date} onChange={(e) => updateJob(idx, { due_date: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Service Charge (₹)</Label>
                <Input type="number" step="0.01" value={job.unit_price} onChange={(e) => updateJob(idx, { unit_price: e.target.value })} />
              </div>

              <div className="space-y-1">
                <Label>Assign Staff</Label>
                <Select value={job.assigned_staff_id} onValueChange={(v) => updateJob(idx, { assigned_staff_id: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {(staffQuery.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.full_name} ({s.staff_specialty || s.role})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label>Measurement Version</Label>
                <Select value={job.measurement_set_id} onValueChange={(v) => updateJob(idx, { measurement_set_id: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None / Not needed</SelectItem>
                    {(measSetsQuery.data ?? []).map((m) => (
                      <SelectItem key={m.id} value={m.id}>v{m.version_no} ({m.fit_preference} fit)</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label>Priority</Label>
                <Select value={job.priority} onValueChange={(v) => updateJob(idx, { priority: v as 'normal' | 'urgent' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Tailoring / Cleaning Instructions</Label>
              <Textarea rows={2} value={job.notes} onChange={(e) => updateJob(idx, { notes: e.target.value })} placeholder="Collar style, fabric notes, delicate beads..." />
            </div>

            {/* Intake Condition & Customer Signature */}
            <div className="rounded-lg border border-dashed border-border p-3 space-y-3 bg-muted/20">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Intake Condition Record (Optional — recommended for Dry Clean &amp; Alteration)
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Stains</Label>
                  <Input value={job.stains} onChange={(e) => updateJob(idx, { stains: e.target.value })} placeholder="e.g. Oil spot on cuff" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Tears / Damage</Label>
                  <Input value={job.tears} onChange={(e) => updateJob(idx, { tears: e.target.value })} placeholder="e.g. Small snag at hem" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Missing Buttons</Label>
                  <Input value={job.missing_buttons} onChange={(e) => updateJob(idx, { missing_buttons: e.target.value })} placeholder="e.g. 1 cuff button loose" />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Customer Signature (acknowledging intake condition)</Label>
                <SignaturePad onChange={(dataUrl) => updateJob(idx, { signatureDataUrl: dataUrl })} height={100} />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={() => setJobs((p) => [...p, emptyJob()])}>
          <Plus className="h-4 w-4" /> Add Another Garment
        </Button>
        <Button size="lg" onClick={() => createOrder.mutate()} disabled={createOrder.isPending}>
          {createOrder.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Book Order &amp; Generate Tags ({jobs.length})
        </Button>
      </div>
    </div>
  )
}
