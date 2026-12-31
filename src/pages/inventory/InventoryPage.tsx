import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertTriangle,
  Barcode,
  Loader2,
  PackagePlus,
  Printer,
  ScanLine,
  Search,
  Tags,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/lib/roles'
import { useBrands, useCategories, useEnrichedVariants } from '@/hooks/useInventory'
import { formatPaise, formatTaxBps, rupeesToPaise } from '@/lib/money'
import { formatQty, isLowStock, PRODUCT_TYPE_LABELS } from '@/lib/stockHelpers'
import {
  categorySchema,
  productCreateSchema,
  type CategoryInput,
  type ProductCreateInput,
} from '@/lib/inventoryValidation'
import type { ProductType, StockUnit } from '@/lib/inventoryTypes'
import type { TaxRate } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { BarcodeScannerDialog } from '@/components/inventory/BarcodeScannerDialog'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function InventoryPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()

  const canManage = hasPermission(profile?.role, 'manage_inventory')
  const canViewCosts = hasPermission(profile?.role, 'view_cost_prices')

  const [tab, setTab] = useState<'all' | ProductType | 'low'>('all')
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [addOpen, setAddOpen] = useState(false)
  const [catOpen, setCatOpen] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)

  const variantsQuery = useEnrichedVariants()
  const categoriesQuery = useCategories()
  const brandsQuery = useBrands()
  const taxQuery = useQuery({
    queryKey: ['tax_rates'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tax_rates').select('*').eq('is_active', true).order('rate_bps')
      if (error) throw error
      return data as TaxRate[]
    },
  })

  const variants = variantsQuery.data ?? []
  const lowStockCount = useMemo(
    () => variants.filter((v) => isLowStock(v.on_hand_qty, v.reorder_level)).length,
    [variants],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return variants.filter((v) => {
      if (tab === 'low' && !isLowStock(v.on_hand_qty, v.reorder_level)) return false
      if (tab !== 'all' && tab !== 'low' && v.product_type !== tab) return false
      if (!q) return true
      return (
        v.product_name.toLowerCase().includes(q) ||
        v.sku.toLowerCase().includes(q) ||
        (v.barcode || '').toLowerCase().includes(q) ||
        v.category_name.toLowerCase().includes(q) ||
        v.brand_name.toLowerCase().includes(q) ||
        v.colour.toLowerCase().includes(q) ||
        v.size.toLowerCase().includes(q)
      )
    })
  }, [variants, tab, search])

  const handleBarcodeScan = (code: string) => {
    const match = variants.find(
      (v) => v.barcode?.toLowerCase() === code.toLowerCase() || v.sku.toLowerCase() === code.toLowerCase(),
    )
    if (match) {
      navigate(`/inventory/products/${match.product_id}`)
    } else {
      setSearch(code)
      toast.warning(`No exact SKU/barcode match for "${code}" — filtered list instead.`)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory</h1>
          <p className="text-sm text-muted-foreground">
            Ready-made garments, fabric (metres) &amp; accessories. Stock is always calculated from the immutable ledger.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setScanOpen(true)}>
            <ScanLine className="h-4 w-4" /> Scan
          </Button>
          <Button variant="outline" asChild>
            <Link to="/inventory/labels">
              <Barcode className="h-4 w-4" /> Labels
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setPrintOpen(true)}>
            <Printer className="h-4 w-4" /> Stock List
          </Button>
          {canManage && (
            <>
              <Button variant="outline" onClick={() => setCatOpen(true)}>
                <Tags className="h-4 w-4" /> Categories
              </Button>
              <Button onClick={() => setAddOpen(true)}>
                <PackagePlus className="h-4 w-4" /> Add Product
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList>
            <TabsTrigger value="all">All ({variants.length})</TabsTrigger>
            <TabsTrigger value="ready_made">Ready-made</TabsTrigger>
            <TabsTrigger value="fabric">Fabric</TabsTrigger>
            <TabsTrigger value="accessory">Accessories</TabsTrigger>
            <TabsTrigger value="low">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              Low Stock ({lowStockCount})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative w-full lg:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, SKU, barcode, colour..."
            className="pl-9"
          />
        </div>
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {variantsQuery.isLoading ? (
            <div className="p-6">
              <LoadingState rows={6} label="Loading inventory..." />
            </div>
          ) : variantsQuery.error ? (
            <div className="p-6">
              <ErrorState
                message={(variantsQuery.error as Error).message}
                onRetry={() => variantsQuery.refetch()}
              />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No products found"
                description={
                  variants.length === 0
                    ? 'Add your first ready-made garment, fabric roll, or accessory to begin tracking stock.'
                    : 'No items match your current filter or search.'
                }
                action={
                  canManage && variants.length === 0 ? (
                    <Button onClick={() => setAddOpen(true)}>
                      <PackagePlus className="h-4 w-4" /> Add First Product
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Item / Variant</th>
                    <th className="px-4 py-3">SKU / Barcode</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">GST</th>
                    {canViewCosts && <th className="px-4 py-3 text-right">Cost</th>}
                    <th className="px-4 py-3 text-right">Sell Price</th>
                    <th className="px-4 py-3 text-right">On Hand</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((v) => {
                    const low = isLowStock(v.on_hand_qty, v.reorder_level)
                    return (
                      <tr
                        key={v.id}
                        className="hover:bg-muted/30 transition-colors cursor-pointer"
                        onClick={() => navigate(`/inventory/products/${v.product_id}`)}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {v.photo_url ? (
                              <img
                                src={v.photo_url}
                                alt={v.product_name}
                                className="h-10 w-10 rounded-lg border border-border object-cover"
                              />
                            ) : (
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-[10px] font-semibold text-muted-foreground">
                                {v.product_type === 'fabric' ? 'FAB' : v.product_type === 'accessory' ? 'ACC' : 'RM'}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 font-medium">
                                <span className="truncate">{v.product_name}</span>
                                {v.is_demo && <Badge variant="warning">Demo</Badge>}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {[v.variant_label, v.brand_name, v.category_name].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          <div className="font-semibold">{v.sku}</div>
                          <div className="text-muted-foreground">{v.barcode || '—'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="secondary">{PRODUCT_TYPE_LABELS[v.product_type]}</Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {formatTaxBps(v.tax_rate_bps)}
                        </td>
                        {canViewCosts && (
                          <td className="px-4 py-3 text-right text-muted-foreground">
                            {v.cost_paise !== null ? formatPaise(v.cost_paise) : '—'}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right font-medium">
                          {formatPaise(v.sell_price_paise)}
                          {v.unit === 'metre' && <span className="text-xs text-muted-foreground"> /m</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {low && <Badge variant="destructive">Low</Badge>}
                            <span className={low ? 'font-semibold text-destructive' : 'font-semibold'}>
                              {formatQty(v.on_hand_qty, v.unit)}
                            </span>
                          </div>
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

      {/* Add Product Modal */}
      <AddProductDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        categories={categoriesQuery.data ?? []}
        brands={brandsQuery.data ?? []}
        onCreated={async (productId) => {
          await queryClient.invalidateQueries({ queryKey: ['enriched_variants'] })
          navigate(`/inventory/products/${productId}`)
        }}
      />

      {/* Quick Category & Brand Manager */}
      <CategoriesDialog
        open={catOpen}
        onOpenChange={setCatOpen}
        taxRates={taxQuery.data ?? []}
      />

      {/* Barcode Scanner */}
      <BarcodeScannerDialog open={scanOpen} onOpenChange={setScanOpen} onScan={handleBarcodeScan} />

      {/* Printable Stock List (role-safe: NO cost column for Sales!) */}
      <PrintPreviewModal
        open={printOpen}
        onOpenChange={setPrintOpen}
        title="Stock List"
        defaultSize="a4"
        availableSizes={['a4', 'a5']}
      >
        {() => (
          <div className="space-y-2">
            <div className="text-xs text-slate-600">
              Total items shown: {filtered.length} · Filter: {tab}
            </div>
            <table className="w-full text-[11px] border border-slate-300">
              <thead className="bg-slate-100">
                <tr className="text-left">
                  <th className="border border-slate-300 px-2 py-1.5">SKU</th>
                  <th className="border border-slate-300 px-2 py-1.5">Product &amp; Variant</th>
                  <th className="border border-slate-300 px-2 py-1.5">Category</th>
                  {canViewCosts && <th className="border border-slate-300 px-2 py-1.5 text-right">Cost</th>}
                  <th className="border border-slate-300 px-2 py-1.5 text-right">Price</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-right">On Hand</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((v) => (
                  <tr key={v.id}>
                    <td className="border border-slate-300 px-2 py-1 font-mono">{v.sku}</td>
                    <td className="border border-slate-300 px-2 py-1">
                      {v.product_name}
                      {v.variant_label ? ` (${v.variant_label})` : ''}
                    </td>
                    <td className="border border-slate-300 px-2 py-1">{v.category_name}</td>
                    {canViewCosts && (
                      <td className="border border-slate-300 px-2 py-1 text-right">
                        {v.cost_paise !== null ? formatPaise(v.cost_paise) : '—'}
                      </td>
                    )}
                    <td className="border border-slate-300 px-2 py-1 text-right">
                      {formatPaise(v.sell_price_paise)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-right font-semibold">
                      {formatQty(v.on_hand_qty, v.unit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PrintPreviewModal>
    </div>
  )
}

function AddProductDialog({
  open,
  onOpenChange,
  categories,
  brands,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: Array<{ id: string; name: string; item_kind: string; hsn_sac: string }>
  brands: Array<{ id: string; name: string }>
  onCreated: (productId: string) => void
}) {
  const form = useForm<ProductCreateInput>({
    resolver: zodResolver(productCreateSchema),
    defaultValues: {
      name: '',
      category_id: '',
      brand_id: '',
      product_type: 'ready_made',
      unit: 'piece',
      hsn_code: '',
      description: '',
      sku: '',
      barcode: '',
      size: '',
      colour: '',
      sell_price_rupees: 0,
      mrp_rupees: undefined,
      cost_rupees: 0,
      reorder_level: 5,
      opening_qty: 0,
    },
  })

  const createMutation = useMutation({
    mutationFn: async (v: ProductCreateInput) => {
      const { data, error } = await supabase.rpc('create_product_with_variant', {
        p_product: {
          name: v.name,
          category_id: v.category_id,
          brand_id: v.brand_id || null,
          product_type: v.product_type,
          unit: v.unit,
          hsn_code: v.hsn_code,
          description: v.description,
        },
        p_variant: {
          sku: v.sku,
          barcode: v.barcode,
          size: v.size,
          colour: v.colour,
          sell_price_paise: rupeesToPaise(v.sell_price_rupees),
          mrp_paise: v.mrp_rupees ? rupeesToPaise(v.mrp_rupees) : null,
          cost_paise: rupeesToPaise(v.cost_rupees),
          reorder_level: v.reorder_level,
          opening_qty: v.opening_qty,
        },
      })
      if (error) throw error
      return data as { product_id: string; variant_id: string; barcode: string }
    },
    onSuccess: (res) => {
      toast.success('Product created with opening stock ledger entry')
      form.reset()
      onOpenChange(false)
      onCreated(res.product_id)
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add New Product</DialogTitle>
          <DialogDescription>
            Creates the product, first variant, protected cost record, and optional opening stock ledger entry atomically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="prod-name">Product Name</Label>
              <Input id="prod-name" placeholder="Raymond Linen Shirt" {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select
                value={form.watch('product_type')}
                onValueChange={(t) => {
                  const pt = t as ProductType
                  form.setValue('product_type', pt)
                  if (pt === 'fabric') form.setValue('unit', 'metre')
                  else if (pt === 'ready_made') form.setValue('unit', 'piece')
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ready_made">Ready-made Garment</SelectItem>
                  <SelectItem value="fabric">Fabric (Metres)</SelectItem>
                  <SelectItem value="accessory">Accessory (Buttons, Zips, Thread)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Unit</Label>
              <Select value={form.watch('unit')} onValueChange={(u) => form.setValue('unit', u as StockUnit)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="piece">Piece (pcs)</SelectItem>
                  <SelectItem value="metre">Metre (m — decimals allowed)</SelectItem>
                  <SelectItem value="set">Set</SelectItem>
                  <SelectItem value="box">Box</SelectItem>
                  <SelectItem value="roll">Roll</SelectItem>
                  <SelectItem value="pair">Pair</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Category (sets GST rate)</Label>
              <Select
                value={form.watch('category_id')}
                onValueChange={(id) => {
                  form.setValue('category_id', id)
                  const c = categories.find((x) => x.id === id)
                  if (c?.hsn_sac && !form.getValues('hsn_code')) form.setValue('hsn_code', c.hsn_sac)
                }}
              >
                <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.formState.errors.category_id && (
                <p className="text-xs text-destructive">{form.formState.errors.category_id.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Brand (optional)</Label>
              <Select value={form.watch('brand_id') || 'none'} onValueChange={(id) => form.setValue('brand_id', id === 'none' ? '' : id)}>
                <SelectTrigger><SelectValue placeholder="No brand" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No brand</SelectItem>
                  {brands.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sku">SKU *</Label>
              <Input id="sku" placeholder="SHRT-NVY-L" {...form.register('sku')} />
              {form.formState.errors.sku && (
                <p className="text-xs text-destructive">{form.formState.errors.sku.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="barcode">Barcode (auto if blank)</Label>
              <Input id="barcode" placeholder="8901234567890" {...form.register('barcode')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="size">Size / Width</Label>
              <Input id="size" placeholder="L / 58 in" {...form.register('size')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="colour">Colour</Label>
              <Input id="colour" placeholder="Navy Blue" {...form.register('colour')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cost_rupees">Cost Price (₹ — Owner/Mgr only)</Label>
              <Input id="cost_rupees" type="number" step="0.01" {...form.register('cost_rupees', { valueAsNumber: true })} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sell_price_rupees">Sell Price (₹)</Label>
              <Input id="sell_price_rupees" type="number" step="0.01" {...form.register('sell_price_rupees', { valueAsNumber: true })} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="opening_qty">Opening Stock ({form.watch('unit')})</Label>
              <Input id="opening_qty" type="number" step={form.watch('unit') === 'metre' ? '0.001' : '1'} {...form.register('opening_qty', { valueAsNumber: true })} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reorder_level">Low-Stock Alert Level</Label>
              <Input id="reorder_level" type="number" step="0.01" {...form.register('reorder_level', { valueAsNumber: true })} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="hsn_code">HSN Code</Label>
              <Input id="hsn_code" placeholder="6205" {...form.register('hsn_code')} />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="description">Description</Label>
              <Textarea id="description" rows={2} {...form.register('description')} />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Product
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CategoriesDialog({
  open,
  onOpenChange,
  taxRates,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  taxRates: TaxRate[]
}) {
  const queryClient = useQueryClient()
  const categoriesQuery = useCategories()
  const [newBrand, setNewBrand] = useState('')

  const form = useForm<CategoryInput>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: '', item_kind: 'garment', tax_rate_id: '', hsn_sac: '', low_stock_threshold: 5 },
  })

  const addCat = useMutation({
    mutationFn: async (v: CategoryInput) => {
      const { error } = await supabase.from('categories').insert({
        name: v.name,
        item_kind: v.item_kind,
        tax_rate_id: v.tax_rate_id || null,
        hsn_sac: v.hsn_sac,
        low_stock_threshold: v.low_stock_threshold,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['categories'] })
      form.reset()
      toast.success('Category added')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const addBrand = useMutation({
    mutationFn: async () => {
      const name = newBrand.trim()
      if (!name) throw new Error('Enter a brand name')
      const { error } = await supabase.from('brands').insert({ name })
      if (error) throw error
    },
    onSuccess: async () => {
      setNewBrand('')
      await queryClient.invalidateQueries({ queryKey: ['brands'] })
      toast.success('Brand added')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Categories &amp; Brands</DialogTitle>
          <DialogDescription>Assign default GST rates per category.</DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit((v) => addCat.mutate(v))} className="space-y-3 border-b border-border pb-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1 col-span-2">
              <Label>New Category Name</Label>
              <Input placeholder="Bridal Lehengas" {...form.register('name')} />
            </div>
            <div className="space-y-1">
              <Label>Kind</Label>
              <Select value={form.watch('item_kind')} onValueChange={(k) => form.setValue('item_kind', k as CategoryInput['item_kind'])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="garment">Garment</SelectItem>
                  <SelectItem value="fabric">Fabric</SelectItem>
                  <SelectItem value="accessory">Accessory</SelectItem>
                  <SelectItem value="service">Service</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>GST Rate</Label>
              <Select value={form.watch('tax_rate_id') || 'none'} onValueChange={(id) => form.setValue('tax_rate_id', id === 'none' ? '' : id)}>
                <SelectTrigger><SelectValue placeholder="Select GST" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {taxRates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name} ({formatTaxBps(t.rate_bps)})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Default HSN/SAC</Label>
              <Input placeholder="6205" {...form.register('hsn_sac')} />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={addCat.isPending}>Add Category</Button>
            </div>
          </div>
        </form>

        <div className="space-y-2 border-b border-border pb-4">
          <Label>Add Brand</Label>
          <div className="flex gap-2">
            <Input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="e.g. Arvind, Siyaram" />
            <Button type="button" variant="outline" onClick={() => addBrand.mutate()} disabled={addBrand.isPending}>Add</Button>
          </div>
        </div>

        <div className="max-h-40 overflow-y-auto space-y-1.5 text-sm">
          {(categoriesQuery.data ?? []).map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-1.5">
              <span className="font-medium">{c.name}</span>
              <span className="text-xs text-muted-foreground capitalize">{c.item_kind} · HSN {c.hsn_sac || '—'}</span>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
