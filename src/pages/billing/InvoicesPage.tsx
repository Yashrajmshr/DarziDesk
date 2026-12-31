import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { IndianRupee, Loader2, Printer, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useSettings } from '@/contexts/SettingsContext'
import { hasPermission } from '@/lib/roles'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { formatPaise, rupeesToPaise } from '@/lib/money'
import type { Invoice, InvoiceBalance, InvoiceItem, Payment, PaymentMethod } from '@/lib/billingTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'
import { InvoiceDocument } from '@/components/print/InvoiceDocument'

export function InvoicesPage() {
  const { profile } = useAuth()
  const { settings } = useSettings()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()

  const canRefund =
    hasPermission(profile?.role, 'view_cost_prices') || Boolean(settings?.allow_sales_refund && profile?.role === 'sales')

  const [selectedInv, setSelectedInv] = useState<Invoice | null>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi')
  const [payAmount, setPayAmount] = useState('')
  const [payRef, setPayRef] = useState('')
  const [refundOpen, setRefundOpen] = useState(false)
  const [refundAmount, setRefundAmount] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [duesPrintOpen, setDuesPrintOpen] = useState(false)

  const invoicesQuery = useQuery({
    queryKey: ['invoices'],
    queryFn: async () => {
      const { data, error } = await supabase.from('invoices').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as Invoice[]
    },
  })

  const balancesQuery = useQuery({
    queryKey: ['invoice_balances'],
    queryFn: async () => {
      const { data, error } = await supabase.from('invoice_balances_v').select('*')
      if (error) throw error
      return data as InvoiceBalance[]
    },
  })

  useEffect(() => {
    const openId = searchParams.get('open')
    if (openId && invoicesQuery.data) {
      const found = invoicesQuery.data.find((i) => i.id === openId)
      if (found) setSelectedInv(found)
      const p = new URLSearchParams(searchParams)
      p.delete('open')
      setSearchParams(p, { replace: true })
    }
  }, [searchParams, invoicesQuery.data, setSearchParams])

  const invItemsQuery = useQuery({
    queryKey: ['invoice_items', selectedInv?.id],
    enabled: Boolean(selectedInv?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from('invoice_items').select('*').eq('invoice_id', selectedInv!.id)
      if (error) throw error
      return data as InvoiceItem[]
    },
  })

  const invPaymentsQuery = useQuery({
    queryKey: ['invoice_payments', selectedInv?.id],
    enabled: Boolean(selectedInv?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from('payments').select('*').eq('invoice_id', selectedInv!.id).order('paid_at')
      if (error) throw error
      return data as Payment[]
    },
  })

  const recordPayment = useMutation({
    mutationFn: async () => {
      if (!selectedInv) throw new Error('No invoice selected')
      const amt = rupeesToPaise(payAmount)
      if (amt <= 0) throw new Error('Enter a valid amount')
      const { error } = await supabase.rpc('record_invoice_payment', {
        p_invoice_id: selectedInv.id,
        p_method: payMethod,
        p_amount_paise: amt,
        p_reference_no: payRef,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setPayOpen(false)
      setPayAmount('')
      setPayRef('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['invoice_balances'] }),
        queryClient.invalidateQueries({ queryKey: ['invoice_payments', selectedInv?.id] }),
      ])
      toast.success('Payment recorded & receipt generated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const issueRefund = useMutation({
    mutationFn: async () => {
      if (!selectedInv) throw new Error('No invoice selected')
      const amt = rupeesToPaise(refundAmount)
      if (amt <= 0) throw new Error('Enter a valid refund amount')
      const { error } = await supabase.rpc('create_refund_credit_note', {
        p_invoice_id: selectedInv.id,
        p_amount_paise: amt,
        p_method: payMethod,
        p_reason: refundReason.trim() || 'Customer refund',
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setRefundOpen(false)
      setRefundAmount('')
      setRefundReason('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['invoice_balances'] }),
        queryClient.invalidateQueries({ queryKey: ['invoice_payments', selectedInv?.id] }),
      ])
      toast.success('Refund credit note issued')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const balMap = new Map((balancesQuery.data ?? []).map((b) => [b.invoice_id, b]))
  const activeBal = selectedInv ? balMap.get(selectedInv.id) : undefined
  const unpaidInvoices = (invoicesQuery.data ?? []).filter((inv) => inv.doc_type === 'tax_invoice' && (balMap.get(inv.id)?.balance_paise ?? 0) > 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Invoices, Receipts &amp; Refunds</h1>
          <p className="text-sm text-muted-foreground">
            Print A4, A5, 80mm &amp; 58mm thermal bills, collect pending dues, or issue refund credit notes.
          </p>
        </div>
        <Button variant="outline" onClick={() => setDuesPrintOpen(true)}>
          <Printer className="h-4 w-4" /> Print Dues List ({unpaidInvoices.length})
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {invoicesQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={5} /></div>
          ) : invoicesQuery.error ? (
            <div className="p-6"><ErrorState message={(invoicesQuery.error as Error).message} onRetry={() => invoicesQuery.refetch()} /></div>
          ) : (invoicesQuery.data ?? []).length === 0 ? (
            <div className="p-6"><EmptyState title="No invoices yet" description="Create your first GST invoice or estimate in POS & Billing." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">No. / Type</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(invoicesQuery.data ?? []).map((inv) => {
                    const b = balMap.get(inv.id)
                    const due = inv.doc_type === 'tax_invoice' ? (b?.balance_paise ?? inv.total_paise) : 0
                    return (
                      <tr key={inv.id}>
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-xs">{inv.invoice_no}</div>
                          <div className="flex items-center gap-1 mt-0.5">
                            <Badge variant="secondary" className="text-[10px] capitalize">{inv.doc_type.replace('_', ' ')}</Badge>
                            {inv.is_demo && <Badge variant="warning" className="text-[10px]">Demo</Badge>}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{inv.customer_name_snapshot}</div>
                          <div className="text-xs text-muted-foreground">{inv.customer_phone_snapshot}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{formatDateDDMMYYYY(inv.invoice_date)}</td>
                        <td className="px-4 py-3 text-right font-semibold">{formatPaise(inv.total_paise)}</td>
                        <td className="px-4 py-3 text-right">
                          {inv.doc_type === 'tax_invoice' ? (
                            <Badge variant={due > 0 ? 'destructive' : 'success'}>
                              {due > 0 ? formatPaise(due) : 'Paid'}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                          <Button variant="outline" size="sm" onClick={() => setSelectedInv(inv)}>
                            <Printer className="h-3.5 w-3.5" /> Print
                          </Button>
                          {inv.doc_type === 'tax_invoice' && due > 0 && (
                            <Button
                              size="sm"
                              onClick={() => {
                                setSelectedInv(inv)
                                setPayAmount(String(due / 100))
                                setPayOpen(true)
                              }}
                            >
                              <IndianRupee className="h-3.5 w-3.5" /> Collect
                            </Button>
                          )}
                          {inv.doc_type === 'tax_invoice' && canRefund && (b?.net_paid_paise ?? 0) > 0 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedInv(inv)
                                setRefundAmount(String((b?.net_paid_paise ?? 0) / 100))
                                setRefundOpen(true)
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Refund
                            </Button>
                          )}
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

      {/* Print Preview Modal */}
      <PrintPreviewModal
        open={Boolean(selectedInv) && !payOpen && !refundOpen}
        onOpenChange={(o) => !o && setSelectedInv(null)}
        title={selectedInv ? `${selectedInv.invoice_no}` : 'Invoice'}
        defaultSize="a4"
        availableSizes={['a4', 'a5', '80mm', '58mm']}
      >
        {(size) =>
          selectedInv && (
            <InvoiceDocument
              invoice={selectedInv}
              items={invItemsQuery.data ?? []}
              payments={invPaymentsQuery.data ?? []}
              netPaidPaise={activeBal?.net_paid_paise ?? 0}
              balancePaise={activeBal?.balance_paise ?? 0}
              size={size}
              thermalFooter={settings?.thermal_footer}
              a4Terms={settings?.a4_terms}
            />
          )
        }
      </PrintPreviewModal>

      {/* Collect Balance Modal */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
            <DialogDescription>{selectedInv?.invoice_no} · {selectedInv?.customer_name_snapshot}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Mode</Label>
              <Select value={payMethod} onValueChange={(v) => setPayMethod(v as PaymentMethod)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="upi">UPI</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="bank">Bank Transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Amount (₹)</Label><Input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></div>
            <div className="space-y-1"><Label>Reference No. (UPI/Card)</Label><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button onClick={() => recordPayment.mutate()} disabled={recordPayment.isPending}>
              {recordPayment.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Refund / Credit Note Modal */}
      <Dialog open={refundOpen} onOpenChange={setRefundOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Issue Refund / Credit Note</DialogTitle>
            <DialogDescription>Creates a linked Credit Note &amp; outgoing refund receipt.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Refund Amount (₹)</Label><Input type="number" step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} /></div>
            <div className="space-y-1">
              <Label>Method</Label>
              <Select value={payMethod} onValueChange={(v) => setPayMethod(v as PaymentMethod)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="upi">UPI</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="bank">Bank Transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Reason</Label><Input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Defective / returned" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefundOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => issueRefund.mutate()} disabled={issueRefund.isPending}>
              Issue Credit Note
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Printable Pending Dues List */}
      <PrintPreviewModal open={duesPrintOpen} onOpenChange={setDuesPrintOpen} title="Pending Dues List" defaultSize="a4" availableSizes={['a4', 'a5']}>
        {() => (
          <table className="w-full text-[11px] border border-slate-300">
            <thead className="bg-slate-100">
              <tr className="text-left">
                <th className="border border-slate-300 px-2 py-1.5">Invoice</th>
                <th className="border border-slate-300 px-2 py-1.5">Customer</th>
                <th className="border border-slate-300 px-2 py-1.5">Phone</th>
                <th className="border border-slate-300 px-2 py-1.5 text-right">Total</th>
                <th className="border border-slate-300 px-2 py-1.5 text-right">Paid</th>
                <th className="border border-slate-300 px-2 py-1.5 text-right">Balance Due</th>
              </tr>
            </thead>
            <tbody>
              {unpaidInvoices.map((inv) => {
                const b = balMap.get(inv.id)
                return (
                  <tr key={inv.id}>
                    <td className="border border-slate-300 px-2 py-1 font-mono">{inv.invoice_no}</td>
                    <td className="border border-slate-300 px-2 py-1">{inv.customer_name_snapshot}</td>
                    <td className="border border-slate-300 px-2 py-1 font-mono">{inv.customer_phone_snapshot || '—'}</td>
                    <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(inv.total_paise)}</td>
                    <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(b?.net_paid_paise ?? 0)}</td>
                    <td className="border border-slate-300 px-2 py-1 text-right font-bold">{formatPaise(b?.balance_paise ?? 0)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </PrintPreviewModal>
    </div>
  )
}
