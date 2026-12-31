import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Receipt, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useLocationContext } from '@/contexts/LocationContext'
import { formatDateDDMMYYYY, todayISO } from '@/lib/dates'
import { formatPaise, rupeesToPaise } from '@/lib/money'
import type { Expense, ExpenseCategory, ExpensePaymentMethod } from '@/lib/operationsTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'

const CATEGORIES: ExpenseCategory[] = ['rent', 'salary', 'electricity', 'supplies', 'transport', 'maintenance', 'other']

export function ExpensesPage() {
  const queryClient = useQueryClient()
  const { activeLocation, activeLocationId, locations } = useLocationContext()
  const fileRef = useRef<HTMLInputElement>(null)

  const [addOpen, setAddOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<ExpenseCategory>('other')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<ExpensePaymentMethod>('cash')
  const [expenseDate, setExpenseDate] = useState(todayISO())
  const [notes, setNotes] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)

  const expensesQuery = useQuery({
    queryKey: ['expenses', activeLocationId],
    queryFn: async () => {
      let q = supabase.from('expenses').select('*').order('expense_date', { ascending: false }).order('created_at', { ascending: false })
      if (activeLocationId && activeLocationId !== 'all') {
        q = q.eq('location_id', activeLocationId)
      }
      const { data, error } = await q
      if (error) throw error
      return data as Expense[]
    },
  })

  const createExpense = useMutation({
    mutationFn: async () => {
      const targetLoc = activeLocation?.id ?? locations[0]?.id
      if (!targetLoc) throw new Error('Select a showroom first')
      if (title.trim().length < 2) throw new Error('Enter expense title')
      const paise = rupeesToPaise(Number(amount))
      if (paise <= 0) throw new Error('Enter amount greater than 0')

      let path = ''
      let url = ''
      if (photoFile) {
        path = `exp-${Date.now()}-${photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
        const { error: upErr } = await supabase.storage.from('expense-bills').upload(path, photoFile)
        if (upErr) throw upErr
        url = supabase.storage.from('expense-bills').getPublicUrl(path).data.publicUrl
      }

      const { error } = await supabase.from('expenses').insert({
        location_id: targetLoc,
        category,
        title: title.trim(),
        amount_paise: paise,
        payment_method: method,
        expense_date: expenseDate,
        bill_storage_path: path,
        bill_photo_url: url,
        notes: notes.trim(),
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['expenses'] })
      setAddOpen(false)
      setTitle('')
      setAmount('')
      setNotes('')
      setPhotoFile(null)
      toast.success('Expense recorded')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const totalPaise = (expensesQuery.data ?? []).reduce((a, e) => a + Number(e.amount_paise), 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Showroom Expenses</h1>
          <p className="text-sm text-muted-foreground">
            Track rent, salary, electricity &amp; daily petty cash with bill photos. Included in net profit.
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" /> Add Expense
        </Button>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="h-4 w-4 text-primary" /> Expense Ledger
            </CardTitle>
            <CardDescription>Total shown: <strong className="tabular-nums text-foreground">{formatPaise(totalPaise)}</strong></CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {expensesQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={4} /></div>
          ) : expensesQuery.error ? (
            <div className="p-6"><ErrorState message={(expensesQuery.error as Error).message} /></div>
          ) : (expensesQuery.data ?? []).length === 0 ? (
            <div className="p-6">
              <EmptyState title="No expenses recorded" description="Add rent, electricity, salary, or shop supplies for this showroom." />
            </div>
          ) : (
            <div className="divide-y divide-border">
              {(expensesQuery.data ?? []).map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <span>{e.title}</span>
                      <Badge variant="outline" className="capitalize text-[10px]">{e.category}</Badge>
                      <Badge variant="secondary" className="uppercase text-[10px]">{e.payment_method}</Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatDateDDMMYYYY(e.expense_date)} {e.notes ? `· ${e.notes}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {e.bill_photo_url && (
                      <a href={e.bill_photo_url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                        View Bill
                      </a>
                    )}
                    <span className="font-mono font-bold tabular-nums">{formatPaise(e.amount_paise)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Expense</DialogTitle>
            <DialogDescription>Logged to {activeLocation?.name ?? locations[0]?.name ?? 'Main Showroom'}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Title *</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Shop electricity bill" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Category</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as ExpenseCategory)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Amount (INR) *</Label>
                <Input type="number" step="0.01" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2500" />
              </div>
              <div className="space-y-1">
                <Label>Payment Method</Label>
                <Select value={method} onValueChange={(v) => setMethod(v as ExpensePaymentMethod)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="upi">UPI</SelectItem>
                    <SelectItem value="card">Card</SelectItem>
                    <SelectItem value="bank">Bank Transfer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Date</Label>
                <Input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Bill Photo (optional)</Label>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> {photoFile ? photoFile.name : 'Upload Bill Image'}
              </Button>
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional details" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={() => createExpense.mutate()} disabled={createExpense.isPending}>
              {createExpense.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Expense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
