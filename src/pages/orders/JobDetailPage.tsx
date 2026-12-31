import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Loader2,
  Pause,
  Play,
  Printer,
  QrCode,
  RotateCcw,
  Send,
  Truck,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useSettings } from '@/contexts/SettingsContext'
import { hasPermission } from '@/lib/roles'
import { useAssignableStaff, useEnrichedJobs, useWorkflowStages } from '@/hooks/useOrders'
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from '@/lib/dates'
import { formatMeasurement } from '@/lib/units'
import { getJobStatusBadge, isBackwardStageMove, ORDER_TYPE_LABELS } from '@/lib/orderHelpers'
import type { JobEvent, JobIntakeCondition, JobPhoto, Vendor } from '@/lib/orderTypes'
import type { MeasurementField, MeasurementValue } from '@/lib/customerTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { QrCodeImg } from '@/components/print/QrCodeImg'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { profile } = useAuth()
  const { shopName, unit } = useSettings()
  const queryClient = useQueryClient()
  const photoRef = useRef<HTMLInputElement>(null)

  const canManage = hasPermission(profile?.role, 'manage_orders')
  const canViewVendorCosts = hasPermission(profile?.role, 'view_cost_prices')

  const [noteText, setNoteText] = useState('')
  const [reworkOpen, setReworkOpen] = useState(false)
  const [reworkStageId, setReworkStageId] = useState('')
  const [reworkReason, setReworkReason] = useState('')
  const [vendorOpen, setVendorOpen] = useState(false)
  const [vendorId, setVendorId] = useState('')
  const [vendorWork, setVendorWork] = useState('')
  const [vendorDue, setVendorDue] = useState('')
  const [vendorCost, setVendorCost] = useState('0')
  const [printMode, setPrintMode] = useState<'none' | 'job_card' | 'qr_tag' | 'intake' | 'delivery'>('none')
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  const jobsQuery = useEnrichedJobs()
  const stagesQuery = useWorkflowStages()
  const staffQuery = useAssignableStaff()

  const job = (jobsQuery.data ?? []).find((j) => j.id === id) ?? null
  const stages = (stagesQuery.data ?? []).filter((s) => s.order_type === job?.order_type && s.is_active)

  const eventsQuery = useQuery({
    queryKey: ['job_events', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('job_events')
        .select('*')
        .eq('job_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as JobEvent[]
    },
  })

  const intakeQuery = useQuery({
    queryKey: ['job_intake', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('job_intake_conditions')
        .select('*')
        .eq('job_id', id!)
        .maybeSingle()
      if (error) throw error
      return data as JobIntakeCondition | null
    },
  })

  const photosQuery = useQuery({
    queryKey: ['job_photos', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('job_photos')
        .select('*')
        .eq('job_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as JobPhoto[]
    },
  })

  const vendorsQuery = useQuery({
    queryKey: ['vendors'],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase.from('vendors').select('*').eq('is_active', true).order('name')
      if (error) throw error
      return data as Vendor[]
    },
  })

  // Fetch linked measurements (safe read-only policy for assigned staff!)
  const measQuery = useQuery({
    queryKey: ['job_measurements', job?.measurement_set_id],
    enabled: Boolean(job?.measurement_set_id),
    queryFn: async () => {
      const [valsRes, fieldsRes] = await Promise.all([
        supabase.from('measurement_values').select('*').eq('measurement_set_id', job!.measurement_set_id!),
        supabase.from('measurement_fields').select('*'),
      ])
      if (valsRes.error) throw valsRes.error
      if (fieldsRes.error) throw fieldsRes.error
      const fMap = new Map((fieldsRes.data as MeasurementField[]).map((f) => [f.id, f]))
      return (valsRes.data as MeasurementValue[]).map((v) => ({
        label: fMap.get(v.field_id)?.label ?? 'Measurement',
        value_in: Number(v.value_in),
      }))
    },
  })

  const transition = useMutation({
    mutationFn: async (params: { toStageId?: string | null; action: string; reason?: string; note?: string }) => {
      const { error } = await supabase.rpc('transition_job_stage', {
        p_job_id: id!,
        p_to_stage_id: params.toStageId ?? null,
        p_action: params.action,
        p_reason: params.reason ?? '',
        p_note: params.note ?? '',
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setNoteText('')
      setReworkOpen(false)
      setReworkReason('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['enriched_jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['job_events', id] }),
      ])
      toast.success('Job updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const assignStaff = useMutation({
    mutationFn: async (staffId: string) => {
      if (!job) return
      const { error } = await supabase.rpc('assign_job_staff', {
        p_job_id: job.id,
        p_stage_id: job.current_stage_id,
        p_staff_id: staffId,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['enriched_jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['job_events', id] }),
      ])
      toast.success('Staff assigned')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const sendToVendor = useMutation({
    mutationFn: async () => {
      if (!vendorId) throw new Error('Select a vendor')
      const { error } = await supabase.rpc('dispatch_to_vendor', {
        p_job_id: id!,
        p_vendor_id: vendorId,
        p_work_description: vendorWork,
        p_due_date: vendorDue || null,
        p_cost_paise: canViewVendorCosts ? Math.round(Number(vendorCost || 0) * 100) : 0,
        p_notes: '',
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setVendorOpen(false)
      setVendorWork('')
      setVendorCost('0')
      await queryClient.invalidateQueries({ queryKey: ['job_events', id] })
      toast.success('Dispatched to outside vendor')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !id) return
    setUploadingPhoto(true)
    try {
      const ext = file.name.split('.').pop() || 'jpg'
      const path = `${id}/${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from('job-photos').upload(path, file, { contentType: file.type })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('job-photos').getPublicUrl(path)
      const { error: dbErr } = await supabase.from('job_photos').insert({
        job_id: id,
        kind: 'progress',
        storage_path: path,
        public_url: pub.publicUrl,
        uploaded_by: profile?.id ?? null,
      })
      if (dbErr) throw dbErr
      await queryClient.invalidateQueries({ queryKey: ['job_photos', id] })
      toast.success('Photo added')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setUploadingPhoto(false)
      if (photoRef.current) photoRef.current.value = ''
    }
  }

  if (jobsQuery.isLoading || stagesQuery.isLoading) return <LoadingState rows={5} />
  if (jobsQuery.error) return <ErrorState message={(jobsQuery.error as Error).message} />
  if (!job) return <EmptyState title="Job not found" description="It may not exist or is not assigned to you." />

  const statusBadge = getJobStatusBadge({
    isOverdue: job.is_overdue,
    specialState: job.special_state,
    isTerminal: job.is_terminal,
  })
  const stageMap = new Map((stagesQuery.data ?? []).map((s) => [s.id, s.name]))
  const intake = intakeQuery.data

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1">
          <Link to={canManage ? '/orders' : '/my-jobs'} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{job.garment_name}</h1>
            <Badge variant="outline" className="font-mono">{job.tag_number}</Badge>
            <Badge variant="secondary">{ORDER_TYPE_LABELS[job.order_type]}</Badge>
            {statusBadge && <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            {job.customer_name} · Order {job.order_no} · Due <strong className={job.is_overdue ? 'text-destructive' : ''}>{formatDateDDMMYYYY(job.due_date)}</strong>
            {job.trial_date ? ` · Trial ${formatDateDDMMYYYY(job.trial_date)}` : ''}
          </p>
        </div>

        {/* Print Buttons — Tailor Job Card is ALWAYS price-free! */}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setPrintMode('qr_tag')}>
            <QrCode className="h-4 w-4" /> QR Tag
          </Button>
          <Button variant="outline" size="sm" onClick={() => setPrintMode('job_card')}>
            <Printer className="h-4 w-4" /> Job Card
          </Button>
          {canManage && (
            <>
              <Button variant="outline" size="sm" onClick={() => setPrintMode('intake')}>
                <Printer className="h-4 w-4" /> Intake Slip
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPrintMode('delivery')}>
                <Printer className="h-4 w-4" /> Delivery Slip
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Stage Strip & Controls */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Current Stage: {job.stage_name}</CardTitle>
              {job.rework_reason && (
                <CardDescription className="text-destructive font-medium mt-1">
                  Rework reason: {job.rework_reason}
                </CardDescription>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {job.special_state === 'on_hold' ? (
                <Button size="sm" variant="outline" onClick={() => transition.mutate({ action: 'resumed' })}>
                  <Play className="h-3.5 w-3.5" /> Resume
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => transition.mutate({ action: 'on_hold', reason: 'Paused by staff' })}>
                  <Pause className="h-3.5 w-3.5" /> Hold
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const earlier = stages.filter((s) => s.sort_order < job.stage_order)
                  setReworkStageId(earlier[earlier.length - 1]?.id ?? stages[0]?.id ?? '')
                  setReworkOpen(true)
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Rework
              </Button>
              {canManage && (
                <Button size="sm" variant="outline" onClick={() => setVendorOpen(true)}>
                  <Truck className="h-3.5 w-3.5" /> Send to Vendor
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {stages.map((s) => {
              const isCurrent = s.id === job.current_stage_id
              const isPast = s.sort_order < job.stage_order
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={isCurrent || transition.isPending}
                  onClick={() => {
                    if (isBackwardStageMove(job.stage_order, s.sort_order)) {
                      setReworkStageId(s.id)
                      setReworkOpen(true)
                    } else {
                      transition.mutate({ toStageId: s.id, action: 'stage_change' })
                    }
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    isCurrent
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : isPast
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-border bg-card text-muted-foreground hover:border-primary hover:text-foreground'
                  }`}
                >
                  {s.name}
                </button>
              )
            })}
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
              <Label className="text-xs">Assigned Staff for {job.stage_name}:</Label>
              <Select
                value={job.assigned_staff_id || 'none'}
                onValueChange={(sid) => sid !== 'none' && assignStaff.mutate(sid)}
              >
                <SelectTrigger className="h-9 w-56"><SelectValue placeholder="Assign staff" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {(staffQuery.data ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.full_name} ({s.staff_specialty || s.role})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Measurements, Intake, Photos */}
        <div className="lg:col-span-2 space-y-6">
          {job.notes && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Work Instructions</CardTitle></CardHeader>
              <CardContent className="text-sm">{job.notes}</CardContent>
            </Card>
          )}

          {job.measurement_set_id && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Attached Measurements ({unit})</CardTitle>
                <CardDescription className="text-xs">Read-only snapshot linked to this job</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {(measQuery.data ?? []).map((m, i) => (
                    <div key={i} className="rounded-lg border border-border px-3 py-2 text-xs flex justify-between">
                      <span className="text-muted-foreground">{m.label}</span>
                      <strong>{formatMeasurement(m.value_in, unit)}</strong>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {intake && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Intake Condition &amp; Signature</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="grid gap-2 sm:grid-cols-3 text-xs">
                  <div><span className="text-muted-foreground">Stains:</span> <strong>{intake.stains || 'None'}</strong></div>
                  <div><span className="text-muted-foreground">Tears:</span> <strong>{intake.tears || 'None'}</strong></div>
                  <div><span className="text-muted-foreground">Missing buttons:</span> <strong>{intake.missing_buttons || 'None'}</strong></div>
                </div>
                {intake.signature_url && (
                  <div className="pt-2">
                    <div className="text-[11px] text-muted-foreground mb-1">Customer Signature</div>
                    <img src={intake.signature_url} alt="Customer signature" className="h-16 rounded border border-border bg-white p-1" />
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Photos */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm">Job Photos</CardTitle>
              <div>
                <input ref={photoRef} type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                <Button size="sm" variant="outline" disabled={uploadingPhoto} onClick={() => photoRef.current?.click()}>
                  {uploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Add Photo
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {(photosQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No photos uploaded yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(photosQuery.data ?? []).map((ph) => (
                    <img key={ph.id} src={ph.public_url} alt={ph.kind} className="h-24 w-24 rounded-lg border border-border object-cover" />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: QR + Timeline */}
        <div className="space-y-6">
          <Card className="flex flex-col items-center p-4 text-center">
            <QrCodeImg value={job.tag_number} size={110} />
            <div className="mt-2 font-mono text-sm font-bold">{job.tag_number}</div>
            <div className="text-xs text-muted-foreground">Order {job.order_no}</div>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Timeline &amp; Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Add note..."
                  className="h-9"
                />
                <Button
                  size="sm"
                  disabled={!noteText.trim() || transition.isPending}
                  onClick={() => transition.mutate({ action: 'note', note: noteText.trim() })}
                >
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </div>

              <div className="space-y-3 border-l-2 border-border pl-3 text-xs">
                {(eventsQuery.data ?? []).map((ev) => (
                  <div key={ev.id} className="space-y-0.5">
                    <div className="font-semibold capitalize">
                      {ev.event_type.replace('_', ' ')}
                      {ev.to_stage_id ? ` → ${stageMap.get(ev.to_stage_id) ?? ''}` : ''}
                    </div>
                    {ev.reason && <div className="text-destructive">Reason: {ev.reason}</div>}
                    {ev.note && <div className="text-muted-foreground">{ev.note}</div>}
                    <div className="text-[10px] text-muted-foreground">
                      {ev.actor_name || 'Staff'} · {formatDateTimeDDMMYYYY(ev.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Rework Dialog */}
      <Dialog open={reworkOpen} onOpenChange={setReworkOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Return for Rework</DialogTitle>
            <DialogDescription>Select earlier stage and enter a reason.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Select value={reworkStageId} onValueChange={setReworkStageId}>
              <SelectTrigger><SelectValue placeholder="Choose stage" /></SelectTrigger>
              <SelectContent>
                {stages.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input value={reworkReason} onChange={(e) => setReworkReason(e.target.value)} placeholder="Rework reason (required)" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReworkOpen(false)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={!reworkStageId || reworkReason.trim().length < 3}
              onClick={() => transition.mutate({ toStageId: reworkStageId, action: 'rework', reason: reworkReason.trim() })}
            >
              Confirm Rework
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send to Outside Vendor Dialog */}
      <Dialog open={vendorOpen} onOpenChange={setVendorOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Send to Outside Vendor</DialogTitle>
            <DialogDescription>Track external embroidery or dry cleaning.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Select value={vendorId} onValueChange={setVendorId}>
              <SelectTrigger><SelectValue placeholder="Select vendor" /></SelectTrigger>
              <SelectContent>
                {(vendorsQuery.data ?? []).map((v) => (
                  <SelectItem key={v.id} value={v.id}>{v.name} ({v.service_type})</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input placeholder="Work description" value={vendorWork} onChange={(e) => setVendorWork(e.target.value)} />
            <Input type="date" value={vendorDue} onChange={(e) => setVendorDue(e.target.value)} />
            {canViewVendorCosts && (
              <Input type="number" step="0.01" placeholder="Vendor Cost (₹)" value={vendorCost} onChange={(e) => setVendorCost(e.target.value)} />
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVendorOpen(false)}>Cancel</Button>
            <Button onClick={() => sendToVendor.mutate()} disabled={sendToVendor.isPending}>Dispatch</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Printable Job Card (ALWAYS PRICE-FREE!), QR Tag, Intake Slip, Delivery Slip */}
      <PrintPreviewModal
        open={printMode !== 'none'}
        onOpenChange={(o) => !o && setPrintMode('none')}
        title={
          printMode === 'qr_tag'
            ? `Garment Tag — ${job.tag_number}`
            : printMode === 'job_card'
              ? `Tailor Job Card — ${job.tag_number}`
              : printMode === 'intake'
                ? `Dry-Clean / Intake Slip — ${job.tag_number}`
                : `Delivery Slip — ${job.tag_number}`
        }
        defaultSize={printMode === 'qr_tag' ? 'label' : printMode === 'intake' || printMode === 'delivery' ? '80mm' : 'a5'}
        availableSizes={printMode === 'qr_tag' ? ['label', '58mm', '80mm'] : ['a4', 'a5', '80mm', '58mm']}
        showShopHeader={printMode !== 'qr_tag'}
      >
        {() =>
          printMode === 'qr_tag' ? (
            <div className="flex flex-col items-center p-2 text-center border border-slate-300 rounded">
              <div className="text-[9px] font-bold uppercase tracking-wider">{shopName}</div>
              <QrCodeImg value={job.tag_number} size={84} className="my-1" />
              <div className="font-mono text-xs font-bold">{job.tag_number}</div>
              <div className="text-[10px] font-semibold">{job.garment_name}</div>
              <div className="text-[9px] text-slate-600">{job.customer_name} · Due {formatDateDDMMYYYY(job.due_date)}</div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex justify-between border-b border-slate-300 pb-2">
                <div>
                  <div className="font-bold text-sm">{job.garment_name}</div>
                  <div>{ORDER_TYPE_LABELS[job.order_type]} · Stage: <strong>{job.stage_name}</strong></div>
                  <div className="text-slate-600">Customer: {job.customer_name}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-bold">{job.tag_number}</div>
                  <div>Order: {job.order_no}</div>
                  <div>Due: <strong>{formatDateDDMMYYYY(job.due_date)}</strong></div>
                </div>
              </div>

              {printMode === 'job_card' && (
                <>
                  {/* Strictly price-free! */}
                  <div className="grid grid-cols-3 gap-2 items-start">
                    <div className="col-span-2 space-y-2">
                      {(measQuery.data ?? []).length > 0 && (
                        <table className="w-full border border-slate-300 text-[10px]">
                          <thead className="bg-slate-100"><tr><th className="border border-slate-300 px-1.5 py-1 text-left">Field</th><th className="border border-slate-300 px-1.5 py-1 text-right">Value ({unit})</th></tr></thead>
                          <tbody>
                            {(measQuery.data ?? []).map((m, i) => (
                              <tr key={i}><td className="border border-slate-300 px-1.5 py-0.5">{m.label}</td><td className="border border-slate-300 px-1.5 py-0.5 text-right font-bold">{formatMeasurement(m.value_in, unit)}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      {job.notes && <div className="rounded border border-slate-300 p-2 text-[10px]"><strong>Instructions:</strong> {job.notes}</div>}
                    </div>
                    <div className="flex flex-col items-center">
                      <QrCodeImg value={job.tag_number} size={76} />
                      <div className="mt-1 text-[9px] text-slate-500">Staff: {job.assigned_staff_name}</div>
                    </div>
                  </div>
                </>
              )}

              {printMode === 'intake' && (
                <div className="space-y-2 text-[11px]">
                  <div><strong>Stains:</strong> {intake?.stains || 'None reported'}</div>
                  <div><strong>Tears / Damage:</strong> {intake?.tears || 'None reported'}</div>
                  <div><strong>Missing Buttons:</strong> {intake?.missing_buttons || 'None reported'}</div>
                  {intake?.signature_url && (
                    <div className="pt-2">
                      <div className="text-[10px] text-slate-600">Customer Signature:</div>
                      <img src={intake.signature_url} alt="Signature" className="h-12 border border-slate-300 bg-white mt-1" />
                    </div>
                  )}
                </div>
              )}

              {printMode === 'delivery' && (
                <div className="space-y-2 text-[11px]">
                  <div>Delivered garment in checked condition.</div>
                  <div className="pt-6 border-t border-slate-300 flex justify-between text-[10px]">
                    <span>Received by</span>
                    <span>Shop Authorized Sign</span>
                  </div>
                </div>
              )}
            </div>
          )
        }
      </PrintPreviewModal>
    </div>
  )
}
