import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import type { DiagramKey, MeasurementField, MeasurementTemplate } from '@/lib/customerTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ErrorState, LoadingState } from '@/components/common/StateViews'

const REGION_OPTIONS = [
  'neck', 'shoulder', 'chest', 'waist', 'hip', 'sleeve', 'bicep', 'cuff',
  'length_upper', 'length_full', 'outseam', 'inseam', 'rise', 'thigh', 'knee', 'ankle',
]

export function MeasurementTemplatesTab() {
  const queryClient = useQueryClient()
  const [tplOpen, setTplOpen] = useState(false)
  const [tplName, setTplName] = useState('')
  const [diagramKey, setDiagramKey] = useState<DiagramKey>('upper_male')
  const [genderCategory, setGenderCategory] = useState<'gents' | 'ladies' | 'unisex'>('gents')
  const [selectedTplId, setSelectedTplId] = useState<string | null>(null)
  const [fieldLabel, setFieldLabel] = useState('')
  const [fieldRegion, setFieldRegion] = useState('chest')
  const [fieldMin, setFieldMin] = useState('')
  const [fieldMax, setFieldMax] = useState('')

  const templatesQuery = useQuery({
    queryKey: ['measurement_templates'],
    queryFn: async () => {
      const { data, error } = await supabase.from('measurement_templates').select('*').order('sort_order')
      if (error) throw error
      return data as MeasurementTemplate[]
    },
  })

  const activeId = selectedTplId ?? templatesQuery.data?.[0]?.id ?? null

  const fieldsQuery = useQuery({
    queryKey: ['measurement_fields', activeId],
    enabled: Boolean(activeId),
    queryFn: async () => {
      const { data, error } = await supabase.from('measurement_fields').select('*').eq('template_id', activeId!).order('sort_order')
      if (error) throw error
      return data as MeasurementField[]
    },
  })

  const addTemplate = useMutation({
    mutationFn: async () => {
      if (tplName.trim().length < 2) throw new Error('Enter a template name')
      const { error } = await supabase.rpc('upsert_measurement_template', {
        p_id: null,
        p_name: tplName.trim(),
        p_diagram_key: diagramKey,
        p_style_options_schema: [],
        p_sort_order: (templatesQuery.data?.length ?? 8) + 1,
        p_gender_category: genderCategory,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['measurement_templates'] })
      setTplName('')
      setTplOpen(false)
      toast.success('Measurement template added')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const addField = useMutation({
    mutationFn: async () => {
      if (!activeId) throw new Error('Select a template')
      if (!fieldLabel.trim()) throw new Error('Enter field label')
      const key = fieldLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')
      const { error } = await supabase.from('measurement_fields').insert({
        template_id: activeId,
        field_key: key,
        label: fieldLabel.trim(),
        body_region_key: fieldRegion,
        normal_min_in: fieldMin ? Number(fieldMin) : null,
        normal_max_in: fieldMax ? Number(fieldMax) : null,
        sort_order: (fieldsQuery.data?.length ?? 0) + 1,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['measurement_fields', activeId] })
      setFieldLabel('')
      setFieldMin('')
      setFieldMax('')
      toast.success('Field added to template')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  if (templatesQuery.isLoading) return <LoadingState rows={4} />
  if (templatesQuery.error) return <ErrorState message={(templatesQuery.error as Error).message} />

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle>Measurement Templates</CardTitle>
          <CardDescription>Owner-only. Default 8 garments included; add new garment templates or custom fields.</CardDescription>
        </div>
        <Button onClick={() => setTplOpen(true)}><Plus className="h-4 w-4" /> Add Template</Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {(templatesQuery.data ?? []).map((t) => (
            <Button
              key={t.id}
              type="button"
              size="sm"
              variant={t.id === activeId ? 'default' : 'outline'}
              onClick={() => setSelectedTplId(t.id)}
            >
              {t.name}
              <span className="ml-1.5 text-[10px] opacity-75 capitalize">
                ({t.gender_category || 'unisex'})
              </span>
            </Button>
          ))}
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-sm font-semibold">Fields ({fieldsQuery.data?.length ?? 0})</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(fieldsQuery.data ?? []).map((f) => (
              <div key={f.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
                <div>
                  <span className="font-medium">{f.label}</span>
                  <span className="ml-2 text-muted-foreground">({f.body_region_key})</span>
                </div>
                <Badge variant="outline">
                  {f.normal_min_in ?? '?'}–{f.normal_max_in ?? '?'} in
                </Badge>
              </div>
            ))}
          </div>

          <div className="grid gap-2 pt-3 sm:grid-cols-5 items-end">
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">New Field Label</Label>
              <Input value={fieldLabel} onChange={(e) => setFieldLabel(e.target.value)} placeholder="e.g. Daman Width" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Diagram Zone</Label>
              <Select value={fieldRegion} onValueChange={setFieldRegion}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REGION_OPTIONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <Input placeholder="Min" type="number" value={fieldMin} onChange={(e) => setFieldMin(e.target.value)} className="h-9" />
              <Input placeholder="Max" type="number" value={fieldMax} onChange={(e) => setFieldMax(e.target.value)} className="h-9" />
            </div>
            <Button type="button" onClick={() => addField.mutate()} disabled={addField.isPending} className="h-9">
              {addField.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add Field'}
            </Button>
          </div>
        </div>
      </CardContent>

      <Dialog open={tplOpen} onOpenChange={setTplOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New Garment Template</DialogTitle>
            <DialogDescription>Add custom garment types like Waistcoat, Bandhgala, or Gown.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Template Name</Label><Input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Nehru Jacket" /></div>
            <div className="space-y-1">
              <Label>Section (Gents / Ladies)</Label>
              <Select value={genderCategory} onValueChange={(v) => setGenderCategory(v as 'gents' | 'ladies' | 'unisex')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="gents">Gents</SelectItem>
                  <SelectItem value="ladies">Ladies</SelectItem>
                  <SelectItem value="unisex">Both (Unisex)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Body Diagram</Label>
              <Select value={diagramKey} onValueChange={(v) => setDiagramKey(v as DiagramKey)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="upper_male">Upper Body (Men)</SelectItem>
                  <SelectItem value="upper_female">Upper Body (Women)</SelectItem>
                  <SelectItem value="lower">Lower Body</SelectItem>
                  <SelectItem value="full_male">Full Body (Men)</SelectItem>
                  <SelectItem value="full_female">Full Body (Women)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTplOpen(false)}>Cancel</Button>
            <Button onClick={() => addTemplate.mutate()} disabled={addTemplate.isPending}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
