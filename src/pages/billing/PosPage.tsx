import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, ScanLine, Scissors, Search, ShoppingBag, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useSettings } from '@/contexts/SettingsContext'
import { useEnrichedVariants } from '@/hooks/useInventory'
import { useEnrichedJobs } from '@/hooks/useOrders'
import { calculateGstLine, formatPaise, formatTaxBps, rupeesToPaise } from '@/lib/money'
import { formatQty } from '@/lib/stockHelpers'
import { INDIAN_STATES } from '@/lib/types'
import type { Customer } from '@/lib/customerTypes'
import type { CartLine, DocType, PaymentMethod } from '@/lib/billingTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { BarcodeScannerDialog } from '@/components/inventory/BarcodeScannerDialog'

interface PaymentSplit {
  method: PaymentMethod
  amount: string
  reference_no: string
}

export function PosPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { settings } = useSettings()

  const [search, setSearch] = useState('')
  const [scanOpen, setScanOpen] = useState(false)
  const [customerId, setCustomerId] = useState('walkin')
  const [posStateCode, setPosStateCode] = useState(settings?.state_code || '27')
  const [docType, setDocType] = useState<DocType>('tax_invoice')
  const [billDiscount, setBillDiscount] = useState('0')
  const [notes, setNotes] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [splits, setSplits] = useState<PaymentSplit[]>([{ method: 'cash', amount: '', reference_no: '' }])

  const variantsQuery = useEnrichedVariants()
  const jobsQuery = useEnrichedJobs()
  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('customers').select('*').order('name')
      if (error) throw error
      return data as Customer[]
    },
  })

  const pricesIncludeGst = settings?.prices_include_gst ?? true
  const isInterstate = posStateCode !== (settings?.state_code || '27')

  const filteredVariants = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = (variantsQuery.data ?? []).filter((v) => v.is_active)
    if (!q) return list
    return list.filter(
      (v) =>
        v.product_name.toLowerCase().includes(q) ||
        v.sku.toLowerCase().includes(q) ||
        (v.barcode || '').toLowerCase().includes(q),
    )
  }, [variantsQuery.data, search])

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (jobsQuery.data ?? []).filter((j) => {
      if (j.special_state === 'cancelled') return false
      if (customerId !== 'walkin' && j.customer_id !== customerId) return false
      if (!q) return true
      return (
        j.tag_number.toLowerCase().includes(q) ||
        j.garment_name.toLowerCase().includes(q) ||
        j.customer_name.toLowerCase().includes(q)
      )
    })
  }, [jobsQuery.data, customerId, search])

  const addRetailToCart = (variantId: string) => {
    const v = (variantsQuery.data ?? []).find((x) => x.id === variantId)
    if (!v) return
    setCart((prev) => {
      const existing = prev.find((l) => l.line_type === 'retail' && l.variant_id === v.id)
      if (existing) {
        return prev.map((l) => (l.uid === existing.uid ? { ...l, qty: Math.round((l.qty + 1) * 1000) / 1000 } : l))
      }
      return [
        ...prev,
        {
          uid: `ret-${v.id}-${Date.now()}`,
          line_type: 'retail',
          variant_id: v.id,
          description: `${v.product_name}${v.variant_label ? ` (${v.variant_label})` : ''}`,
          hsn_sac: v.hsn_code,
          qty: 1,
          unit: v.unit,
          unit_price_paise: v.sell_price_paise,
          discount_paise: 0,
          tax_rate_bps: v.tax_rate_bps,
        },
      ]
    })
  }

  const addJobToCart = (jobId: string) => {
    const j = (jobsQuery.data ?? []).find((x) => x.id === jobId)
    if (!j) return
    if (cart.some((l) => l.line_type === 'service_job' && l.job_id === j.id)) {
      toast.info(`${j.tag_number} is already on this bill`)
      return
    }
    setCart((prev) => [
      ...prev,
      {
        uid: `job-${j.id}`,
        line_type: 'service_job',
        job_id: j.id,
        description: `${j.garment_name} [${j.tag_number}]`,
        hsn_sac: '9997',
        qty: 1,
        unit: 'piece',
        unit_price_paise: j.unit_price_paise ?? 0,
        discount_paise: 0,
        tax_rate_bps: 1800,
      },
    ])
  }

  const handleBarcodeScan = (code: string) => {
    const v = (variantsQuery.data ?? []).find(
      (x) => x.barcode?.toLowerCase() === code.toLowerCase() || x.sku.toLowerCase() === code.toLowerCase(),
    )
    if (v) {
      addRetailToCart(v.id)
      toast.success(`Added ${v.product_name}`)
      return
    }
    const j = (jobsQuery.data ?? []).find((x) => x.tag_number.toLowerCase() === code.toLowerCase())
    if (j) {
      addJobToCart(j.id)
      toast.success(`Added job ${j.tag_number}`)
      return
    }
    toast.error(`No item or tag found for "${code}"`)
  }

  // Live GST summary calculation in integer paise
  const totals = useMemo(() => {
    let subtotal = 0
    let taxable = 0
    let cgst = 0
    let sgst = 0
    let igst = 0
    let lineSum = 0

    for (const line of cart) {
      const gross = Math.round(line.qty * line.unit_price_paise)
      subtotal += gross
      const res = calculateGstLine({
        amountPaise: gross,
        discountPaise: line.discount_paise,
        rateBps: line.tax_rate_bps,
        pricesIncludeGst,
        isInterstate,
      })
      taxable += res.taxablePaise
      cgst += res.cgstPaise
      sgst += res.sgstPaise
      igst += res.igstPaise
      lineSum += res.lineTotalPaise
    }

    const billDiscPaise = Math.max(0, rupeesToPaise(billDiscount))
    const grandTotal = Math.max(0, lineSum - billDiscPaise)
    const paidTotal = splits.reduce((acc, s) => acc + Math.max(0, rupeesToPaise(s.amount)), 0)
    const balance = Math.max(0, grandTotal - paidTotal)

    return { subtotal, taxable, cgst, sgst, igst, billDiscPaise, grandTotal, paidTotal, balance }
  }, [cart, billDiscount, pricesIncludeGst, isInterstate, splits])

  const checkout = useMutation({
    mutationFn: async () => {
      if (cart.length === 0) throw new Error('Add at least one item or service job to the bill')
      const idemKey = crypto.randomUUID()
      const { data, error } = await supabase.rpc('create_invoice_atomic', {
        p_doc_type: docType,
        p_customer_id: customerId === 'walkin' ? null : customerId,
        p_place_of_supply_code: posStateCode,
        p_bill_discount_paise: totals.billDiscPaise,
        p_notes: notes,
        p_items: cart.map((l) => ({
          line_type: l.line_type,
          variant_id: l.variant_id ?? null,
          job_id: l.job_id ?? null,
          description: l.description,
          hsn_sac: l.hsn_sac,
          qty: l.qty,
          unit: l.unit,
          unit_price_paise: l.unit_price_paise,
          discount_paise: l.discount_paise,
          tax_rate_bps: l.tax_rate_bps,
        })),
        p_payments:
          docType === 'tax_invoice'
            ? splits
                .filter((s) => rupeesToPaise(s.amount) > 0)
                .map((s) => ({ method: s.method, amount_paise: rupeesToPaise(s.amount), reference_no: s.reference_no }))
            : [],
        p_idempotency_key: idemKey,
      })
      if (error) throw error
      return data as { invoice_id: string; invoice_no: string }
    },
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['enriched_variants'] }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['invoice_balances'] }),
        queryClient.invalidateQueries({ queryKey: ['enriched_jobs'] }),
      ])
      setCart([])
      setBillDiscount('0')
      setNotes('')
      setSplits([{ method: 'cash', amount: '', reference_no: '' }])
      toast.success(`Saved ${res.invoice_no}`)
      navigate(`/invoices?open=${res.invoice_id}`)
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">POS &amp; Billing</h1>
          <p className="text-sm text-muted-foreground">
            Mix retail garments, fabric (decimal metres) &amp; tailoring/dry-clean jobs on one GST bill.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setScanOpen(true)}>
            <ScanLine className="h-4 w-4" /> Scan Barcode / Tag
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Catalog & Jobs Picker */}
        <div className="lg:col-span-7 space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, barcode, product, or garment tag..."
              className="pl-9"
            />
          </div>

          <Tabs defaultValue="retail">
            <TabsList>
              <TabsTrigger value="retail"><ShoppingBag className="h-4 w-4" /> Retail &amp; Fabric</TabsTrigger>
              <TabsTrigger value="jobs"><Scissors className="h-4 w-4" /> Service Jobs</TabsTrigger>
            </TabsList>

            <TabsContent value="retail">
              <div className="grid gap-2.5 sm:grid-cols-2 max-h-[60vh] overflow-y-auto pr-1">
                {filteredVariants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => addRetailToCart(v.id)}
                    className="flex items-start justify-between rounded-xl border border-border bg-card p-3 text-left transition hover:border-primary cursor-pointer"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-semibold text-sm">{v.product_name}</div>
                      <div className="text-xs text-muted-foreground">{v.variant_label || v.sku}</div>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>Stock: {formatQty(v.on_hand_qty, v.unit)}</span>
                        <span>· GST {formatTaxBps(v.tax_rate_bps)}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-primary text-sm">{formatPaise(v.sell_price_paise)}</div>
                      {v.unit === 'metre' && <div className="text-[10px] text-muted-foreground">per metre</div>}
                    </div>
                  </button>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="jobs">
              <div className="grid gap-2.5 sm:grid-cols-2 max-h-[60vh] overflow-y-auto pr-1">
                {filteredJobs.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => addJobToCart(j.id)}
                    className="flex items-start justify-between rounded-xl border border-border bg-card p-3 text-left transition hover:border-primary cursor-pointer"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-mono text-xs font-bold text-primary">{j.tag_number}</div>
                      <div className="truncate font-semibold text-sm">{j.garment_name}</div>
                      <div className="text-xs text-muted-foreground">{j.customer_name} · {j.stage_name}</div>
                    </div>
                    <div className="font-bold text-sm shrink-0">
                      {formatPaise(j.unit_price_paise ?? 0)}
                    </div>
                  </button>
                ))}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Right: Bill Cart & Split Payment */}
        <div className="lg:col-span-5 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">Current Bill ({cart.length})</CardTitle>
                <Select value={docType} onValueChange={(v) => setDocType(v as DocType)}>
                  <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tax_invoice">GST Invoice</SelectItem>
                    <SelectItem value="estimate">Estimate</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Customer</Label>
                  <Select value={customerId} onValueChange={setCustomerId}>
                    <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="walkin">Walk-in Customer</SelectItem>
                      {(customersQuery.data ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name} ({c.phone})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Place of Supply</Label>
                  <Select value={posStateCode} onValueChange={setPosStateCode}>
                    <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {INDIAN_STATES.map((s) => (
                        <SelectItem key={s.code} value={s.code}>{s.code} — {s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Cart Items */}
              <div className="divide-y divide-border rounded-lg border border-border max-h-60 overflow-y-auto">
                {cart.length === 0 ? (
                  <div className="p-5 text-center text-xs text-muted-foreground">Tap products or service jobs to add them.</div>
                ) : (
                  cart.map((line) => (
                    <div key={line.uid} className="flex items-center gap-2 p-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{line.description}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {formatPaise(line.unit_price_paise)}/{line.unit} · GST {formatTaxBps(line.tax_rate_bps)}
                        </div>
                      </div>
                      <Input
                        type="number"
                        step={line.unit === 'metre' ? '0.001' : '1'}
                        min="0.001"
                        className="h-8 w-16 text-right"
                        disabled={line.line_type === 'service_job'}
                        value={line.qty}
                        onChange={(e) => {
                          const q = Math.max(0.001, Number(e.target.value) || 0)
                          setCart((p) => p.map((x) => (x.uid === line.uid ? { ...x, qty: q } : x)))
                        }}
                      />
                      <div className="w-18 text-right font-semibold">
                        {formatPaise(Math.round(line.qty * line.unit_price_paise))}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setCart((p) => p.filter((x) => x.uid !== line.uid))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  ))
                )}
              </div>

              {/* Totals */}
              <div className="space-y-1.5 rounded-lg bg-muted/40 p-3 text-xs">
                <div className="flex justify-between"><span>Subtotal</span><span>{formatPaise(totals.subtotal)}</span></div>
                <div className="flex items-center justify-between gap-2">
                  <span>Bill Discount (₹)</span>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    className="h-7 w-24 text-right bg-card"
                    value={billDiscount}
                    onChange={(e) => setBillDiscount(e.target.value)}
                  />
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Taxable ({pricesIncludeGst ? 'GST incl.' : 'GST excl.'})</span>
                  <span>{formatPaise(totals.taxable)}</span>
                </div>
                {isInterstate ? (
                  <div className="flex justify-between text-muted-foreground"><span>IGST</span><span>{formatPaise(totals.igst)}</span></div>
                ) : (
                  <>
                    <div className="flex justify-between text-muted-foreground"><span>CGST</span><span>{formatPaise(totals.cgst)}</span></div>
                    <div className="flex justify-between text-muted-foreground"><span>SGST</span><span>{formatPaise(totals.sgst)}</span></div>
                  </>
                )}
                <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                  <span>Total</span>
                  <span className="text-primary">{formatPaise(totals.grandTotal)}</span>
                </div>
              </div>

              {/* Split Payments */}
              {docType === 'tax_invoice' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Payments (Split / Advance allowed)</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => setSplits([{ method: 'cash', amount: String(totals.grandTotal / 100), reference_no: '' }])}
                    >
                      Fill Full Amount
                    </Button>
                  </div>
                  {splits.map((sp, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <div className="col-span-4">
                        <Select value={sp.method} onValueChange={(m) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, method: m as PaymentMethod } : x)))}>
                          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="cash">Cash</SelectItem>
                            <SelectItem value="upi">UPI</SelectItem>
                            <SelectItem value="card">Card</SelectItem>
                            <SelectItem value="bank">Bank</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <Input
                        className="col-span-4 h-9 text-xs"
                        type="number"
                        step="0.01"
                        placeholder="₹ Amount"
                        value={sp.amount}
                        onChange={(e) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                      />
                      <Input
                        className="col-span-3 h-9 text-xs"
                        placeholder="Ref"
                        value={sp.reference_no}
                        onChange={(e) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, reference_no: e.target.value } : x)))}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="col-span-1 h-8 w-8"
                        disabled={splits.length === 1}
                        onClick={() => setSplits((p) => p.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-xs">
                    <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setSplits((p) => [...p, { method: 'upi', amount: '', reference_no: '' }])}>
                      <Plus className="h-3 w-3" /> Split Mode
                    </Button>
                    <div>
                      Balance Due: <Badge variant={totals.balance > 0 ? 'warning' : 'success'}>{formatPaise(totals.balance)}</Badge>
                    </div>
                  </div>
                </div>
              )}

              <Input placeholder="Bill notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-9 text-xs" />

              <Button
                className="w-full"
                size="lg"
                disabled={cart.length === 0 || checkout.isPending}
                onClick={() => checkout.mutate()}
              >
                {checkout.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {docType === 'estimate' ? 'Save Estimate' : `Generate GST Invoice · ${formatPaise(totals.grandTotal)}`}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <BarcodeScannerDialog open={scanOpen} onOpenChange={setScanOpen} onScan={handleBarcodeScan} title="Scan Product Barcode or Garment Tag" />
    </div>
  )
}
