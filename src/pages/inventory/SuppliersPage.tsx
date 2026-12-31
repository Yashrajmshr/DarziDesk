import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useSuppliers } from '@/hooks/useInventory'
import { supplierSchema, type SupplierInput } from '@/lib/inventoryValidation'
import type { Supplier } from '@/lib/inventoryTypes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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

export function SuppliersPage() {
  const queryClient = useQueryClient()
  const suppliersQuery = useSuppliers()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)

  const form = useForm<SupplierInput>({
    resolver: zodResolver(supplierSchema),
    defaultValues: { name: '', contact_person: '', phone: '', email: '', gstin: '', address: '', notes: '' },
  })

  const openNew = () => {
    setEditing(null)
    form.reset({ name: '', contact_person: '', phone: '', email: '', gstin: '', address: '', notes: '' })
    setOpen(true)
  }

  const openEdit = (s: Supplier) => {
    setEditing(s)
    form.reset({
      name: s.name,
      contact_person: s.contact_person,
      phone: s.phone,
      email: s.email,
      gstin: s.gstin,
      address: s.address,
      notes: s.notes,
    })
    setOpen(true)
  }

  const save = useMutation({
    mutationFn: async (v: SupplierInput) => {
      if (editing) {
        const { error } = await supabase.from('suppliers').update(v).eq('id', editing.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('suppliers').insert(v)
        if (error) throw error
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] })
      setOpen(false)
      toast.success(editing ? 'Supplier updated' : 'Supplier added')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Suppliers</h1>
          <p className="text-sm text-muted-foreground">Fabric mills, garment wholesalers &amp; accessory vendors.</p>
        </div>
        <Button onClick={openNew}><Plus className="h-4 w-4" /> Add Supplier</Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {suppliersQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={4} /></div>
          ) : suppliersQuery.error ? (
            <div className="p-6"><ErrorState message={(suppliersQuery.error as Error).message} onRetry={() => suppliersQuery.refetch()} /></div>
          ) : (suppliersQuery.data ?? []).length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No suppliers yet"
                description="Add suppliers to create purchase orders and receive goods into stock."
                action={<Button onClick={openNew}><Plus className="h-4 w-4" /> Add First Supplier</Button>}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">GSTIN</th>
                    <th className="px-4 py-3">Address</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(suppliersQuery.data ?? []).map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 font-medium">
                          <span>{s.name}</span>
                          {s.is_demo && <Badge variant="warning">Demo</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <div>{s.contact_person || '—'}</div>
                        <div>{s.phone}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{s.gstin || '—'}</td>
                      <td className="max-w-xs truncate px-4 py-3 text-xs text-muted-foreground">{s.address || '—'}</td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="outline" size="sm" onClick={() => openEdit(s)}>Edit</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Supplier' : 'Add Supplier'}</DialogTitle>
            <DialogDescription>Visible to Owner &amp; Manager only.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1 col-span-2">
                <Label>Supplier Name *</Label>
                <Input {...form.register('name')} />
                {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
              </div>
              <div className="space-y-1"><Label>Contact Person</Label><Input {...form.register('contact_person')} /></div>
              <div className="space-y-1"><Label>Phone</Label><Input {...form.register('phone')} /></div>
              <div className="space-y-1"><Label>Email</Label><Input type="email" {...form.register('email')} /></div>
              <div className="space-y-1">
                <Label>GSTIN</Label>
                <Input {...form.register('gstin')} placeholder="27ABCDE1234F1Z5" />
                {form.formState.errors.gstin && <p className="text-xs text-destructive">{form.formState.errors.gstin.message}</p>}
              </div>
              <div className="space-y-1 col-span-2"><Label>Address</Label><Textarea rows={2} {...form.register('address')} /></div>
              <div className="space-y-1 col-span-2"><Label>Notes</Label><Input {...form.register('notes')} /></div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
