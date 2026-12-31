import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Clock, Loader2, Scissors } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { BrandMark } from '@/components/common/BrandMark'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

interface TrackingStatus {
  valid: boolean
  reason?: string
  shop_name?: string
  tag_number?: string
  garment_name?: string
  order_type?: string
  stage_name?: string
  is_delivered?: boolean
  special_state?: string
  due_date?: string
}

export function PublicTrackingPage() {
  const { token } = useParams<{ token: string }>()

  const statusQuery = useQuery({
    queryKey: ['public_tracking', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_public_tracking_status', { p_token: token! })
      if (error) throw error
      return data as TrackingStatus
    },
  })

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <BrandMark className="mb-2 h-11 w-11" />
          <CardTitle className="text-xl">{statusQuery.data?.shop_name ?? 'DarziDesk'}</CardTitle>
          <CardDescription>Live Garment Order Status</CardDescription>
        </CardHeader>
        <CardContent>
          {statusQuery.isLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          ) : !statusQuery.data?.valid ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              {statusQuery.data?.reason ?? 'Tracking link is invalid or expired.'}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-muted/30 p-4 text-center">
                <div className="font-mono text-2xl font-bold text-primary">{statusQuery.data.tag_number}</div>
                <div className="mt-1 text-sm font-medium">{statusQuery.data.garment_name}</div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-border p-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  {statusQuery.data.is_delivered ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <Scissors className="h-5 w-5 text-primary" />
                  )}
                  <span>Current Stage</span>
                </div>
                <Badge variant={statusQuery.data.is_delivered ? 'success' : 'default'}>
                  {statusQuery.data.stage_name}
                </Badge>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-border p-4 text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <Clock className="h-4 w-4" /> Expected Delivery
                </span>
                <span className="font-semibold">{formatDateDDMMYYYY(statusQuery.data.due_date)}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
