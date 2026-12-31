import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Clock } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useEnrichedJobs, useWorkflowStages } from '@/hooks/useOrders'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { getJobStatusBadge, ORDER_TYPE_LABELS } from '@/lib/orderHelpers'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'

export function MyJobsPage() {
  const queryClient = useQueryClient()
  const jobsQuery = useEnrichedJobs()
  const stagesQuery = useWorkflowStages()

  const advance = useMutation({
    mutationFn: async (params: { jobId: string; nextStageId: string }) => {
      const { error } = await supabase.rpc('transition_job_stage', {
        p_job_id: params.jobId,
        p_to_stage_id: params.nextStageId,
        p_action: 'stage_change',
        p_reason: '',
        p_note: 'Advanced from My Jobs',
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['enriched_jobs'] })
      toast.success('Stage updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  if (jobsQuery.isLoading || stagesQuery.isLoading) return <LoadingState rows={4} label="Loading assigned jobs..." />
  if (jobsQuery.error) return <ErrorState message={(jobsQuery.error as Error).message} onRetry={() => jobsQuery.refetch()} />

  const activeJobs = (jobsQuery.data ?? []).filter((j) => !j.is_terminal && j.special_state !== 'cancelled')

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Assigned Jobs</h1>
        <p className="text-sm text-muted-foreground">Tap a job to view measurements, add photos/notes, or move to the next stage.</p>
      </div>

      {activeJobs.length === 0 ? (
        <EmptyState title="All caught up!" description="No pending tailoring or dry-clean jobs are currently assigned to you." />
      ) : (
        <div className="space-y-3">
          {activeJobs.map((job) => {
            const stages = (stagesQuery.data ?? []).filter((s) => s.order_type === job.order_type && s.is_active)
            const currentIdx = stages.findIndex((s) => s.id === job.current_stage_id)
            const nextStage = currentIdx >= 0 ? stages[currentIdx + 1] : null
            const statusBadge = getJobStatusBadge({
              isOverdue: job.is_overdue,
              specialState: job.special_state,
              isTerminal: job.is_terminal,
            })

            return (
              <Card key={job.id} className={cn(job.is_overdue && 'border-red-400 bg-red-50/40 dark:bg-red-950/20')}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold">{job.tag_number}</span>
                        <Badge variant="secondary">{ORDER_TYPE_LABELS[job.order_type]}</Badge>
                        {statusBadge && <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>}
                      </div>
                      <h2 className="mt-1 text-base font-bold">{job.garment_name}</h2>
                      <div className="text-xs text-muted-foreground">{job.customer_name}</div>
                    </div>
                    <div className={cn('inline-flex items-center gap-1 text-xs font-semibold', job.is_overdue ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground')}>
                      <Clock className="h-3.5 w-3.5" />
                      {formatDateDDMMYYYY(job.due_date)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: job.stage_color }} />
                    <span>Stage: <strong>{job.stage_name}</strong></span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button variant="outline" size="sm" asChild className="flex-1">
                      <Link to={`/orders/jobs/${job.id}`}>Open Details</Link>
                    </Button>
                    {nextStage && (
                      <Button
                        size="sm"
                        className="flex-1"
                        disabled={advance.isPending}
                        onClick={() => advance.mutate({ jobId: job.id, nextStageId: nextStage.id })}
                      >
                        {nextStage.name} <ArrowRight className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
