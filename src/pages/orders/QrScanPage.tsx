import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, CheckCircle2, Loader2, QrCode, Search } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { ORDER_TYPE_LABELS } from '@/lib/orderHelpers'
import type { OrderType } from '@/lib/orderTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

interface QrLookupResult {
  found: boolean
  job_id?: string
  tag_number?: string
  order_no?: string
  customer_name?: string
  order_type?: OrderType
  garment_name?: string
  due_date?: string
  special_state?: string
  current_stage_id?: string
  current_stage_name?: string
  next_stage_id?: string | null
  next_stage_name?: string | null
}

export function QrScanPage() {
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')
  const [result, setResult] = useState<QrLookupResult | null>(null)

  const lookup = useMutation({
    mutationFn: async (inputCode: string) => {
      const { data, error } = await supabase.rpc('lookup_job_by_qr', { p_code: inputCode.trim() })
      if (error) throw error
      return data as QrLookupResult
    },
    onSuccess: (res) => {
      setResult(res)
      if (!res.found) toast.error('No matching garment tag or QR found')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const moveNext = useMutation({
    mutationFn: async () => {
      if (!result?.job_id || !result?.next_stage_id) return
      const { error } = await supabase.rpc('transition_job_stage', {
        p_job_id: result.job_id,
        p_to_stage_id: result.next_stage_id,
        p_action: 'stage_change',
        p_reason: '',
        p_note: 'Moved via QR scan',
      })
      if (error) throw error
    },
    onSuccess: async () => {
      toast.success(`Moved ${result?.tag_number} to ${result?.next_stage_name}`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['service_jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['my_jobs'] }),
      ])
      if (code.trim()) lookup.mutate(code)
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Garment QR &amp; Tag Scanner</h1>
        <p className="text-sm text-muted-foreground">
          Scan a garment QR code or enter its Tag Number (e.g. <code className="font-mono">TAG-DEMO-1</code>) to inspect and advance to the next stage in one click.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <QrCode className="h-4 w-4 text-primary" /> Scan or Enter Tag
          </CardTitle>
          <CardDescription>Works with any USB/Bluetooth barcode/QR scanner or manual tag entry.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (code.trim()) lookup.mutate(code)
            }}
            className="flex gap-2"
          >
            <Input
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Scan QR token or type TAG-DEMO-1..."
              className="h-11 font-mono"
            />
            <Button type="submit" size="lg" disabled={lookup.isPending}>
              {lookup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Find
            </Button>
          </form>
        </CardContent>
      </Card>

      {result?.found && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xl font-bold text-primary">{result.tag_number}</span>
              <Badge>{result.current_stage_name}</Badge>
            </div>
            <CardDescription>
              {result.order_no} · {result.customer_name} · {result.order_type ? ORDER_TYPE_LABELS[result.order_type] : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Garment</div>
                <div className="font-semibold">{result.garment_name}</div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Due Date</div>
                <div className="font-semibold">{formatDateDDMMYYYY(result.due_date)}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              {result.next_stage_id ? (
                <Button size="lg" onClick={() => moveNext.mutate()} disabled={moveNext.isPending}>
                  {moveNext.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                  Move to: {result.next_stage_name}
                </Button>
              ) : (
                <Badge variant="success" className="py-2 px-3">
                  <CheckCircle2 className="h-4 w-4" /> Final Stage Reached
                </Badge>
              )}
              <Button variant="outline" size="lg" asChild>
                <Link to={`/orders/jobs/${result.job_id}`}>Open Full Job</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
