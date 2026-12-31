import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeft,
  GitCompare,
  Loader2,
  Printer,
  Save,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useSettings } from '@/contexts/SettingsContext'
import { convertFromInches, convertToInches, formatMeasurement } from '@/lib/units'
import { formatDateTimeDDMMYYYY } from '@/lib/dates'
import { evaluateMeasurementWarnings, formatDelta } from '@/lib/measurementHelpers'
import type {
  Customer,
  CustomerMember,
  FitPreference,
  MeasurementField,
  MeasurementPhoto,
  MeasurementSet,
  MeasurementTemplate,
  MeasurementValue,
} from '@/lib/customerTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { BodyDiagram } from '@/components/measurements/BodyDiagram'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function MeasurementsPage() {
  const { id: customerId } = useParams<{ id: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const { unit } = useSettings()
  const photoRef = useRef<HTMLInputElement>(null)

  const selectedMemberId = searchParams.get('member') || 'self'
  const selectedTemplateParam = searchParams.get('template') || ''

  const [activeRegion, setActiveRegion] = useState<string | null>(null)
  const [draftValues, setDraftValues] = useState<Record<string, string>>({})
  const [fitPreference, setFitPreference] = useState<FitPreference>('regular')
  const [styleOptions, setStyleOptions] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState('')
  const [ackWarnings, setAckWarnings] = useState(false)
  const [compareLeftId, setCompareLeftId] = useState('')
  const [compareRightId, setCompareRightId] = useState('')
  const [printOpen, setPrintOpen] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  const customerQuery = useQuery({
    queryKey: ['customer', customerId],
    enabled: Boolean(customerId),
    queryFn: async () => {
      const { data, error } = await supabase.from('customers').select('*').eq('id', customerId!).single()
      if (error) throw error
      return data as Customer
    },
  })

  const membersQuery = useQuery({
    queryKey: ['customer_members', customerId],
    enabled: Boolean(customerId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customer_members')
        .select('*')
        .eq('customer_id', customerId!)
        .eq('is_active', true)
      if (error) throw error
      return data as CustomerMember[]
    },
  })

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

  const activeTemplate = useMemo(() => {
    const list = templatesQuery.data ?? []
    return list.find((t) => t.id === selectedTemplateParam) ?? list[0] ?? null
  }, [templatesQuery.data, selectedTemplateParam])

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

  const setsQuery = useQuery({
    queryKey: ['measurement_sets', customerId, activeTemplate?.id, selectedMemberId],
    enabled: Boolean(customerId && activeTemplate?.id),
    queryFn: async () => {
      let q = supabase
        .from('measurement_sets')
        .select('*')
        .eq('customer_id', customerId!)
        .eq('template_id', activeTemplate!.id)
        .order('version_no', { ascending: false })
      if (selectedMemberId === 'self') q = q.is('member_id', null)
      else q = q.eq('member_id', selectedMemberId)
      const { data, error } = await q
      if (error) throw error
      return data as MeasurementSet[]
    },
  })

  const setIds = (setsQuery.data ?? []).map((s) => s.id)
  const valuesQuery = useQuery({
    queryKey: ['measurement_values', setIds.join(',')],
    enabled: setIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('measurement_values').select('*').in('measurement_set_id', setIds)
      if (error) throw error
      return data as MeasurementValue[]
    },
  })

  const latestSet = setsQuery.data?.[0] ?? null

  const photosQuery = useQuery({
    queryKey: ['measurement_photos', latestSet?.id],
    enabled: Boolean(latestSet?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('measurement_photos')
        .select('*')
        .eq('measurement_set_id', latestSet!.id)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as MeasurementPhoto[]
    },
  })

  const valuesBySet = useMemo(() => {
    const map = new Map<string, Map<string, number>>()
    for (const v of valuesQuery.data ?? []) {
      if (!map.has(v.measurement_set_id)) map.set(v.measurement_set_id, new Map())
      map.get(v.measurement_set_id)!.set(v.field_id, Number(v.value_in))
    }
    return map
  }, [valuesQuery.data])

  // Prefill draft with latest version converted to active display unit when template/member/unit changes
  useEffect(() => {
    const fields = fieldsQuery.data ?? []
    const prevMap = latestSet ? valuesBySet.get(latestSet.id) : undefined
    const nextDraft: Record<string, string> = {}
    for (const f of fields) {
      const prevIn = prevMap?.get(f.id)
      nextDraft[f.id] = prevIn !== undefined ? String(convertFromInches(prevIn, unit)) : ''
    }
    setDraftValues(nextDraft)
    setFitPreference(latestSet?.fit_preference ?? 'regular')
    setStyleOptions(latestSet?.style_options ?? {})
    setNotes('')
    setAckWarnings(false)
    if (setsQuery.data && setsQuery.data.length >= 2) {
      setCompareRightId(setsQuery.data[0].id)
      setCompareLeftId(setsQuery.data[1].id)
    } else if (setsQuery.data && setsQuery.data.length === 1) {
      setCompareRightId(setsQuery.data[0].id)
      setCompareLeftId(setsQuery.data[0].id)
    }
  }, [activeTemplate?.id, selectedMemberId, latestSet?.id, fieldsQuery.data, valuesBySet, unit])

  // Evaluate outlier & delta warnings live
  const warningsByField = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateMeasurementWarnings>>()
    const prevMap = latestSet ? valuesBySet.get(latestSet.id) : undefined
    for (const f of fieldsQuery.data ?? []) {
      const raw = draftValues[f.id]
      if (!raw || raw.trim() === '') continue
      const num = Number(raw)
      if (!Number.isFinite(num) || num <= 0) continue
      const valIn = convertToInches(num, unit)
      const w = evaluateMeasurementWarnings({
        field: f,
        valueIn: valIn,
        previousValueIn: prevMap?.get(f.id) ?? null,
        displayUnit: unit,
      })
      if (w.length > 0) map.set(f.id, w)
    }
    return map
  }, [fieldsQuery.data, draftValues, latestSet, valuesBySet, unit])

  const hasWarnings = warningsByField.size > 0

  const saveVersion = useMutation({
    mutationFn: async () => {
      if (!customerId || !activeTemplate) throw new Error('Select a template')
      if (hasWarnings && !ackWarnings) {
        throw new Error('Please review and acknowledge the outlier warning(s) before saving.')
      }

      const payloadValues = (fieldsQuery.data ?? [])
        .map((f) => {
          const raw = draftValues[f.id]
          if (!raw || raw.trim() === '') return null
          const num = Number(raw)
          if (!Number.isFinite(num) || num <= 0) return null
          return {
            field_id: f.id,
            value_in: convertToInches(num, unit),
            warning_acknowledged: warningsByField.has(f.id) && ackWarnings,
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)

      if (payloadValues.length === 0) {
        throw new Error('Enter at least one measurement value')
      }

      const { data, error } = await supabase.rpc('save_measurement_version', {
        p_customer_id: customerId,
        p_member_id: selectedMemberId === 'self' ? null : selectedMemberId,
        p_template_id: activeTemplate.id,
        p_fit_preference: fitPreference,
        p_style_options: styleOptions,
        p_notes: notes,
        p_values: payloadValues,
        p_entered_unit: unit,
      })
      if (error) throw error
      return data as { measurement_set_id: string; version_no: number }
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['measurement_sets', customerId] })
      toast.success(`Saved new version v${res.version_no} (previous versions preserved)`)
      setNotes('')
      setAckWarnings(false)
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !latestSet) {
      toast.warning('Save a measurement version first before attaching reference photos.')
      return
    }
    setUploadingPhoto(true)
    try {
      const ext = file.name.split('.').pop() || 'jpg'
      const path = `${latestSet.id}/${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from('measurement-photos').upload(path, file, { contentType: file.type })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('measurement-photos').getPublicUrl(path)
      const { error: dbErr } = await supabase.from('measurement_photos').insert({
        measurement_set_id: latestSet.id,
        storage_path: path,
        public_url: pub.publicUrl,
      })
      if (dbErr) throw dbErr
      await queryClient.invalidateQueries({ queryKey: ['measurement_photos', latestSet.id] })
      toast.success('Reference photo attached')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setUploadingPhoto(false)
      if (photoRef.current) photoRef.current.value = ''
    }
  }

  if (customerQuery.isLoading || templatesQuery.isLoading) return <LoadingState rows={5} />
  if (customerQuery.error) return <ErrorState message={(customerQuery.error as Error).message} />
  const customer = customerQuery.data
  if (!customer) return <EmptyState title="Customer not found" description="Check the link." />

  const members = membersQuery.data ?? []
  const activeMember = members.find((m) => m.id === selectedMemberId) ?? null
  const fields = fieldsQuery.data ?? []
  const sets = setsQuery.data ?? []

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to={`/customers/${customer.id}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to {customer.name}
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">
            Measurements — {activeMember ? `${activeMember.name} (${activeMember.relation})` : customer.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            Showing in <strong>{unit === 'in' ? 'Inches (in)' : 'Centimetres (cm)'}</strong> (toggle in top bar). Every save creates a new dated version.
          </p>
        </div>
        <Button variant="outline" onClick={() => setPrintOpen(true)} disabled={!activeTemplate || !latestSet}>
          <Printer className="h-4 w-4" /> Print Sheet
        </Button>
      </div>

      {/* Member & Template selectors */}
      <div className="flex flex-wrap gap-3">
        <div className="w-56 space-y-1">
          <Label className="text-xs">Person</Label>
          <Select
            value={selectedMemberId}
            onValueChange={(v) => {
              const p = new URLSearchParams(searchParams)
              if (v === 'self') p.delete('member')
              else p.set('member', v)
              setSearchParams(p, { replace: true })
            }}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="self">{customer.name} (Primary)</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.name} ({m.relation})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-56 space-y-1">
          <Label className="text-xs">Garment Template</Label>
          <Select
            value={activeTemplate?.id || ''}
            onValueChange={(id) => {
              const p = new URLSearchParams(searchParams)
              p.set('template', id)
              setSearchParams(p, { replace: true })
            }}
          >
            <SelectTrigger><SelectValue placeholder="Choose template" /></SelectTrigger>
            <SelectContent>
              {(templatesQuery.data ?? []).map((t) => (
                <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Tabs defaultValue="entry">
        <TabsList>
          <TabsTrigger value="entry">Record New Version {latestSet ? `(Next: v${latestSet.version_no + 1})` : '(v1)'}</TabsTrigger>
          <TabsTrigger value="compare">
            <GitCompare className="h-4 w-4" /> Compare Versions ({sets.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="entry">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Interactive Body Diagram */}
            <div className="lg:col-span-4 space-y-4">
              {activeTemplate && (
                <BodyDiagram
                  diagramKey={activeTemplate.diagram_key}
                  activeRegion={activeRegion}
                  onSelectRegion={(region) => {
                    setActiveRegion(region)
                    const field = fields.find((f) => f.body_region_key === region)
                    if (field) document.getElementById(`meas-field-${field.id}`)?.focus()
                  }}
                />
              )}

              {/* Reference Photos */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Reference Photos</CardTitle>
                  <CardDescription className="text-xs">Attached to latest saved version {latestSet ? `(v${latestSet.version_no})` : ''}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <input ref={photoRef} type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    disabled={!latestSet || uploadingPhoto}
                    onClick={() => photoRef.current?.click()}
                  >
                    {uploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Upload Reference Photo
                  </Button>
                  <div className="flex flex-wrap gap-2">
                    {(photosQuery.data ?? []).map((ph) => (
                      <img key={ph.id} src={ph.public_url} alt="Reference" className="h-16 w-16 rounded-md border border-border object-cover" />
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Fields, Fit & Style Options */}
            <div className="lg:col-span-8 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>{activeTemplate?.name} Measurements ({unit})</CardTitle>
                  <CardDescription>
                    Tap any input field to highlight where to measure on the diagram.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {fields.map((f) => {
                      const w = warningsByField.get(f.id)
                      const isActive = activeRegion === f.body_region_key
                      return (
                        <div
                          key={f.id}
                          className={`space-y-1 rounded-lg border p-2.5 transition-colors ${isActive ? 'border-primary bg-accent/50' : 'border-border'}`}
                        >
                          <Label htmlFor={`meas-field-${f.id}`} className="text-xs flex items-center justify-between">
                            <span>{f.label}{f.is_required ? ' *' : ''}</span>
                            <span className="text-[10px] text-muted-foreground">{unit}</span>
                          </Label>
                          <Input
                            id={`meas-field-${f.id}`}
                            type="number"
                            step="0.1"
                            min="0"
                            value={draftValues[f.id] ?? ''}
                            onFocus={() => setActiveRegion(f.body_region_key)}
                            onChange={(e) => setDraftValues((p) => ({ ...p, [f.id]: e.target.value }))}
                            className="h-9"
                          />
                          {w && w.map((warn, i) => (
                            <p key={i} className="flex items-start gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                              <span>{warn.message}</span>
                            </p>
                          ))}
                        </div>
                      )
                    })}
                  </div>

                  {/* Fit preference */}
                  <div className="space-y-2 border-t border-border pt-4">
                    <Label>Fit Preference</Label>
                    <div className="flex gap-2">
                      {(['slim', 'regular', 'loose'] as FitPreference[]).map((fit) => (
                        <Button
                          key={fit}
                          type="button"
                          variant={fitPreference === fit ? 'default' : 'outline'}
                          size="sm"
                          className="capitalize"
                          onClick={() => setFitPreference(fit)}
                        >
                          {fit} fit
                        </Button>
                      ))}
                    </div>
                  </div>

                  {/* Style options */}
                  {activeTemplate && activeTemplate.style_options_schema.length > 0 && (
                    <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
                      {activeTemplate.style_options_schema.map((opt) => (
                        <div key={opt.key} className="space-y-1">
                          <Label className="text-xs">{opt.label}</Label>
                          <Select
                            value={styleOptions[opt.key] || ''}
                            onValueChange={(val) => setStyleOptions((p) => ({ ...p, [opt.key]: val }))}
                          >
                            <SelectTrigger className="h-9"><SelectValue placeholder={`Select ${opt.label.toLowerCase()}`} /></SelectTrigger>
                            <SelectContent>
                              {opt.options.map((choice) => (
                                <SelectItem key={choice} value={choice}>{choice}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1 border-t border-border pt-4">
                    <Label htmlFor="meas-notes">Masterji Notes</Label>
                    <Textarea id="meas-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Slope shoulder, broad chest, posture notes..." />
                  </div>

                  {hasWarnings && (
                    <label className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 cursor-pointer dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      <input
                        type="checkbox"
                        checked={ackWarnings}
                        onChange={(e) => setAckWarnings(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-amber-600"
                      />
                      <span>
                        I double-checked the highlighted unusual value(s) / big change(s) from the previous version and confirm they are accurate.
                      </span>
                    </label>
                  )}

                  <div className="flex justify-end">
                    <Button size="lg" onClick={() => saveVersion.mutate()} disabled={saveVersion.isPending}>
                      {saveVersion.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      Save New Version {latestSet ? `(v${latestSet.version_no + 1})` : '(v1)'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="compare">
          <Card>
            <CardHeader>
              <CardTitle>Compare Measurement Versions</CardTitle>
              <CardDescription>Spot body changes or fitting adjustments across dated snapshots.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {sets.length === 0 ? (
                <EmptyState title="No versions yet" description="Save a measurement version first to compare history." />
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 max-w-lg">
                    <div className="space-y-1">
                      <Label className="text-xs">Base Version</Label>
                      <Select value={compareLeftId} onValueChange={setCompareLeftId}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {sets.map((s) => (
                            <SelectItem key={s.id} value={s.id}>v{s.version_no} — {formatDateTimeDDMMYYYY(s.created_at)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Compare With</Label>
                      <Select value={compareRightId} onValueChange={setCompareRightId}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {sets.map((s) => (
                            <SelectItem key={s.id} value={s.id}>v{s.version_no} — {formatDateTimeDDMMYYYY(s.created_at)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                          <th className="py-2 pr-4">Field</th>
                          <th className="py-2 pr-4 text-right">Base</th>
                          <th className="py-2 pr-4 text-right">Selected</th>
                          <th className="py-2 text-right">Difference</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {fields.map((f) => {
                          const left = valuesBySet.get(compareLeftId)?.get(f.id)
                          const right = valuesBySet.get(compareRightId)?.get(f.id)
                          return (
                            <tr key={f.id}>
                              <td className="py-2 pr-4 font-medium">{f.label}</td>
                              <td className="py-2 pr-4 text-right text-muted-foreground">
                                {left !== undefined ? formatMeasurement(left, unit) : '—'}
                              </td>
                              <td className="py-2 pr-4 text-right font-semibold">
                                {right !== undefined ? formatMeasurement(right, unit) : '—'}
                              </td>
                              <td className="py-2 text-right">
                                {left !== undefined && right !== undefined ? (
                                  <Badge variant={Math.abs(right - left) < 0.01 ? 'secondary' : 'warning'}>
                                    {formatDelta(right, left, unit)}
                                  </Badge>
                                ) : '—'}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Printable Measurement Sheet with Body Diagram */}
      <PrintPreviewModal
        open={printOpen}
        onOpenChange={setPrintOpen}
        title={`Measurement Sheet — ${activeTemplate?.name ?? ''}`}
        defaultSize="a4"
        availableSizes={['a4', 'a5']}
      >
        {() =>
          latestSet && activeTemplate ? (
            <div className="space-y-4 text-xs">
              <div className="flex justify-between border-b border-slate-200 pb-2">
                <div>
                  <div className="font-bold text-sm">{activeMember ? `${activeMember.name} (${activeMember.relation})` : customer.name}</div>
                  <div className="text-slate-600">Account: {customer.name} · Ph: {customer.phone}</div>
                </div>
                <div className="text-right">
                  <div><strong>Garment:</strong> {activeTemplate.name} (v{latestSet.version_no})</div>
                  <div><strong>Fit:</strong> <span className="capitalize">{latestSet.fit_preference}</span></div>
                  <div><strong>Date:</strong> {formatDateTimeDDMMYYYY(latestSet.created_at)}</div>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-4 items-start">
                <div className="col-span-5">
                  <BodyDiagram diagramKey={activeTemplate.diagram_key} activeRegion={null} className="border-slate-300 bg-white" />
                </div>
                <div className="col-span-7 space-y-3">
                  <table className="w-full border border-slate-300 text-[11px]">
                    <thead className="bg-slate-100">
                      <tr className="text-left">
                        <th className="border border-slate-300 px-2 py-1">Measurement</th>
                        <th className="border border-slate-300 px-2 py-1 text-right">Value ({unit})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fields.map((f) => {
                        const valIn = valuesBySet.get(latestSet.id)?.get(f.id)
                        return (
                          <tr key={f.id}>
                            <td className="border border-slate-300 px-2 py-1">{f.label}</td>
                            <td className="border border-slate-300 px-2 py-1 text-right font-bold">
                              {valIn !== undefined ? formatMeasurement(valIn, unit) : '—'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>

                  {Object.keys(latestSet.style_options ?? {}).length > 0 && (
                    <div className="rounded border border-slate-300 p-2">
                      <div className="font-semibold mb-1">Style Options</div>
                      <div className="grid grid-cols-2 gap-1 text-[10px]">
                        {Object.entries(latestSet.style_options).map(([k, v]) => (
                          <div key={k}><span className="capitalize text-slate-600">{k.replace(/_/g, ' ')}:</span> <strong>{v}</strong></div>
                        ))}
                      </div>
                    </div>
                  )}

                  {latestSet.notes && (
                    <div className="rounded border border-slate-300 p-2 text-[10px]">
                      <strong>Notes:</strong> {latestSet.notes}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null
        }
      </PrintPreviewModal>
    </div>
  )
}
