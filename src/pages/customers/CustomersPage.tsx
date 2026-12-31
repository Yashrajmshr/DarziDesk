import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as XLSX from 'xlsx'
import { Loader2, Phone, Printer, Ruler, Search, Upload, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { customerSchema, type CustomerInput } from '@/lib/measurementHelpers'
import type { Customer } from '@/lib/customerTypes'
import { formatDateDDMMYYYY } from '@/lib/dates'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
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

export function CustomersPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()

  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [addOpen, setAddOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf)
      const sheet = wb.Sheets[wb.SheetNames[0]]
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet)
      const payload = rows.map((r) => ({
        name: String(r.name ?? r.Name ?? ''),
        phone: String(r.phone ?? r.Phone ?? r.mobile ?? r.Mobile ?? ''),
        address: String(r.address ?? r.Address ?? ''),
        notes: String(r.notes ?? r.Notes ?? ''),
      }))
      const { data, error } = await supabase.rpc('bulk_import_customers', { p_rows: payload })
      if (error) throw error
      const res = data as { inserted: number; skipped: number }
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
      toast.success(`Imported ${res.inserted} customer(s) (${res.skipped} skipped/duplicate)`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('customers').select('*').order('name')
      if (error) throw error
      return data as Customer[]
    },
  })

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = customersQuery.data ?? []
    if (!q) return list
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q),
    )
  }, [customersQuery.data, search])

  const form = useForm<CustomerInput>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: '',
      phone: '',
      alt_phone: '',
      email: '',
      address: '',
      gstin: '',
      notes: '',
      dob: '',
      whatsapp_opt_in: false,
      sms_opt_in: false,
      promo_opt_out: false,
    },
  })

  const createCustomer = useMutation({
    mutationFn: async (v: CustomerInput) => {
      const { data, error } = await supabase
        .from('customers')
        .insert({ ...v, dob: v.dob || null })
        .select('*')
        .single()
      if (error) throw error
      return data as Customer
    },
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
      setAddOpen(false)
      form.reset()
      toast.success('Customer profile created')
      navigate(`/customers/${created.id}`)
    },
    onError: (err) => {
      const msg = (err as Error).message
      if (msg.toLowerCase().includes('duplicate') || msg.toLowerCase().includes('unique')) {
        toast.error('A customer with this phone number already exists.')
      } else {
        toast.error(msg)
      }
    },
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">
            Unique phone profiles, family members, versioned measurements &amp; preferences.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={importRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImportExcel} />
          <Button variant="outline" onClick={() => importRef.current?.click()}>
            <Upload className="h-4 w-4" /> Import Excel
          </Button>
          <Button variant="outline" onClick={() => setPrintOpen(true)}>
            <Printer className="h-4 w-4" /> Print List
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <UserPlus className="h-4 w-4" /> Add Customer
          </Button>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by phone, name, or address..."
          className="pl-9"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {customersQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={5} label="Loading customers..." /></div>
          ) : customersQuery.error ? (
            <div className="p-6"><ErrorState message={(customersQuery.error as Error).message} onRetry={() => customersQuery.refetch()} /></div>
          ) : filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No customers found"
                description={
                  (customersQuery.data ?? []).length === 0
                    ? 'Create your first customer profile to start saving measurements.'
                    : 'No customers match your search.'
                }
                action={
                  (customersQuery.data ?? []).length === 0 ? (
                    <Button onClick={() => setAddOpen(true)}><UserPlus className="h-4 w-4" /> Add First Customer</Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Address</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((c) => (
                    <tr
                      key={c.id}
                      className="hover:bg-muted/30 transition-colors cursor-pointer"
                      onClick={() => navigate(`/customers/${c.id}`)}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 font-medium">
                          <span>{c.name}</span>
                          {c.is_demo && <Badge variant="warning">Demo</Badge>}
                        </div>
                        {c.notes && <div className="text-xs text-muted-foreground truncate max-w-xs">{c.notes}</div>}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        <div className="inline-flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>{c.phone}</span>
                        </div>
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-xs text-muted-foreground">
                        {c.address || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDateDDMMYYYY(c.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <Button variant="outline" size="sm" asChild>
                          <Link to={`/customers/${c.id}/measurements`}>
                            <Ruler className="h-3.5 w-3.5" /> Measure
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Customer</DialogTitle>
            <DialogDescription>Phone number must be unique across all customers.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => createCustomer.mutate(v))} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label>Full Name *</Label>
                <Input placeholder="Arjun Kulkarni" {...form.register('name')} />
                {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
              </div>
              <div className="space-y-1">
                <Label>Phone (Unique) *</Label>
                <Input placeholder="9820112233" {...form.register('phone')} />
                {form.formState.errors.phone && <p className="text-xs text-destructive">{form.formState.errors.phone.message}</p>}
              </div>
              <div className="space-y-1">
                <Label>Alt Phone</Label>
                <Input {...form.register('alt_phone')} />
              </div>
              <div className="space-y-1">
                <Label>Email</Label>
                <Input type="email" {...form.register('email')} />
              </div>
              <div className="space-y-1">
                <Label>GSTIN (optional)</Label>
                <Input {...form.register('gstin')} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Address</Label>
                <Textarea rows={2} {...form.register('address')} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Notes</Label>
                <Input placeholder="Fit preferences, fabric allergies, etc." {...form.register('notes')} />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 rounded-lg border border-border p-3 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <Switch checked={form.watch('whatsapp_opt_in')} onCheckedChange={(v) => form.setValue('whatsapp_opt_in', v)} />
                <span>WhatsApp updates</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Switch checked={form.watch('sms_opt_in')} onCheckedChange={(v) => form.setValue('sms_opt_in', v)} />
                <span>SMS updates</span>
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createCustomer.isPending}>
                {createCustomer.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save Customer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PrintPreviewModal open={printOpen} onOpenChange={setPrintOpen} title="Customer List" defaultSize="a4" availableSizes={['a4', 'a5']}>
        {() => (
          <table className="w-full text-[11px] border border-slate-300">
            <thead className="bg-slate-100">
              <tr className="text-left">
                <th className="border border-slate-300 px-2 py-1.5">Name</th>
                <th className="border border-slate-300 px-2 py-1.5">Phone</th>
                <th className="border border-slate-300 px-2 py-1.5">Address</th>
                <th className="border border-slate-300 px-2 py-1.5">Notes</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td className="border border-slate-300 px-2 py-1 font-medium">{c.name}</td>
                  <td className="border border-slate-300 px-2 py-1 font-mono">{c.phone}</td>
                  <td className="border border-slate-300 px-2 py-1">{c.address || '—'}</td>
                  <td className="border border-slate-300 px-2 py-1">{c.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </PrintPreviewModal>
    </div>
  )
}
