import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Phone,
  Printer,
  RotateCcw,
  Ruler,
  Scissors,
  Sparkles,
  UserCheck,
  UserPlus,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useSettings } from '@/contexts/SettingsContext'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { convertFromInches, convertToInches, formatMeasurement } from '@/lib/units'
import { evaluateMeasurementWarnings } from '@/lib/measurementHelpers'
import { ORDER_TYPE_LABELS } from '@/lib/orderHelpers'
import {
  CUSTOMER_TYPE_META,
  defaultDueDateISO,
  filterTemplatesByGender,
  GARMENT_PRESETS,
  normalizePhoneDigits,
  type CustomerLookupResult,
  type IntakeGender,
  type QuickIntakeSubmitResult,
} from '@/lib/quickIntakeHelpers'
import type { FitPreference, MeasurementField, MeasurementTemplate } from '@/lib/customerTypes'
import type { OrderType } from '@/lib/orderTypes'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BodyDiagram } from '@/components/measurements/BodyDiagram'
import { SignaturePad } from '@/components/orders/SignaturePad'
import { QrCodeImg } from '@/components/print/QrCodeImg'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

const SERVICE_OPTIONS: {
  value: OrderType
  label: string
  desc: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  { value: 'stitching', label: 'New Stitching', desc: 'Take measurements & stitch', icon: Scissors },
  { value: 'alteration', label: 'Alteration', desc: 'Fitting, hem & repairs', icon: Wrench },
  { value: 'dry_clean', label: 'Dry Cleaning', desc: 'Wash, stain & press intake', icon: Sparkles },
]

export function QuickIntakePage() {
  const queryClient = useQueryClient()
  const { unit, shopName } = useSettings()

  // Customer minimal fields
  const [phone, setPhone] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [lookupResult, setLookupResult] = useState<CustomerLookupResult | null>(null)
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)

  // Service, Gender & Garment
  const [orderType, setOrderType] = useState<OrderType>('stitching')
  const [gender, setGender] = useState<IntakeGender>('gents')
  const [garmentName, setGarmentName] = useState('Shirt')
  const [dueDate, setDueDate] = useState(() => defaultDueDateISO('stitching'))
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal')
  const [notes, setNotes] = useState('')

  // Measurements state
  const [showAlterationMeasurements, setShowAlterationMeasurements] = useState(false)
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  const [activeRegion, setActiveRegion] = useState<string | null>(null)
  const [draftValues, setDraftValues] = useState<Record<string, string>>({})
  const [fitPreference, setFitPreference] = useState<FitPreference>('regular')
  const [styleOptions, setStyleOptions] = useState<Record<string, string>>({})
  const [measurementNotes, setMeasurementNotes] = useState('')
  const [ackWarnings, setAckWarnings] = useState(false)

  // Dry clean / Alteration intake condition
  const [stains, setStains] = useState('')
  const [tears, setTears] = useState('')
  const [missingButtons, setMissingButtons] = useState('')
  const [otherCondition, setOtherCondition] = useState('')
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null)

  // Success & Print state
  const [submitted, setSubmitted] = useState<QuickIntakeSubmitResult | null>(null)
  const [printOpen, setPrintOpen] = useState(false)

  // Fetch templates (readable by all authenticated roles including staff)
  const templatesQuery = useQuery({
    queryKey: ['measurement_templates'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('measurement_templates')
        .select('*')
        .eq('is_active', true)
        .order('sort_order')
      if (error) throw error
      return data as MeasurementTemplate[]
    },
  })

  const filteredTemplates = useMemo(
    () => filterTemplatesByGender(templatesQuery.data ?? [], gender),
    [templatesQuery.data, gender],
  )

  const activeTemplate = useMemo(() => {
    if (!filteredTemplates.length) return null
    return filteredTemplates.find((t) => t.id === selectedTemplateId) ?? filteredTemplates[0]
  }, [filteredTemplates, selectedTemplateId])

  const fieldsQuery = useQuery({
    queryKey: ['measurement_fields', activeTemplate?.id],
    enabled: Boolean(activeTemplate?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('measurement_fields')
        .select('*')
        .eq('template_id', activeTemplate!.id)
        .order('sort_order')
      if (error) throw error
      return data as MeasurementField[]
    },
  })

  // Debounced customer lookup by phone (auto-selects customer type & pre-fills name)
  useEffect(() => {
    const digits = normalizePhoneDigits(phone)
    if (digits.length < 7) {
      setLookupResult(null)
      setLookupError(null)
      setLookupLoading(false)
      return
    }

    let cancelled = false
    const timer = window.setTimeout(async () => {
      setLookupLoading(true)
      setLookupError(null)
      const { data, error } = await supabase.rpc('lookup_customer_by_phone', {
        p_phone: digits,
      })
      if (cancelled) return
      setLookupLoading(false)
      if (error) {
        setLookupError(error.message)
        return
      }
      const res = data as CustomerLookupResult
      setLookupResult(res)
      if (res.found && res.name) {
        setCustomerName(res.name)
      }
    }, 300)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [phone])

  // Previous measurement for the active template (if returning customer)
  const previousMeasurement = useMemo(() => {
    if (!lookupResult?.last_measurements || !activeTemplate) return null
    return lookupResult.last_measurements.find((m) => m.template_id === activeTemplate.id) ?? null
  }, [lookupResult, activeTemplate])

  // Reset measurement draft when switching template
  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId)
    setDraftValues({})
    setStyleOptions({})
    setActiveRegion(null)
    setAckWarnings(false)
  }

  // Handle Gender switch (Gents <-> Ladies)
  const handleGenderChange = (nextGender: IntakeGender) => {
    setGender(nextGender)
    const presets = GARMENT_PRESETS[nextGender][orderType]
    const first = presets[0]
    setGarmentName(first?.name ?? '')
    const matchedTemplates = filterTemplatesByGender(templatesQuery.data ?? [], nextGender)
    const matchedTpl = first?.templateSlug
      ? matchedTemplates.find((t) => t.slug === first.templateSlug)
      : matchedTemplates[0]
    if (matchedTpl) {
      handleSelectTemplate(matchedTpl.id)
    } else {
      setSelectedTemplateId(null)
    }
  }

  // Handle Service Type switch
  const handleServiceChange = (nextType: OrderType) => {
    setOrderType(nextType)
    setDueDate(defaultDueDateISO(nextType))
    const presets = GARMENT_PRESETS[gender][nextType]
    const first = presets[0]
    setGarmentName(first?.name ?? '')
    if (first?.templateSlug) {
      const matched = (templatesQuery.data ?? []).find((t) => t.slug === first.templateSlug)
      if (matched) handleSelectTemplate(matched.id)
    }
  }

  // Quick-pick garment pill click
  const handleGarmentPreset = (name: string, templateSlug?: string) => {
    setGarmentName(name)
    if (templateSlug) {
      const matched = (templatesQuery.data ?? []).find((t) => t.slug === templateSlug)
      if (matched) handleSelectTemplate(matched.id)
    }
  }

  // Copy previous measurement values into draft
  const copyPreviousMeasurements = () => {
    if (!previousMeasurement) return
    const nextDraft: Record<string, string> = {}
    for (const [fieldId, valIn] of Object.entries(previousMeasurement.values_in || {})) {
      const displayVal = convertFromInches(Number(valIn), unit)
      nextDraft[fieldId] = String(Number(displayVal.toFixed(2)))
    }
    setDraftValues(nextDraft)
    setFitPreference(previousMeasurement.fit_preference || 'regular')
    setStyleOptions(previousMeasurement.style_options || {})
    setAckWarnings(false)
    toast.success(`Loaded previous v${previousMeasurement.version_no} measurements`)
  }

  const showMeasurements =
    orderType === 'stitching' || (orderType === 'alteration' && showAlterationMeasurements)
  const showIntakeCondition = orderType === 'dry_clean' || orderType === 'alteration'

  // Live warnings for entered measurements
  const fieldWarnings = useMemo(() => {
    const map = new Map<string, string[]>()
    if (!showMeasurements) return map
    for (const field of fieldsQuery.data ?? []) {
      const raw = draftValues[field.id]
      if (!raw || Number.isNaN(Number(raw)) || Number(raw) <= 0) continue
      const valIn = convertToInches(Number(raw), unit)
      const prevRaw = previousMeasurement?.values_in?.[field.id]
      const prevIn = prevRaw !== undefined ? Number(prevRaw) : null
      const warns = evaluateMeasurementWarnings({
        field,
        valueIn: valIn,
        previousValueIn: prevIn,
        displayUnit: unit,
      })
      if (warns.length > 0) {
        map.set(
          field.id,
          warns.map((w) => w.message),
        )
      }
    }
    return map
  }, [fieldsQuery.data, draftValues, unit, previousMeasurement, showMeasurements])

  const hasWarnings = fieldWarnings.size > 0
  const enteredCount = useMemo(
    () =>
      Object.values(draftValues).filter((v) => v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) > 0)
        .length,
    [draftValues],
  )

  const customerType = lookupResult?.customer_type ?? 'new'
  const customerTypeMeta = CUSTOMER_TYPE_META[customerType]

  const uploadSignature = async (dataUrl: string) => {
    const res = await fetch(dataUrl)
    const blob = await res.blob()
    const path = `intake-sig-${Date.now()}.png`
    const { error } = await supabase.storage
      .from('intake-signatures')
      .upload(path, blob, { contentType: 'image/png' })
    if (error) throw error
    const { data: pub } = supabase.storage.from('intake-signatures').getPublicUrl(path)
    return { path, url: pub.publicUrl }
  }

  const submitIntake = useMutation({
    mutationFn: async () => {
      const digits = normalizePhoneDigits(phone)
      if (digits.length < 7) throw new Error('Enter a valid mobile number (at least 7 digits)')
      if (customerName.trim().length < 2) throw new Error('Enter customer name')
      if (garmentName.trim().length < 2) throw new Error('Select or enter a garment name')

      if (showMeasurements && hasWarnings && !ackWarnings) {
        throw new Error('Please tick the warning confirmation box before saving unusual measurements')
      }

      const measurementValues =
        showMeasurements && activeTemplate
          ? (fieldsQuery.data ?? [])
              .filter((f) => {
                const raw = draftValues[f.id]
                return raw && Number.isFinite(Number(raw)) && Number(raw) > 0
              })
              .map((f) => ({
                field_id: f.id,
                value_in: Number(convertToInches(Number(draftValues[f.id]), unit).toFixed(2)),
                warning_acknowledged: fieldWarnings.has(f.id) ? ackWarnings : false,
              }))
          : []

      let intakePayload: Record<string, string> | null = null
      if (showIntakeCondition && (stains || tears || missingButtons || otherCondition || signatureDataUrl)) {
        let sig = { path: '', url: '' }
        if (signatureDataUrl) {
          sig = await uploadSignature(signatureDataUrl)
        }
        intakePayload = {
          stains,
          tears,
          missing_buttons: missingButtons,
          other_notes: otherCondition,
          signature_storage_path: sig.path,
          signature_url: sig.url,
        }
      }

      const { data, error } = await supabase.rpc('quick_intake_submit', {
        p_name: customerName.trim(),
        p_phone: digits,
        p_order_type: orderType,
        p_gender_category: gender,
        p_garment_name: garmentName.trim(),
        p_due_date: dueDate || null,
        p_priority: priority,
        p_notes: notes.trim(),
        p_template_id: measurementValues.length > 0 && activeTemplate ? activeTemplate.id : null,
        p_fit_preference: fitPreference,
        p_style_options: styleOptions,
        p_measurement_notes: measurementNotes.trim(),
        p_measurement_values: measurementValues,
        p_entered_unit: unit,
        p_intake: intakePayload,
      })

      if (error) throw error
      return data as QuickIntakeSubmitResult
    },
    onSuccess: async (res) => {
      setSubmitted(res)
      toast.success(`Booked ${res.tag_number} for ${res.customer_name}`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['service_jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['my_jobs'] }),
      ])
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const resetForm = () => {
    setSubmitted(null)
    setPhone('')
    setCustomerName('')
    setLookupResult(null)
    setLookupError(null)
    setOrderType('stitching')
    setGender('gents')
    setGarmentName('Shirt')
    setDueDate(defaultDueDateISO('stitching'))
    setPriority('normal')
    setNotes('')
    setShowAlterationMeasurements(false)
    setDraftValues({})
    setFitPreference('regular')
    setStyleOptions({})
    setMeasurementNotes('')
    setAckWarnings(false)
    setStains('')
    setTears('')
    setMissingButtons('')
    setOtherCondition('')
    setSignatureDataUrl(null)
  }

  // Success screen after booking
  if (submitted) {
    const typeMeta = CUSTOMER_TYPE_META[submitted.customer_type] ?? CUSTOMER_TYPE_META.new
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Card className="overflow-hidden border-[var(--brass)]/45">
          <div className="h-1 bg-gradient-to-r from-primary via-[var(--brass)] to-primary" aria-hidden="true" />
          <CardHeader className="text-center pb-4 pt-7">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 ring-4 ring-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-950/30">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <CardTitle
              className="text-2xl font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Order Booked Successfully
            </CardTitle>
            <CardDescription>
              Tag &amp; QR code generated. Pricing can be completed later at the Billing Desk.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-col items-center gap-4 rounded-xl border border-border bg-muted/30 p-5 sm:flex-row sm:justify-between">
              <div className="space-y-1.5 text-center sm:text-left">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">Tag Number</div>
                <div className="font-mono text-3xl font-bold tracking-tight text-primary">
                  {submitted.tag_number}
                </div>
                <div className="text-xs text-muted-foreground">
                  Order <span className="font-mono font-semibold text-foreground">{submitted.order_no}</span>
                </div>
              </div>
              <div className="rounded-lg border border-border bg-white p-2">
                <QrCodeImg value={submitted.qr_token || submitted.tag_number} size={96} />
              </div>
            </div>

            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Customer</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 font-semibold">
                  <span>{submitted.customer_name}</span>
                  <Badge variant={typeMeta.variant}>{typeMeta.label}</Badge>
                </div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Service &amp; Garment</div>
                <div className="mt-0.5 font-semibold capitalize">
                  {submitted.gender_category} · {ORDER_TYPE_LABELS[submitted.order_type]} · {submitted.garment_name}
                </div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Due Date</div>
                <div className="mt-0.5 font-semibold">{formatDateDDMMYYYY(submitted.due_date)}</div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Measurements</div>
                <div className="mt-0.5 font-semibold">
                  {submitted.measurement_version_no
                    ? `Saved as v${submitted.measurement_version_no}`
                    : 'Not recorded'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button variant="outline" size="lg" onClick={() => setPrintOpen(true)}>
                <Printer className="h-4 w-4" /> Print Tag &amp; Slip
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link to={`/orders/jobs/${submitted.job_id}`}>Open Job Details</Link>
              </Button>
              <Button size="lg" onClick={resetForm}>
                <RotateCcw className="h-4 w-4" /> Take Next Order
              </Button>
            </div>
          </CardContent>
        </Card>

        <PrintPreviewModal
          open={printOpen}
          onOpenChange={setPrintOpen}
          title={`Intake Slip — ${submitted.tag_number}`}
          defaultSize="80mm"
          availableSizes={['80mm', '58mm', 'a5', 'label']}
        >
          {() => (
            <div className="space-y-3 text-xs text-slate-900">
              <div className="border-b border-dashed border-slate-400 pb-2 text-center">
                <div className="text-sm font-bold">{shopName}</div>
                <div className="text-[11px] uppercase tracking-wider text-slate-600">
                  Intake &amp; Job Slip (No Prices)
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-lg font-bold">{submitted.tag_number}</div>
                  <div>Order: {submitted.order_no}</div>
                  <div>Due: {formatDateDDMMYYYY(submitted.due_date)}</div>
                </div>
                <QrCodeImg value={submitted.qr_token || submitted.tag_number} size={76} />
              </div>
              <div className="space-y-1 border-t border-dashed border-slate-400 pt-2">
                <div><strong>Customer:</strong> {submitted.customer_name}</div>
                <div><strong>Type:</strong> {typeMeta.label}</div>
                <div className="capitalize"><strong>Category:</strong> {submitted.gender_category}</div>
                <div><strong>Service:</strong> {ORDER_TYPE_LABELS[submitted.order_type]}</div>
                <div><strong>Garment:</strong> {submitted.garment_name}</div>
                {submitted.measurement_version_no && (
                  <div><strong>Measurements:</strong> Version v{submitted.measurement_version_no}</div>
                )}
              </div>
              {(stains || tears || missingButtons || otherCondition) && (
                <div className="space-y-0.5 border-t border-dashed border-slate-400 pt-2">
                  <div className="font-semibold">Intake Condition Notes</div>
                  {stains && <div>Stains: {stains}</div>}
                  {tears && <div>Tears: {tears}</div>}
                  {missingButtons && <div>Missing Buttons: {missingButtons}</div>}
                  {otherCondition && <div>Other: {otherCondition}</div>}
                </div>
              )}
              {notes && (
                <div className="border-t border-dashed border-slate-400 pt-2">
                  <strong>Notes:</strong> {notes}
                </div>
              )}
            </div>
          )}
        </PrintPreviewModal>
      </div>
    )
  }

  const presets = GARMENT_PRESETS[gender][orderType]

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      <div className="border-b border-border/80 pb-5">
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--brass)]">
          Counter &amp; Staff Desk
        </div>
        <h1 className="mt-1 text-[28px] leading-tight sm:text-[32px]">Quick Intake Desk</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter mobile number &amp; name, pick Gents or Ladies, take measurements or book dry-cleaning / alterations. No prices shown.
        </p>
      </div>

      {/* Step 1: Customer (Name, Mobile Number, Auto Customer Type) */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2.5 text-base">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-bold font-mono text-primary-foreground">
              01
            </span>
            <Phone className="h-4 w-4 text-primary" /> Customer Details
          </CardTitle>
          <CardDescription>
            Enter mobile number — Customer Type is detected automatically from previous orders on this number.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="intake-phone">Mobile Number *</Label>
            <Input
              id="intake-phone"
              type="tel"
              inputMode="tel"
              placeholder="e.g. 9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-11 text-base font-mono"
            />
            {lookupLoading && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> Checking order history...
              </div>
            )}
            {lookupError && <div className="text-xs text-destructive">{lookupError}</div>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="intake-name">Customer Name *</Label>
            <Input
              id="intake-name"
              placeholder="Enter full name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="h-11 text-base"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Customer Type (Auto-Selected)</Label>
            <div className="flex h-11 items-center gap-2 rounded-md border border-border bg-muted/40 px-3">
              {lookupResult?.found ? (
                <UserCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <UserPlus className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <Badge variant={customerTypeMeta.variant}>{customerTypeMeta.label}</Badge>
              <span className="ml-auto text-xs text-muted-foreground">
                {lookupResult?.found
                  ? `${lookupResult.order_count} prior`
                  : 'Auto'}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {lookupResult?.found
                ? `Found "${lookupResult.name}" · ${customerTypeMeta.hint}`
                : customerTypeMeta.hint}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Step 2: Service Type, Gents/Ladies & Garment Name */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2.5 text-base">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-bold font-mono text-primary-foreground">
              02
            </span>
            <Scissors className="h-4 w-4 text-primary" /> Service, Section &amp; Garment
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Service Type */}
          <div className="space-y-2">
            <Label>Service Type</Label>
            <div className="grid gap-3 sm:grid-cols-3">
              {SERVICE_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = orderType === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleServiceChange(opt.value)}
                    className={cn(
                      'flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                      active
                        ? 'border-primary bg-primary/10 ring-1 ring-primary'
                        : 'border-border bg-card hover:bg-muted/50',
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                        active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-semibold text-sm">{opt.label}</div>
                      <div className="text-xs text-muted-foreground">{opt.desc}</div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Gents / Ladies */}
          <div className="space-y-2">
            <Label>Section (Gents / Ladies)</Label>
            <div className="grid max-w-md grid-cols-2 gap-3">
              {(['gents', 'ladies'] as IntakeGender[]).map((g) => {
                const active = gender === g
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleGenderChange(g)}
                    className={cn(
                      'h-12 rounded-xl border text-base font-semibold transition-all cursor-pointer',
                      active
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-border bg-card hover:bg-muted/50',
                    )}
                  >
                    {g === 'gents' ? 'Gents' : 'Ladies'}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Garment Name Presets + Custom Input */}
          <div className="space-y-2">
            <Label htmlFor="intake-garment">
              Garment Name ({gender === 'gents' ? 'Gents' : 'Ladies'} options) *
            </Label>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => {
                const active = garmentName === p.name
                return (
                  <Button
                    key={p.name}
                    type="button"
                    size="sm"
                    variant={active ? 'default' : 'outline'}
                    onClick={() => handleGarmentPreset(p.name, p.templateSlug)}
                    className="h-9"
                  >
                    {p.name}
                  </Button>
                )
              })}
            </div>
            <Input
              id="intake-garment"
              placeholder="Or type custom garment name..."
              value={garmentName}
              onChange={(e) => setGarmentName(e.target.value)}
              className="mt-2 h-11 max-w-md"
            />
          </div>

          {/* Due Date, Priority & Order Notes */}
          <div className="grid gap-4 pt-1 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="intake-due">Delivery Due Date</Label>
              <Input
                id="intake-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Priority</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={priority === 'normal' ? 'default' : 'outline'}
                  className="h-10"
                  onClick={() => setPriority('normal')}
                >
                  Normal
                </Button>
                <Button
                  type="button"
                  variant={priority === 'urgent' ? 'destructive' : 'outline'}
                  className="h-10"
                  onClick={() => setPriority('urgent')}
                >
                  Urgent
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="intake-notes">Quick Note (optional)</Label>
              <Input
                id="intake-notes"
                placeholder="Any instruction for tailor/wash..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-10"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Step 3A: Toggle for measurements on Alteration */}
      {orderType === 'alteration' && (
        <div className="flex items-center justify-between rounded-xl border border-dashed border-border bg-muted/30 px-4 py-3">
          <div className="flex items-center gap-2 text-sm">
            <Ruler className="h-4 w-4 text-primary" />
            <span className="font-medium">Need to record measurements for this alteration?</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowAlterationMeasurements((v) => !v)}
          >
            {showAlterationMeasurements ? 'Hide Measurements' : 'Add Measurements'}
          </Button>
        </div>
      )}

      {/* Step 3B: Measurements Section (Stitching or toggled on Alteration) */}
      {showMeasurements && (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2.5 text-base">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-bold font-mono text-primary-foreground">
                    03
                  </span>
                  <Ruler className="h-4 w-4 text-primary" /> Measurements ({gender === 'gents' ? 'Gents' : 'Ladies'} · {unit})
                </CardTitle>
                <CardDescription>
                  Tap a field to highlight it on the body diagram. Switch inches/cm in the top bar.
                </CardDescription>
              </div>
              {previousMeasurement && (
                <Button type="button" variant="outline" size="sm" onClick={copyPreviousMeasurements}>
                  Copy Last (v{previousMeasurement.version_no})
                </Button>
              )}
            </div>

            {filteredTemplates.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-3">
                {filteredTemplates.map((t) => (
                  <Button
                    key={t.id}
                    type="button"
                    size="sm"
                    variant={t.id === activeTemplate?.id ? 'default' : 'outline'}
                    onClick={() => handleSelectTemplate(t.id)}
                  >
                    {t.name}
                  </Button>
                ))}
              </div>
            )}
          </CardHeader>

          <CardContent className="space-y-5">
            {templatesQuery.isLoading || fieldsQuery.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading measurement template...
              </div>
            ) : !activeTemplate ? (
              <div className="text-sm text-muted-foreground">No measurement templates configured yet.</div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-[250px_1fr]">
                <BodyDiagram
                  diagramKey={activeTemplate.diagram_key}
                  activeRegion={activeRegion}
                  onSelectRegion={setActiveRegion}
                />

                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {(fieldsQuery.data ?? []).map((f) => {
                      const prevIn = previousMeasurement?.values_in?.[f.id]
                      const warns = fieldWarnings.get(f.id)
                      const isActive = activeRegion === f.body_region_key
                      return (
                        <div
                          key={f.id}
                          className={cn(
                            'rounded-lg border p-2.5 transition-colors',
                            warns
                              ? 'border-amber-400 bg-amber-50/50 dark:border-amber-700 dark:bg-amber-950/30'
                              : isActive
                                ? 'border-primary bg-primary/5'
                                : 'border-border',
                          )}
                          onClick={() => setActiveRegion(f.body_region_key)}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <Label htmlFor={`meas-${f.id}`} className="text-xs font-medium cursor-pointer">
                              {f.label}
                              {f.is_required && <span className="text-primary"> *</span>}
                            </Label>
                            {prevIn !== undefined && (
                              <span className="text-[10px] text-muted-foreground font-mono">
                                Prev: {formatMeasurement(Number(prevIn), unit)}
                              </span>
                            )}
                          </div>
                          <Input
                            id={`meas-${f.id}`}
                            type="number"
                            step="0.25"
                            min="0"
                            inputMode="decimal"
                            placeholder={unit}
                            value={draftValues[f.id] ?? ''}
                            onFocus={() => setActiveRegion(f.body_region_key)}
                            onChange={(e) => {
                              setDraftValues((prev) => ({ ...prev, [f.id]: e.target.value }))
                              setAckWarnings(false)
                            }}
                            className="mt-1.5 h-10 font-mono"
                          />
                          {warns && warns.map((w) => (
                            <p key={w} className="mt-1 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                              <AlertTriangle className="h-3 w-3 shrink-0" /> {w}
                            </p>
                          ))}
                        </div>
                      )
                    })}
                  </div>

                  {hasWarnings && (
                    <label className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ackWarnings}
                        onChange={(e) => setAckWarnings(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-amber-600"
                      />
                      <span>
                        Some measurements are outside normal range or far from the previous version. Confirm these values are double-checked.
                      </span>
                    </label>
                  )}

                  {/* Fit preference */}
                  <div className="space-y-2 pt-1">
                    <Label className="text-xs">Fit Preference</Label>
                    <div className="flex flex-wrap gap-2">
                      {(['slim', 'regular', 'loose'] as FitPreference[]).map((fit) => (
                        <Button
                          key={fit}
                          type="button"
                          size="sm"
                          variant={fitPreference === fit ? 'default' : 'outline'}
                          className="capitalize"
                          onClick={() => setFitPreference(fit)}
                        >
                          {fit}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {/* Style options */}
                  {(activeTemplate.style_options_schema ?? []).length > 0 && (
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      {activeTemplate.style_options_schema.map((opt) => (
                        <div key={opt.key} className="space-y-1.5">
                          <Label className="text-xs">{opt.label}</Label>
                          <div className="flex flex-wrap gap-1.5">
                            {opt.options.map((choice) => (
                              <Button
                                key={choice}
                                type="button"
                                size="sm"
                                variant={styleOptions[opt.key] === choice ? 'default' : 'outline'}
                                className="h-7 px-2.5 text-xs"
                                onClick={() =>
                                  setStyleOptions((prev) => ({
                                    ...prev,
                                    [opt.key]: prev[opt.key] === choice ? '' : choice,
                                  }))
                                }
                              >
                                {choice}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="meas-notes" className="text-xs">Measurement / Style Notes</Label>
                    <Textarea
                      id="meas-notes"
                      rows={2}
                      placeholder="e.g. Right shoulder slightly sloped, loose collar..."
                      value={measurementNotes}
                      onChange={(e) => setMeasurementNotes(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 3C: Dry-clean / Alteration Intake Condition */}
      {showIntakeCondition && (
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardCheck className="h-4 w-4 text-primary" /> Intake Condition &amp; Signature
            </CardTitle>
            <CardDescription>
              Record any stains, tears, or missing buttons before accepting the garment.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="intake-stains" className="text-xs">Stains</Label>
                <Input
                  id="intake-stains"
                  placeholder="e.g. Collar oil, tea stain"
                  value={stains}
                  onChange={(e) => setStains(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="intake-tears" className="text-xs">Tears / Loose Stitch</Label>
                <Input
                  id="intake-tears"
                  placeholder="e.g. Left cuff seam open"
                  value={tears}
                  onChange={(e) => setTears(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="intake-buttons" className="text-xs">Missing Buttons / Hooks</Label>
                <Input
                  id="intake-buttons"
                  placeholder="e.g. 1 front button missing"
                  value={missingButtons}
                  onChange={(e) => setMissingButtons(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="intake-other" className="text-xs">Other Condition Notes</Label>
              <Input
                id="intake-other"
                placeholder="Color bleed risk, delicate zari work, etc."
                value={otherCondition}
                onChange={(e) => setOtherCondition(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Customer Signature (optional)</Label>
              <SignaturePad onChange={setSignatureDataUrl} />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Submit Bar */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 p-4 shadow-lg backdrop-blur">
        <div className="text-sm">
          <div className="font-semibold capitalize">
            {gender} · {ORDER_TYPE_LABELS[orderType]} · {garmentName || 'Garment'}
          </div>
          <div className="text-xs text-muted-foreground">
            {customerTypeMeta.label}
            {showMeasurements && enteredCount > 0 ? ` · ${enteredCount} measurements entered` : ''}
          </div>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={resetForm} disabled={submitIntake.isPending}>
            Clear
          </Button>
          <Button
            type="button"
            size="lg"
            onClick={() => submitIntake.mutate()}
            disabled={submitIntake.isPending}
          >
            {submitIntake.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Order &amp; Generate Tag
          </Button>
        </div>
      </div>
    </div>
  )
}
