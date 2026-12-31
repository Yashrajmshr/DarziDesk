import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Copy, Link2, MessageSquareHeart, RotateCcw, Star } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { formatDateTimeDDMMYYYY } from '@/lib/dates'
import { useEnrichedJobs } from '@/hooks/useOrders'
import type { JobFeedback } from '@/lib/operationsTypes'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, LoadingState } from '@/components/common/StateViews'

export function FeedbackInboxPage() {
  const queryClient = useQueryClient()
  const jobsQuery = useEnrichedJobs()
  const [selectedJobId, setSelectedJobId] = useState('')
  const [generatedUrl, setGeneratedUrl] = useState('')

  const feedbackQuery = useQuery({
    queryKey: ['job_feedback'],
    queryFn: async () => {
      const { data, error } = await supabase.from('job_feedback').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as JobFeedback[]
    },
  })

  const createLink = useMutation({
    mutationFn: async () => {
      if (!selectedJobId) throw new Error('Select a delivered/completed job')
      const { data, error } = await supabase.rpc('create_feedback_link', { p_job_id: selectedJobId })
      if (error) throw error
      return `${window.location.origin}/f/${data as string}`
    },
    onSuccess: (url) => {
      setGeneratedUrl(url)
      toast.success('Expiring feedback link generated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const openRework = useMutation({
    mutationFn: async (feedbackId: string) => {
      const { error } = await supabase.rpc('open_rework_from_feedback', {
        p_feedback_id: feedbackId,
        p_reason: 'Opened from low-rating customer feedback',
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['job_feedback'] }),
        queryClient.invalidateQueries({ queryKey: ['service_jobs'] }),
      ])
      toast.success('Rework job opened and sent back to workshop')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const jobMap = new Map((jobsQuery.data ?? []).map((j) => [j.id, j]))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Customer Feedback</h1>
        <p className="text-sm text-muted-foreground">
          Generate no-login feedback links after delivery. Low ratings (≤ 2★) alert the Owner and can open a Rework job in 1 click.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Link2 className="h-4 w-4 text-primary" /> Generate Feedback Link
          </CardTitle>
          <CardDescription>Share this 14-day expiring link via WhatsApp or SMS.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Select value={selectedJobId} onValueChange={setSelectedJobId}>
              <SelectTrigger className="w-72"><SelectValue placeholder="Choose job..." /></SelectTrigger>
              <SelectContent>
                {(jobsQuery.data ?? []).map((j) => (
                  <SelectItem key={j.id} value={j.id}>
                    {j.tag_number} · {j.garment_name} ({j.customer_name})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={() => createLink.mutate()} disabled={createLink.isPending}>
              Generate Link
            </Button>
          </div>
          {generatedUrl && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs font-mono">
              <span className="truncate">{generatedUrl}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(generatedUrl)
                  toast.success('Copied link')
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquareHeart className="h-4 w-4 text-primary" /> Feedback Inbox
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {feedbackQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={3} /></div>
          ) : (feedbackQuery.data ?? []).length === 0 ? (
            <div className="p-6"><EmptyState title="No feedback yet" description="Share a feedback link with a customer after delivery." /></div>
          ) : (
            <div className="divide-y divide-border">
              {(feedbackQuery.data ?? []).map((fb) => {
                const job = jobMap.get(fb.job_id)
                return (
                  <div key={fb.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-bold text-sm">
                          <Star className="h-4 w-4 fill-amber-500 text-amber-500" /> {fb.rating} / 5
                        </span>
                        {fb.low_rating_alert && (
                          <Badge variant="destructive"><AlertTriangle className="h-3 w-3" /> Low Rating Alert</Badge>
                        )}
                        {fb.rework_opened && <Badge variant="warning">Rework Opened</Badge>}
                      </div>
                      <div className="text-sm">{fb.comment || <span className="text-muted-foreground">No comment</span>}</div>
                      <div className="text-xs text-muted-foreground">
                        {job ? `${job.tag_number} · ${job.garment_name} (${job.customer_name})` : 'Job'} · {formatDateTimeDDMMYYYY(fb.created_at)}
                      </div>
                    </div>
                    {fb.low_rating_alert && !fb.rework_opened && (
                      <Button variant="destructive" size="sm" onClick={() => openRework.mutate(fb.id)} disabled={openRework.isPending}>
                        <RotateCcw className="h-3.5 w-3.5" /> Open Rework Job
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
