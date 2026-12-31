import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCircle2, Loader2, Star } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { BrandMark } from '@/components/common/BrandMark'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface FeedbackMeta {
  valid: boolean
  reason?: string
  shop_name?: string
  tag_number?: string
  garment_name?: string
}

export function PublicFeedbackPage() {
  const { token } = useParams<{ token: string }>()
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [done, setDone] = useState(false)

  const metaQuery = useQuery({
    queryKey: ['public_feedback_meta', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_public_feedback_meta', { p_token: token! })
      if (error) throw error
      return data as FeedbackMeta
    },
  })

  const submit = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('submit_public_feedback', {
        p_token: token!,
        p_rating: rating,
        p_comment: comment.trim(),
      })
      if (error) throw error
    },
    onSuccess: () => setDone(true),
  })

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <BrandMark className="mb-2 h-11 w-11" />
          <CardTitle className="text-xl">{metaQuery.data?.shop_name ?? 'DarziDesk'}</CardTitle>
          <CardDescription>Share your garment &amp; service feedback</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {metaQuery.isLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          ) : done ? (
            <div className="space-y-2 py-6 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <div className="font-semibold">Thank you for your feedback!</div>
              <p className="text-xs text-muted-foreground">We appreciate your time.</p>
            </div>
          ) : !metaQuery.data?.valid ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              {metaQuery.data?.reason ?? 'This feedback link is invalid or expired.'}
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-center text-xs">
                <div className="font-mono font-bold">{metaQuery.data.tag_number}</div>
                <div className="text-muted-foreground">{metaQuery.data.garment_name}</div>
              </div>
              <div className="flex justify-center gap-2 py-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`Rate ${n} stars`}
                    className="p-1 cursor-pointer"
                  >
                    <Star
                      className={cn(
                        'h-8 w-8 transition-colors',
                        n <= rating ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground/40',
                      )}
                    />
                  </button>
                ))}
              </div>
              <Textarea
                rows={3}
                placeholder="How was the fit, stitching, or finish? (optional)"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              {submit.error && <p className="text-xs text-destructive">{(submit.error as Error).message}</p>}
              <Button className="w-full" size="lg" onClick={() => submit.mutate()} disabled={submit.isPending}>
                {submit.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Submit Feedback
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
