import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Check, Pencil, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useWorkflowStages } from '@/hooks/useOrders'
import type { OrderType, WorkflowStage } from '@/lib/orderTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ErrorState, LoadingState } from '@/components/common/StateViews'

export function WorkflowStagesTab() {
  const queryClient = useQueryClient()
  const stagesQuery = useWorkflowStages()
  const [type, setType] = useState<OrderType>('stitching')
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('#0f766e')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')

  const saveStage = useMutation({
    mutationFn: async (params: { id: string | null; name: string; color_hex: string; sort_order: number; is_terminal: boolean }) => {
      const { error } = await supabase.rpc('save_workflow_stage', {
        p_id: params.id,
        p_order_type: type,
        p_name: params.name,
        p_color_hex: params.color_hex,
        p_sort_order: params.sort_order,
        p_is_terminal: params.is_terminal,
        p_is_active: true,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setNewName('')
      await queryClient.invalidateQueries({ queryKey: ['workflow_stages'] })
      toast.success('Workflow stages updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  if (stagesQuery.isLoading) return <LoadingState rows={4} />
  if (stagesQuery.error) return <ErrorState message={(stagesQuery.error as Error).message} />

  const list = (stagesQuery.data ?? []).filter((s) => s.order_type === type && s.is_active)

  const swap = async (a: WorkflowStage, b: WorkflowStage) => {
    await saveStage.mutateAsync({ id: a.id, name: a.name, color_hex: a.color_hex, sort_order: b.sort_order, is_terminal: a.is_terminal })
    await saveStage.mutateAsync({ id: b.id, name: b.name, color_hex: b.color_hex, sort_order: a.sort_order, is_terminal: b.is_terminal })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Workflow Stages</CardTitle>
        <CardDescription>Owner-only. Rename, add, or reorder stages for Stitching, Alteration, and Dry Clean.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs value={type} onValueChange={(v) => setType(v as OrderType)}>
          <TabsList>
            <TabsTrigger value="stitching">Stitching</TabsTrigger>
            <TabsTrigger value="alteration">Alteration</TabsTrigger>
            <TabsTrigger value="dry_clean">Dry Clean</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="space-y-2">
          {list.map((s, idx) => (
            <div key={s.id} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
              <span className="h-3.5 w-3.5 rounded-full shrink-0" style={{ backgroundColor: s.color_hex }} />
              <span className="text-xs font-mono text-muted-foreground w-6">{idx + 1}.</span>
              {editingId === s.id ? (
                <div className="flex flex-1 items-center gap-1.5">
                  <Input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-8 text-sm"
                    autoFocus
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={async () => {
                      if (editName.trim().length >= 1) {
                        await saveStage.mutateAsync({ id: s.id, name: editName.trim(), color_hex: s.color_hex, sort_order: s.sort_order, is_terminal: s.is_terminal })
                      }
                      setEditingId(null)
                    }}
                  >
                    <Check className="h-4 w-4 text-emerald-600" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingId(null)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <>
                  <span className="flex-1 text-sm font-medium">{s.name}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Rename ${s.name}`}
                    onClick={() => { setEditingId(s.id); setEditName(s.name) }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
              {s.is_terminal && <Badge variant="success">Terminal</Badge>}
              <Button variant="ghost" size="icon" disabled={idx === 0} onClick={() => swap(s, list[idx - 1])}>
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" disabled={idx === list.length - 1} onClick={() => swap(s, list[idx + 1])}>
                <ArrowDown className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>

        <div className="flex gap-2 border-t border-border pt-4">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Add stage name..." className="max-w-xs" />
          <Input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} className="w-14 p-1" />
          <Button disabled={newName.trim().length < 2 || saveStage.isPending} onClick={() => saveStage.mutate({ id: null, name: newName.trim(), color_hex: newColor, sort_order: list.length + 1, is_terminal: false })}>
            <Plus className="h-4 w-4" /> Add Stage
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
