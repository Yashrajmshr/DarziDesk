import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, Loader2, Unlock, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useLocationContext } from '@/contexts/LocationContext'
import { formatDateDDMMYYYY, todayISO } from '@/lib/dates'
import { formatPaise, rupeesToPaise } from '@/lib/money'
import type { CashClosing } from '@/lib/operationsTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EmptyState, LoadingState } from '@/components/common/StateViews'

export function CashClosingPage() {
  const queryClient = useQueryClient()
  const { profile } = useAuth()
  const { activeLocation, activeLocationId, locations } = useLocationContext()
  const isOwner = profile?.role === 'owner'

  const [closingDate, setClosingDate] = useState(todayISO())
  const [openingRupees, setOpeningRupees] = useState('0')
  const [countedRupees, setCountedRupees] = useState('')
  const [varianceReason, setVarianceReason] = useState('')

  const [reopenTarget, setReopenTarget] = useState<CashClosing | null>(null)
  const [reopenReason, setReopenReason] = useState('')

  const closingsQuery = useQuery({
    queryKey: ['cash_closings', activeLocationId],
    queryFn: async () => {
      let q = supabase.from('cash_closings').select('*').order('closing_date', { ascending: false })
      if (activeLocationId && activeLocationId !== 'all') {
        q = q.eq('location_id', activeLocationId)
      }
      const { data, error } = await q
      if (error) throw error
      return data as CashClosing[]
    },
  })

  const closeDay = useMutation({
    mutationFn: async () => {
      const targetLoc = activeLocation?.id ?? locations[0]?.id
      if (!targetLoc) throw new Error('Select a showroom first')
      if (!countedRupees.trim()) throw new Error('Enter counted cash in drawer')
      const { error } = await supabase.rpc('close_day_cash', {
        p_location_id: targetLoc,
        p_closing_date: closingDate,
        p_opening_cash_paise: rupeesToPaise(Number(openingRupees || 0)),
        p_counted_cash_paise: rupeesToPaise(Number(countedRupees)),
        p_variance_reason: varianceReason.trim(),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['cash_closings'] })
      setCountedRupees('')
      setVarianceReason('')
      toast.success('Day cash closed & locked')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const reopenDay = useMutation({
    mutationFn: async () => {
      if (!reopenTarget) return
      const { error } = await supabase.rpc('reopen_cash_closing', {
        p_closing_id: reopenTarget.id,
        p_reason: reopenReason.trim(),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['cash_closings'] })
      setReopenTarget(null)
      setReopenReason('')
      toast.success('Day reopened for correction')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Daily Cash Closing</h1>
        <p className="text-sm text-muted-foreground">
          Reconcile opening cash, cash sales, refunds &amp; cash expenses. Closed days lock automatically; only the Owner can reopen.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wallet className="h-4 w-4 text-primary" /> Close Cash Drawer ({activeLocation?.name ?? locations[0]?.name ?? 'Main Showroom'})
          </CardTitle>
          <CardDescription>Server calculates expected cash from confirmed cash payments &amp; cash expenses.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-4 items-end">
          <div className="space-y-1">
            <Label className="text-xs">Date</Label>
            <Input type="date" value={closingDate} onChange={(e) => setClosingDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Opening Cash (INR)</Label>
            <Input type="number" step="0.01" min="0" value={openingRupees} onChange={(e) => setOpeningRupees(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Counted Cash (INR) *</Label>
            <Input type="number" step="0.01" min="0" value={countedRupees} onChange={(e) => setCountedRupees(e.target.value)} placeholder="0.00" />
          </div>
          <Button onClick={() => closeDay.mutate()} disabled={closeDay.isPending}>
            {closeDay.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            Close &amp; Lock Day
          </Button>
          <div className="space-y-1 sm:col-span-4">
            <Label className="text-xs">Difference Reason (required if counted differs from expected)</Label>
            <Input value={varianceReason} onChange={(e) => setVarianceReason(e.target.value)} placeholder="e.g. Petty tea expense / change rounding" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Closing History</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {closingsQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={3} /></div>
          ) : (closingsQuery.data ?? []).length === 0 ? (
            <div className="p-6"><EmptyState title="No cash closings yet" description="Submit today's counted cash above." /></div>
          ) : (
            <div className="divide-y divide-border">
              {(closingsQuery.data ?? []).map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-sm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-semibold">
                      <span>{formatDateDDMMYYYY(c.closing_date)}</span>
                      <Badge variant={c.status === 'closed' ? 'success' : 'warning'} className="capitalize">
                        {c.status}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      Open: {formatPaise(c.opening_cash_paise)} · Cash Sales: {formatPaise(c.cash_sales_paise)} · Cash Exp: {formatPaise(c.cash_expenses_paise)} · Expected: {formatPaise(c.expected_cash_paise)} · Counted: {formatPaise(c.counted_cash_paise)}
                    </div>
                    {c.variance_paise !== 0 && (
                      <div className="text-xs text-amber-700 dark:text-amber-300">
                        Variance: {formatPaise(c.variance_paise)} ({c.variance_reason})
                      </div>
                    )}
                  </div>
                  {isOwner && c.status === 'closed' && (
                    <Button variant="outline" size="sm" onClick={() => setReopenTarget(c)}>
                      <Unlock className="h-3.5 w-3.5" /> Reopen (Owner)
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(reopenTarget)} onOpenChange={(o) => !o && setReopenTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reopen Closed Day</DialogTitle>
            <DialogDescription>Owner approval is logged in the audit trail.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Reason for Reopening *</Label>
            <Input value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} placeholder="Missed cash receipt entry" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopenTarget(null)}>Cancel</Button>
            <Button onClick={() => reopenDay.mutate()} disabled={reopenDay.isPending}>Approve Reopen</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
