import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  Calendar as CalendarIcon,
  Columns3,
  List,
  Plus,
  Printer,
  Search,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/lib/roles'
import { useAssignableStaff, useEnrichedJobs, useWorkflowStages } from '@/hooks/useOrders'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { getJobStatusBadge, isBackwardStageMove, ORDER_TYPE_LABELS } from '@/lib/orderHelpers'
import type { EnrichedJob, OrderType, WorkflowStage } from '@/lib/orderTypes'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function OrdersBoardPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()

  const canCreate = hasPermission(profile?.role, 'manage_orders')

  const [view, setView] = useState<'kanban' | 'list' | 'calendar'>('kanban')
  const [typeFilter, setTypeFilter] = useState<OrderType>('stitching')
  const [listTypeFilter, setListTypeFilter] = useState<'all' | OrderType>('all')
  const [staffFilter, setStaffFilter] = useState('all')
  const [dueFilter, setDueFilter] = useState('')
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [printOpen, setPrintOpen] = useState(false)

  // Rework reason modal triggered on backward drag
  const [reworkPending, setReworkPending] = useState<{ job: EnrichedJob; toStage: WorkflowStage } | null>(null)
  const [reworkReason, setReworkReason] = useState('')

  const jobsQuery = useEnrichedJobs()
  const stagesQuery = useWorkflowStages()
  const staffQuery = useAssignableStaff()

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const activeStages = useMemo(
    () => (stagesQuery.data ?? []).filter((s) => s.order_type === typeFilter && s.is_active),
    [stagesQuery.data, typeFilter],
  )

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (jobsQuery.data ?? []).filter((j) => {
      if (view === 'kanban' && j.order_type !== typeFilter) return false
      if (view !== 'kanban' && listTypeFilter !== 'all' && j.order_type !== listTypeFilter) return false
      if (staffFilter !== 'all' && j.assigned_staff_id !== staffFilter) return false
      if (dueFilter && j.due_date !== dueFilter) return false
      if (!q) return true
      return (
        j.tag_number.toLowerCase().includes(q) ||
        j.order_no.toLowerCase().includes(q) ||
        j.garment_name.toLowerCase().includes(q) ||
        j.customer_name.toLowerCase().includes(q)
      )
    })
  }, [jobsQuery.data, view, typeFilter, listTypeFilter, staffFilter, dueFilter, search])

  const moveJob = useMutation({
    mutationFn: async (params: { jobId: string; toStageId: string; action: 'stage_change' | 'rework'; reason: string }) => {
      const { error } = await supabase.rpc('transition_job_stage', {
        p_job_id: params.jobId,
        p_to_stage_id: params.toStageId,
        p_action: params.action,
        p_reason: params.reason,
        p_note: '',
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setReworkPending(null)
      setReworkReason('')
      await queryClient.invalidateQueries({ queryKey: ['enriched_jobs'] })
      toast.success('Stage updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const handleDragEnd = (event: DragEndEvent) => {
    const jobId = String(event.active.id)
    const toStageId = event.over ? String(event.over.id) : null
    if (!toStageId) return

    const job = (jobsQuery.data ?? []).find((j) => j.id === jobId)
    const toStage = activeStages.find((s) => s.id === toStageId)
    if (!job || !toStage || job.current_stage_id === toStage.id) return

    if (isBackwardStageMove(job.stage_order, toStage.sort_order)) {
      setReworkPending({ job, toStage })
      return
    }

    moveJob.mutate({ jobId: job.id, toStageId: toStage.id, action: 'stage_change', reason: '' })
  }

  // Group jobs by due date for Calendar view
  const jobsByDate = useMemo(() => {
    const map = new Map<string, EnrichedJob[]>()
    for (const j of filteredJobs) {
      const list = map.get(j.due_date) ?? []
      list.push(j)
      map.set(j.due_date, list)
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [filteredJobs])

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Service Orders &amp; Stages</h1>
          <p className="text-sm text-muted-foreground">
            Stitching, alteration &amp; dry cleaning. Overdue jobs are highlighted in red.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setPrintOpen(true)}>
            <Printer className="h-4 w-4" /> Print Report
          </Button>
          {canCreate && (
            <Button asChild>
              <Link to="/orders/new">
                <Plus className="h-4 w-4" /> New Order
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={view} onValueChange={(v) => setView(v as typeof view)}>
          <TabsList>
            <TabsTrigger value="kanban"><Columns3 className="h-4 w-4" /> Kanban</TabsTrigger>
            <TabsTrigger value="list"><List className="h-4 w-4" /> List</TabsTrigger>
            <TabsTrigger value="calendar"><CalendarIcon className="h-4 w-4" /> Calendar</TabsTrigger>
          </TabsList>
        </Tabs>

        {view === 'kanban' ? (
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as OrderType)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="stitching">Stitching</SelectItem>
              <SelectItem value="alteration">Alteration</SelectItem>
              <SelectItem value="dry_clean">Dry Clean</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <Select value={listTypeFilter} onValueChange={(v) => setListTypeFilter(v as typeof listTypeFilter)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="stitching">Stitching</SelectItem>
              <SelectItem value="alteration">Alteration</SelectItem>
              <SelectItem value="dry_clean">Dry Clean</SelectItem>
            </SelectContent>
          </Select>
        )}

        <Select value={staffFilter} onValueChange={setStaffFilter}>
          <SelectTrigger className="w-44"><SelectValue placeholder="All staff" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All staff</SelectItem>
            {(staffQuery.data ?? []).map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          type="date"
          value={dueFilter}
          onChange={(e) => setDueFilter(e.target.value)}
          className="w-40"
          aria-label="Filter by due date"
        />
        {dueFilter && (
          <Button variant="ghost" size="sm" onClick={() => setDueFilter('')}>Clear date</Button>
        )}

        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tag, order, garment..." className="pl-9" />
        </div>
      </div>

      {/* Content */}
      {jobsQuery.isLoading || stagesQuery.isLoading ? (
        <LoadingState rows={5} label="Loading jobs..." />
      ) : jobsQuery.error ? (
        <ErrorState message={(jobsQuery.error as Error).message} onRetry={() => jobsQuery.refetch()} />
      ) : view === 'kanban' ? (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div className="flex gap-3 overflow-x-auto pb-4">
            {activeStages.map((stage) => (
              <KanbanColumn
                key={stage.id}
                stage={stage}
                jobs={filteredJobs.filter((j) => j.current_stage_id === stage.id)}
                onOpenJob={(id) => navigate(`/orders/jobs/${id}`)}
              />
            ))}
          </div>
        </DndContext>
      ) : view === 'list' ? (
        <Card>
          <CardContent className="p-0">
            {filteredJobs.length === 0 ? (
              <div className="p-6"><EmptyState title="No jobs found" description="Create a service order or adjust filters." /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3">Tag / Order</th>
                      <th className="px-4 py-3">Garment &amp; Customer</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Stage</th>
                      <th className="px-4 py-3">Assigned</th>
                      <th className="px-4 py-3">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredJobs.map((j) => {
                      const stBadge = getJobStatusBadge({
                        isOverdue: j.is_overdue,
                        specialState: j.special_state,
                        isTerminal: j.is_terminal,
                      })
                      return (
                        <tr
                          key={j.id}
                          onClick={() => navigate(`/orders/jobs/${j.id}`)}
                          className={cn('cursor-pointer hover:bg-muted/30', j.is_overdue && 'bg-red-50/70 dark:bg-red-950/20')}
                        >
                          <td className="px-4 py-3 font-mono text-xs">
                            <div className="font-bold">{j.tag_number}</div>
                            <div className="text-muted-foreground">{j.order_no}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{j.garment_name}</div>
                            <div className="text-xs text-muted-foreground">{j.customer_name}</div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="secondary">{ORDER_TYPE_LABELS[j.order_type]}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: j.stage_color }} />
                              <span className="font-medium">{j.stage_name}</span>
                              {stBadge && <Badge variant={stBadge.variant}>{stBadge.label}</Badge>}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">{j.assigned_staff_name}</td>
                          <td className={cn('px-4 py-3 text-xs font-semibold', j.is_overdue && 'text-red-600 dark:text-red-400')}>
                            {formatDateDDMMYYYY(j.due_date)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        /* Calendar View grouped chronologically by Due Date */
        <div className="space-y-4">
          {jobsByDate.length === 0 ? (
            <EmptyState title="No scheduled jobs" description="Jobs grouped by due date appear here." />
          ) : (
            jobsByDate.map(([date, list]) => {
              const anyOverdue = list.some((j) => j.is_overdue)
              return (
                <Card key={date} className={cn(anyOverdue && 'border-red-300 dark:border-red-900')}>
                  <div className={cn('flex items-center justify-between border-b border-border px-4 py-2.5', anyOverdue && 'bg-red-50/70 dark:bg-red-950/30')}>
                    <div className={cn('font-semibold text-sm', anyOverdue && 'text-red-700 dark:text-red-300')}>
                      Due {formatDateDDMMYYYY(date)} {anyOverdue ? '· Overdue items' : ''}
                    </div>
                    <Badge variant="outline">{list.length} job(s)</Badge>
                  </div>
                  <CardContent className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
                    {list.map((j) => (
                      <Link
                        key={j.id}
                        to={`/orders/jobs/${j.id}`}
                        className={cn(
                          'rounded-lg border p-3 text-sm transition hover:border-primary',
                          j.is_overdue ? 'border-red-300 bg-red-50/40 dark:border-red-900 dark:bg-red-950/20' : 'border-border bg-card',
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold">{j.tag_number}</span>
                          <Badge variant="secondary">{ORDER_TYPE_LABELS[j.order_type]}</Badge>
                        </div>
                        <div className="mt-1 font-medium">{j.garment_name}</div>
                        <div className="text-xs text-muted-foreground">{j.customer_name} · {j.stage_name}</div>
                      </Link>
                    ))}
                  </CardContent>
                </Card>
              )
            })
          )}
        </div>
      )}

      {/* Rework Reason Dialog (moving backward) */}
      <Dialog open={Boolean(reworkPending)} onOpenChange={(o) => !o && setReworkPending(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Move Back for Rework</DialogTitle>
            <DialogDescription>
              Returning <strong>{reworkPending?.job.tag_number}</strong> to{' '}
              <strong>{reworkPending?.toStage.name}</strong> requires a reason.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="rework-reason">Reason *</Label>
            <Input
              id="rework-reason"
              value={reworkReason}
              onChange={(e) => setReworkReason(e.target.value)}
              placeholder="e.g. Collar puckering, adjust waist 0.5 in"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReworkPending(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={reworkReason.trim().length < 3 || moveJob.isPending}
              onClick={() =>
                reworkPending &&
                moveJob.mutate({
                  jobId: reworkPending.job.id,
                  toStageId: reworkPending.toStage.id,
                  action: 'rework',
                  reason: reworkReason.trim(),
                })
              }
            >
              Confirm Rework
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Printable Orders by Stage Report */}
      <PrintPreviewModal open={printOpen} onOpenChange={setPrintOpen} title="Orders by Stage Report" defaultSize="a4" availableSizes={['a4', 'a5']}>
        {() => (
          <table className="w-full text-[10px] border border-slate-300">
            <thead className="bg-slate-100">
              <tr className="text-left">
                <th className="border border-slate-300 px-2 py-1">Tag</th>
                <th className="border border-slate-300 px-2 py-1">Type</th>
                <th className="border border-slate-300 px-2 py-1">Garment</th>
                <th className="border border-slate-300 px-2 py-1">Customer</th>
                <th className="border border-slate-300 px-2 py-1">Stage</th>
                <th className="border border-slate-300 px-2 py-1">Staff</th>
                <th className="border border-slate-300 px-2 py-1">Due</th>
              </tr>
            </thead>
            <tbody>
              {filteredJobs.map((j) => (
                <tr key={j.id}>
                  <td className="border border-slate-300 px-2 py-1 font-mono font-semibold">{j.tag_number}</td>
                  <td className="border border-slate-300 px-2 py-1">{ORDER_TYPE_LABELS[j.order_type]}</td>
                  <td className="border border-slate-300 px-2 py-1">{j.garment_name}</td>
                  <td className="border border-slate-300 px-2 py-1">{j.customer_name}</td>
                  <td className="border border-slate-300 px-2 py-1">{j.stage_name}{j.is_overdue ? ' (OVERDUE)' : ''}</td>
                  <td className="border border-slate-300 px-2 py-1">{j.assigned_staff_name}</td>
                  <td className="border border-slate-300 px-2 py-1 whitespace-nowrap">{formatDateDDMMYYYY(j.due_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </PrintPreviewModal>
    </div>
  )
}

function KanbanColumn({
  stage,
  jobs,
  onOpenJob,
}: {
  stage: WorkflowStage
  jobs: EnrichedJob[]
  onOpenJob: (id: string) => void
}) {
  const { isOver, setNodeRef } = useDroppable({ id: stage.id })

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex w-64 shrink-0 flex-col rounded-xl border border-border bg-muted/40 p-2.5 min-h-[260px] transition-colors',
        isOver && 'border-primary bg-accent/60',
      )}
    >
      <div className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: stage.color_hex }} />
          <span className="truncate text-xs font-semibold">{stage.name}</span>
        </div>
        <Badge variant="secondary" className="text-[10px] px-1.5">{jobs.length}</Badge>
      </div>

      <div className="flex-1 space-y-2">
        {jobs.map((job) => (
          <DraggableJobCard key={job.id} job={job} onOpen={() => onOpenJob(job.id)} />
        ))}
      </div>
    </div>
  )
}

function DraggableJobCard({ job, onOpen }: { job: EnrichedJob; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: job.id })
  const statusBadge = getJobStatusBadge({
    isOverdue: job.is_overdue,
    specialState: job.special_state,
    isTerminal: job.is_terminal,
  })

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      className={cn(
        'rounded-lg border bg-card p-3 text-xs shadow-xs cursor-grab active:cursor-grabbing space-y-1.5',
        job.is_overdue ? 'border-red-400 bg-red-50/60 dark:border-red-800 dark:bg-red-950/30' : 'border-border',
        isDragging && 'opacity-75 ring-2 ring-primary z-50',
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="font-mono font-bold text-[11px]">{job.tag_number}</span>
        {job.priority === 'urgent' && <Badge variant="destructive" className="text-[9px] px-1.5 py-0">Urgent</Badge>}
      </div>
      <div className="font-semibold text-sm leading-snug">{job.garment_name}</div>
      <div className="text-muted-foreground truncate">{job.customer_name}</div>
      <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-border/60">
        <span className={cn('font-medium', job.is_overdue ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground')}>
          Due {formatDateDDMMYYYY(job.due_date)}
        </span>
        {statusBadge && (
          <Badge variant={statusBadge.variant} className="text-[9px] px-1.5 py-0">
            {statusBadge.label}
          </Badge>
        )}
      </div>
    </div>
  )
}
