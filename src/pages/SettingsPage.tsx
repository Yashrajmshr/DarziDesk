import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Building2,
  FileClock,
  Loader2,
  Palette,
  Percent,
  Plus,
  Ruler,
  Save,
  Store,
  Upload,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useSettings } from '@/contexts/SettingsContext'
import { getRoleBadgeClass, hasPermission, ROLE_LABELS } from '@/lib/roles'
import { formatDateTimeDDMMYYYY } from '@/lib/dates'
import { formatTaxBps, percentToBps } from '@/lib/money'
import {
  shopSettingsSchema,
  taxRateSchema,
  type ShopSettingsInput,
  type TaxRateInput,
} from '@/lib/validation'
import {
  INDIAN_STATES,
  type AuditLog,
  type Profile,
  type StaffSpecialty,
  type TaxRate,
  type UserRole,
} from '@/lib/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '@/components/common/StateViews'
import { MeasurementTemplatesTab } from '@/components/settings/MeasurementTemplatesTab'
import { WorkflowStagesTab } from '@/components/settings/WorkflowStagesTab'
import { AppearanceTab } from '@/components/settings/AppearanceTab'
import { ShowroomsTab } from '@/components/settings/ShowroomsTab'

export function SettingsPage() {
  const { profile } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') || 'shop'

  const canManageTax = hasPermission(profile?.role, 'manage_tax_settings')
  const canManageUsers = hasPermission(profile?.role, 'manage_users')
  const canViewAudit = hasPermission(profile?.role, 'view_audit_logs')

  const handleTabChange = (next: string) => {
    const p = new URLSearchParams(searchParams)
    p.set('tab', next)
    setSearchParams(p, { replace: true })
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Shop Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure branding, print defaults, GST rates, staff roles, and review the audit trail.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="shop">
            <Store className="h-4 w-4" /> Shop Profile
          </TabsTrigger>
          <TabsTrigger value="appearance">
            <Palette className="h-4 w-4" /> Themes
          </TabsTrigger>
          {canManageTax && (
            <TabsTrigger value="tax">
              <Percent className="h-4 w-4" /> Tax (GST) Rates
            </TabsTrigger>
          )}
          {canManageUsers && (
            <>
              <TabsTrigger value="users">
                <Users className="h-4 w-4" /> Users &amp; Roles
              </TabsTrigger>
              <TabsTrigger value="showrooms">
                <Building2 className="h-4 w-4" /> Showrooms
              </TabsTrigger>
            </>
          )}
          {canManageTax && (
            <>
              <TabsTrigger value="templates">
                <Ruler className="h-4 w-4" /> Templates
              </TabsTrigger>
              <TabsTrigger value="stages">
                <Percent className="h-4 w-4" /> Stages
              </TabsTrigger>
            </>
          )}
          {canViewAudit && (
            <TabsTrigger value="audit">
              <FileClock className="h-4 w-4" /> Audit Log
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="shop">
          <ShopProfileTab />
        </TabsContent>

        <TabsContent value="appearance">
          <AppearanceTab />
        </TabsContent>

        <TabsContent value="tax">
          {canManageTax ? <TaxRatesTab /> : <ForbiddenState message="Only the Owner can manage GST tax rates." />}
        </TabsContent>

        <TabsContent value="users">
          {canManageUsers ? <UsersRolesTab /> : <ForbiddenState message="Only the Owner can manage users and roles." />}
        </TabsContent>

        <TabsContent value="showrooms">
          {canManageUsers ? <ShowroomsTab /> : <ForbiddenState message="Only the Owner can manage showrooms and workshops." />}
        </TabsContent>

        <TabsContent value="templates">
          {canManageTax ? <MeasurementTemplatesTab /> : <ForbiddenState message="Only the Owner can manage measurement templates." />}
        </TabsContent>

        <TabsContent value="stages">
          {canManageTax ? <WorkflowStagesTab /> : <ForbiddenState message="Only the Owner can manage workflow stages." />}
        </TabsContent>

        <TabsContent value="audit">
          {canViewAudit ? <AuditLogTab /> : <ForbiddenState message="Only Owner or Manager can view audit logs." />}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ShopProfileTab() {
  const { profile } = useAuth()
  const { settings, isLoading, error, refetchSettings } = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploadingLogo, setUploadingLogo] = useState(false)

  const canEdit = hasPermission(profile?.role, 'manage_shop_settings')
  const isOwner = hasPermission(profile?.role, 'manage_tax_settings')

  const form = useForm<ShopSettingsInput>({
    resolver: zodResolver(shopSettingsSchema),
    defaultValues: {
      app_name: 'DarziDesk',
      shop_name: '',
      address: '',
      phone: '',
      email: '',
      gstin: '',
      state_code: '27',
      state_name: 'Maharashtra',
      default_unit: 'in',
      prices_include_gst: true,
      invoice_prefix: 'INV',
      order_prefix: 'ORD',
      po_prefix: 'PO',
      grn_prefix: 'GRN',
      receipt_prefix: 'RCP',
      tag_prefix: 'TAG',
      block_delivery_on_dues: true,
      allow_sales_refund: false,
      thermal_footer: '',
      a4_terms: '',
    },
  })

  useEffect(() => {
    if (!settings) return
    form.reset({
      app_name: settings.app_name,
      shop_name: settings.shop_name,
      address: settings.address,
      phone: settings.phone,
      email: settings.email,
      gstin: settings.gstin,
      state_code: settings.state_code,
      state_name: settings.state_name,
      default_unit: settings.default_unit,
      prices_include_gst: settings.prices_include_gst,
      invoice_prefix: settings.invoice_prefix,
      order_prefix: settings.order_prefix,
      po_prefix: settings.po_prefix,
      grn_prefix: settings.grn_prefix,
      receipt_prefix: settings.receipt_prefix,
      tag_prefix: settings.tag_prefix,
      block_delivery_on_dues: settings.block_delivery_on_dues,
      allow_sales_refund: settings.allow_sales_refund,
      thermal_footer: settings.thermal_footer,
      a4_terms: settings.a4_terms,
    })
  }, [settings, form])

  const saveMutation = useMutation({
    mutationFn: async (values: ShopSettingsInput) => {
      const payload: Record<string, unknown> = { ...values }
      if (!isOwner) {
        // Server also blocks Manager from changing GST flags
        delete payload.prices_include_gst
      }
      const { error: rpcError } = await supabase.rpc('update_shop_settings', { p_patch: payload })
      if (rpcError) throw rpcError
    },
    onSuccess: async () => {
      await refetchSettings()
      toast.success('Shop settings saved')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file (PNG, JPG, or SVG).')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Logo must be smaller than 2 MB.')
      return
    }

    setUploadingLogo(true)
    try {
      const ext = file.name.split('.').pop() || 'png'
      const path = `logos/shop-logo-${Date.now()}.${ext}`
      const { error: uploadErr } = await supabase.storage.from('shop-assets').upload(path, file, {
        upsert: true,
        contentType: file.type,
      })
      if (uploadErr) throw uploadErr
      const { data: pub } = supabase.storage.from('shop-assets').getPublicUrl(path)
      const { error: rpcErr } = await supabase.rpc('update_shop_settings', {
        p_patch: { logo_url: pub.publicUrl },
      })
      if (rpcErr) throw rpcErr
      await refetchSettings()
      toast.success('Shop logo updated')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setUploadingLogo(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  if (isLoading) return <LoadingState rows={5} />
  if (error) return <ErrorState message={error} onRetry={refetchSettings} />

  const stateCode = form.watch('state_code')

  return (
    <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Shop Identity &amp; Branding</CardTitle>
          <CardDescription>
            App name appears on login, sidebar, and browser tab. Shop name and logo appear on all bills, slips, and labels.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Logo upload */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted text-xs text-muted-foreground">
              {settings?.logo_url ? (
                <img src={settings.logo_url} alt="Shop logo" className="h-full w-full object-cover" />
              ) : (
                'No logo'
              )}
            </div>
            {canEdit && (
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingLogo}
                  onClick={() => fileRef.current?.click()}
                >
                  {uploadingLogo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  Upload Logo
                </Button>
                <p className="mt-1 text-xs text-muted-foreground">PNG, JPG or SVG up to 2 MB.</p>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="app_name">App Name</Label>
              <Input id="app_name" disabled={!canEdit} {...form.register('app_name')} />
              {form.formState.errors.app_name && (
                <p className="text-xs text-destructive">{form.formState.errors.app_name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="shop_name">Shop Name (printed on bills)</Label>
              <Input id="shop_name" disabled={!canEdit} {...form.register('shop_name')} />
              {form.formState.errors.shop_name && (
                <p className="text-xs text-destructive">{form.formState.errors.shop_name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" disabled={!canEdit} {...form.register('phone')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" disabled={!canEdit} {...form.register('email')} />
              {form.formState.errors.email && (
                <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gstin">GSTIN (15 characters)</Label>
              <Input id="gstin" disabled={!canEdit} placeholder="27ABCDE1234F1Z5" {...form.register('gstin')} />
              {form.formState.errors.gstin && (
                <p className="text-xs text-destructive">{form.formState.errors.gstin.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>State (for CGST/SGST vs IGST)</Label>
              <Select
                disabled={!canEdit}
                value={stateCode}
                onValueChange={(code) => {
                  const found = INDIAN_STATES.find((s) => s.code === code)
                  form.setValue('state_code', code, { shouldDirty: true })
                  if (found) form.setValue('state_name', found.name, { shouldDirty: true })
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select state" />
                </SelectTrigger>
                <SelectContent>
                  {INDIAN_STATES.map((s) => (
                    <SelectItem key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="address">Shop Address</Label>
            <Textarea id="address" disabled={!canEdit} {...form.register('address')} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Defaults &amp; Billing Rules</CardTitle>
          <CardDescription>
            Currency is INR (₹) stored in integer paise. Dates are always displayed as DD-MM-YYYY.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Default Measurement Unit</Label>
              <Select
                disabled={!canEdit}
                value={form.watch('default_unit')}
                onValueChange={(v) => form.setValue('default_unit', v as 'in' | 'cm', { shouldDirty: true })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="in">Inches (in)</SelectItem>
                  <SelectItem value="cm">Centimetres (cm)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invoice_prefix">Invoice Prefix</Label>
              <Input id="invoice_prefix" disabled={!canEdit} {...form.register('invoice_prefix')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="order_prefix">Order Prefix</Label>
              <Input id="order_prefix" disabled={!canEdit} {...form.register('order_prefix')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tag_prefix">Garment Tag Prefix</Label>
              <Input id="tag_prefix" disabled={!canEdit} {...form.register('tag_prefix')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="po_prefix">PO Prefix</Label>
              <Input id="po_prefix" disabled={!canEdit} {...form.register('po_prefix')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="receipt_prefix">Receipt Prefix</Label>
              <Input id="receipt_prefix" disabled={!canEdit} {...form.register('receipt_prefix')} />
            </div>
          </div>

          <div className="space-y-4 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="prices_include_gst" className="text-sm font-medium">
                  Prices Include GST (Inclusive Mode)
                </Label>
                <p className="text-xs text-muted-foreground">
                  {isOwner
                    ? 'When enabled, GST is back-calculated out of retail/service prices.'
                    : 'Only the Owner can modify GST settings.'}
                </p>
              </div>
              <Switch
                id="prices_include_gst"
                disabled={!isOwner}
                checked={form.watch('prices_include_gst')}
                onCheckedChange={(v) => form.setValue('prices_include_gst', v, { shouldDirty: true })}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="block_delivery_on_dues" className="text-sm font-medium">
                  Block delivery when balance is unpaid
                </Label>
                <p className="text-xs text-muted-foreground">
                  Prevents marking a garment Delivered while the bill has a pending balance.
                </p>
              </div>
              <Switch
                id="block_delivery_on_dues"
                disabled={!canEdit}
                checked={form.watch('block_delivery_on_dues')}
                onCheckedChange={(v) => form.setValue('block_delivery_on_dues', v, { shouldDirty: true })}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="allow_sales_refund" className="text-sm font-medium">
                  Allow Sales role to issue refunds
                </Label>
                <p className="text-xs text-muted-foreground">
                  When off, only Owner and Manager can process refunds or credit notes.
                </p>
              </div>
              <Switch
                id="allow_sales_refund"
                disabled={!canEdit}
                checked={form.watch('allow_sales_refund')}
                onCheckedChange={(v) => form.setValue('allow_sales_refund', v, { shouldDirty: true })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="thermal_footer">Thermal Slip Footer (58mm / 80mm)</Label>
              <Textarea id="thermal_footer" disabled={!canEdit} {...form.register('thermal_footer')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a4_terms">A4 / A5 Invoice Terms &amp; Conditions</Label>
              <Textarea id="a4_terms" disabled={!canEdit} {...form.register('a4_terms')} />
            </div>
          </div>
        </CardContent>
      </Card>

      {canEdit && (
        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Shop Settings
          </Button>
        </div>
      )}
    </form>
  )
}

function TaxRatesTab() {
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<TaxRate | null>(null)

  const taxQuery = useQuery({
    queryKey: ['tax_rates'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tax_rates').select('*').order('rate_bps')
      if (error) throw error
      return data as TaxRate[]
    },
  })

  const form = useForm<TaxRateInput>({
    resolver: zodResolver(taxRateSchema),
    defaultValues: { name: '', rate_percent: 5, hsn_default: '', description: '', is_active: true },
  })

  const openNew = () => {
    setEditing(null)
    form.reset({ name: '', rate_percent: 5, hsn_default: '', description: '', is_active: true })
    setDialogOpen(true)
  }

  const openEdit = (rate: TaxRate) => {
    setEditing(rate)
    form.reset({
      name: rate.name,
      rate_percent: rate.rate_bps / 100,
      hsn_default: rate.hsn_default,
      description: rate.description,
      is_active: rate.is_active,
    })
    setDialogOpen(true)
  }

  const saveTax = useMutation({
    mutationFn: async (values: TaxRateInput) => {
      const { error } = await supabase.rpc('upsert_tax_rate', {
        p_id: editing?.id ?? null,
        p_name: values.name,
        p_rate_bps: percentToBps(values.rate_percent),
        p_hsn_default: values.hsn_default,
        p_description: values.description,
        p_is_active: values.is_active,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['tax_rates'] })
      setDialogOpen(false)
      toast.success(editing ? 'Tax rate updated' : 'Tax rate added')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  if (taxQuery.isLoading) return <LoadingState rows={4} />
  if (taxQuery.error) return <ErrorState message={(taxQuery.error as Error).message} onRetry={() => taxQuery.refetch()} />

  const rates = taxQuery.data ?? []

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle>GST Tax Rates</CardTitle>
          <CardDescription>Owner-only. Assigned per item category in Inventory (Phase 2).</CardDescription>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Add Rate
        </Button>
      </CardHeader>
      <CardContent>
        {rates.length === 0 ? (
          <EmptyState title="No GST rates configured" description="Create your first GST rate to use on categories and invoices." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 pr-4">Name</th>
                  <th className="py-3 pr-4">GST Rate</th>
                  <th className="py-3 pr-4">Default HSN/SAC</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rates.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2 font-medium">
                        <span>{r.name}</span>
                        {r.is_demo && <Badge variant="warning">Demo</Badge>}
                      </div>
                      {r.description && <div className="text-xs text-muted-foreground">{r.description}</div>}
                    </td>
                    <td className="py-3 pr-4 font-semibold">{formatTaxBps(r.rate_bps)}</td>
                    <td className="py-3 pr-4 text-muted-foreground">{r.hsn_default || '—'}</td>
                    <td className="py-3 pr-4">
                      <Badge variant={r.is_active ? 'success' : 'secondary'}>
                        {r.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="py-3 text-right">
                      <Button variant="outline" size="sm" onClick={() => openEdit(r)}>
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit GST Rate' : 'Add GST Rate'}</DialogTitle>
            <DialogDescription>Stored precisely in integer basis points (e.g. 5% = 500 bps).</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => saveTax.mutate(v))} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="tax-name">Name</Label>
              <Input id="tax-name" placeholder="GST 5%" {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="tax-pct">Rate (%)</Label>
                <Input
                  id="tax-pct"
                  type="number"
                  step="0.01"
                  {...form.register('rate_percent', { valueAsNumber: true })}
                />
                {form.formState.errors.rate_percent && (
                  <p className="text-xs text-destructive">{form.formState.errors.rate_percent.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tax-hsn">Default HSN / SAC</Label>
                <Input id="tax-hsn" placeholder="6205" {...form.register('hsn_default')} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-desc">Description</Label>
              <Input id="tax-desc" placeholder="Apparel up to ₹1,000" {...form.register('description')} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <Label htmlFor="tax-active">Active</Label>
              <Switch
                id="tax-active"
                checked={form.watch('is_active')}
                onCheckedChange={(v) => form.setValue('is_active', v)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveTax.isPending}>
                {saveTax.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Rate
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function UsersRolesTab() {
  const queryClient = useQueryClient()
  const { refreshProfile, profile: currentProfile } = useAuth()

  const usersQuery = useQuery({
    queryKey: ['profiles_all'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('created_at')
      if (error) throw error
      return data as Profile[]
    },
  })

  const updateRole = useMutation({
    mutationFn: async (params: {
      userId: string
      role: UserRole
      specialty: StaffSpecialty | null
      isActive: boolean
      fullName: string
    }) => {
      const { error } = await supabase.rpc('manage_user_role', {
        p_user_id: params.userId,
        p_role: params.role,
        p_specialty: params.specialty,
        p_is_active: params.isActive,
        p_full_name: params.fullName,
      })
      if (error) throw error
    },
    onSuccess: async (_data, vars) => {
      await queryClient.invalidateQueries({ queryKey: ['profiles_all'] })
      await queryClient.invalidateQueries({ queryKey: ['profiles_count'] })
      if (vars.userId === currentProfile?.id) await refreshProfile()
      toast.success('User role updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  if (usersQuery.isLoading) return <LoadingState rows={4} />
  if (usersQuery.error) return <ErrorState message={(usersQuery.error as Error).message} onRetry={() => usersQuery.refetch()} />

  const users = usersQuery.data ?? []

  return (
    <Card>
      <CardHeader>
        <CardTitle>Users &amp; Roles</CardTitle>
        <CardDescription>
          New staff sign up on the login screen (defaulting to Tailor / Staff). Assign Manager, Sales, or Staff specialties here. The server prevents removing the last active Owner.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {users.length === 0 ? (
          <EmptyState title="No users found" description="Users will appear here once they create an account." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 pr-4">User</th>
                  <th className="py-3 pr-4">Role</th>
                  <th className="py-3 pr-4">Specialty</th>
                  <th className="py-3 pr-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 pr-4">
                      <div className="font-medium">
                        {u.full_name} {u.id === currentProfile?.id && <Badge variant="outline">You</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground">{u.email || u.phone || '—'}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <Select
                        value={u.role}
                        onValueChange={(nextRole) =>
                          updateRole.mutate({
                            userId: u.id,
                            role: nextRole as UserRole,
                            specialty: nextRole === 'staff' ? (u.staff_specialty ?? 'tailor') : null,
                            isActive: u.is_active,
                            fullName: u.full_name,
                          })
                        }
                      >
                        <SelectTrigger className={cn('h-9 w-40', getRoleBadgeClass(u.role))}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(['owner', 'manager', 'sales', 'staff'] as UserRole[]).map((role) => (
                            <SelectItem key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="py-3 pr-4">
                      {u.role === 'staff' ? (
                        <Select
                          value={u.staff_specialty ?? 'tailor'}
                          onValueChange={(spec) =>
                            updateRole.mutate({
                              userId: u.id,
                              role: u.role,
                              specialty: spec as StaffSpecialty,
                              isActive: u.is_active,
                              fullName: u.full_name,
                            })
                          }
                        >
                          <SelectTrigger className="h-9 w-36">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="tailor">Tailor</SelectItem>
                            <SelectItem value="dry_clean">Dry Clean</SelectItem>
                            <SelectItem value="both">Both</SelectItem>
                            <SelectItem value="rider">Rider</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={u.is_active}
                          onCheckedChange={(checked) =>
                            updateRole.mutate({
                              userId: u.id,
                              role: u.role,
                              specialty: u.staff_specialty,
                              isActive: checked,
                              fullName: u.full_name,
                            })
                          }
                        />
                        <Badge variant={u.is_active ? 'success' : 'secondary'}>
                          {u.is_active ? 'Active' : 'Disabled'}
                        </Badge>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function AuditLogTab() {
  const auditQuery = useQuery({
    queryKey: ['audit_logs_all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw error
      return data as AuditLog[]
    },
  })

  if (auditQuery.isLoading) return <LoadingState rows={5} />
  if (auditQuery.error) return <ErrorState message={(auditQuery.error as Error).message} onRetry={() => auditQuery.refetch()} />

  const logs = auditQuery.data ?? []

  return (
    <Card>
      <CardHeader>
        <CardTitle>Audit Log</CardTitle>
        <CardDescription>Immutable append-only history of settings, tax, user role, and backup actions.</CardDescription>
      </CardHeader>
      <CardContent>
        {logs.length === 0 ? (
          <EmptyState title="No audit events" description="Actions taken by users will be logged automatically." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 pr-4">When</th>
                  <th className="py-3 pr-4">Action</th>
                  <th className="py-3 pr-4">Entity</th>
                  <th className="py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap py-3 pr-4 text-xs text-muted-foreground">
                      {formatDateTimeDDMMYYYY(log.created_at)}
                    </td>
                    <td className="py-3 pr-4 font-medium">{log.action}</td>
                    <td className="py-3 pr-4 text-xs text-muted-foreground">
                      {log.entity_type} {log.entity_id ? `(${log.entity_id.slice(0, 8)})` : ''}
                    </td>
                    <td className="max-w-xs truncate py-3 text-xs font-mono text-muted-foreground">
                      {JSON.stringify(log.payload)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
