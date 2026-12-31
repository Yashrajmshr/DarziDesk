import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowUpDown,
  Barcode,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/lib/roles'
import { formatPaise, paiseToRupeesString, rupeesToPaise } from '@/lib/money'
import { formatDateTimeDDMMYYYY } from '@/lib/dates'
import {
  formatQty,
  getMovementBadgeVariant,
  isLowStock,
  MOVEMENT_LABELS,
  normalizeMovementDelta,
  PRODUCT_TYPE_LABELS,
} from '@/lib/stockHelpers'
import type {
  EnrichedVariant,
  MovementType,
  Product,
  ProductPhoto,
  StockLedgerEntry,
} from '@/lib/inventoryTypes'
import { useEnrichedVariants } from '@/hooks/useInventory'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { BarcodeSvg } from '@/components/print/BarcodeSvg'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const photoInputRef = useRef<HTMLInputElement>(null)

  const canManage = hasPermission(profile?.role, 'manage_inventory')
  const canViewCosts = hasPermission(profile?.role, 'view_cost_prices')

  const [variantModalOpen, setVariantModalOpen] = useState(false)
  const [editingVariant, setEditingVariant] = useState<EnrichedVariant | null>(null)
  const [moveOpen, setMoveOpen] = useState(false)
  const [moveVariant, setMoveVariant] = useState<EnrichedVariant | null>(null)
  const [labelOpen, setLabelOpen] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  const productQuery = useQuery({
    queryKey: ['product', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('*').eq('id', id!).single()
      if (error) throw error
      return data as Product
    },
  })

  const photosQuery = useQuery({
    queryKey: ['product_photos', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.from('product_photos').select('*').eq('product_id', id!).order('sort_order')
      if (error) throw error
      return data as ProductPhoto[]
    },
  })

  const allVariantsQuery = useEnrichedVariants()
  const variants = (allVariantsQuery.data ?? []).filter((v) => v.product_id === id)
  const variantIds = variants.map((v) => v.id)

  const ledgerQuery = useQuery({
    queryKey: ['product_ledger', id, variantIds.join(',')],
    enabled: variantIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stock_ledger')
        .select('*')
        .in('variant_id', variantIds)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return data as StockLedgerEntry[]
    },
  })

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !id) return
    if (!file.type.startsWith('image/')) {
      toast.error('Please pick an image file.')
      return
    }
    setUploadingPhoto(true)
    try {
      const ext = file.name.split('.').pop() || 'jpg'
      const path = `${id}/${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from('product-photos').upload(path, file, { contentType: file.type })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('product-photos').getPublicUrl(path)
      const { error: dbErr } = await supabase.from('product_photos').insert({
        product_id: id,
        storage_path: path,
        public_url: pub.publicUrl,
      })
      if (dbErr) throw dbErr
      await queryClient.invalidateQueries({ queryKey: ['product_photos', id] })
      await queryClient.invalidateQueries({ queryKey: ['enriched_variants'] })
      toast.success('Photo uploaded')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setUploadingPhoto(false)
      if (photoInputRef.current) photoInputRef.current.value = ''
    }
  }

  const deletePhoto = useMutation({
    mutationFn: async (photo: ProductPhoto) => {
      await supabase.storage.from('product-photos').remove([photo.storage_path])
      const { error } = await supabase.from('product_photos').delete().eq('id', photo.id)
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['product_photos', id] })
      await queryClient.invalidateQueries({ queryKey: ['enriched_variants'] })
      toast.success('Photo removed')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  if (productQuery.isLoading || allVariantsQuery.isLoading) return <LoadingState rows={5} />
  if (productQuery.error) return <ErrorState message={(productQuery.error as Error).message} />
  const product = productQuery.data
  if (!product) return <EmptyState title="Product not found" description="It may have been deleted." />

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link to="/inventory" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Inventory
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{product.name}</h1>
            <Badge variant="secondary">{PRODUCT_TYPE_LABELS[product.product_type]}</Badge>
            {product.is_demo && <Badge variant="warning">Demo</Badge>}
          </div>
          {product.description && <p className="text-sm text-muted-foreground">{product.description}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setLabelOpen(true)}>
            <Barcode className="h-4 w-4" /> Print Labels
          </Button>
          {canManage && (
            <Button onClick={() => { setEditingVariant(null); setVariantModalOpen(true) }}>
              <Plus className="h-4 w-4" /> Add Variant
            </Button>
          )}
        </div>
      </div>

      {/* Photos */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-sm">Product Photos</CardTitle>
            <CardDescription>Displayed at POS and inventory lookup</CardDescription>
          </div>
          {canManage && (
            <>
              <input ref={photoInputRef} type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              <Button variant="outline" size="sm" disabled={uploadingPhoto} onClick={() => photoInputRef.current?.click()}>
                {uploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Upload
              </Button>
            </>
          )}
        </CardHeader>
        <CardContent>
          {(photosQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No photos uploaded yet.</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {(photosQuery.data ?? []).map((ph) => (
                <div key={ph.id} className="group relative h-24 w-24 overflow-hidden rounded-lg border border-border">
                  <img src={ph.public_url} alt={product.name} className="h-full w-full object-cover" />
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => deletePhoto.mutate(ph)}
                      className="absolute right-1 top-1 rounded-md bg-black/70 p-1 text-white opacity-0 transition group-hover:opacity-100 cursor-pointer"
                      aria-label="Delete photo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Variants */}
      <Card>
        <CardHeader>
          <CardTitle>Variants &amp; Stock Levels</CardTitle>
          <CardDescription>On-hand stock is computed strictly from the ledger below.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3">SKU / Barcode</th>
                  <th className="px-4 py-3">Size / Colour</th>
                  {canViewCosts && <th className="px-4 py-3 text-right">Cost</th>}
                  <th className="px-4 py-3 text-right">Sell Price</th>
                  <th className="px-4 py-3 text-right">On Hand</th>
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {variants.map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-mono text-xs">
                      <div className="font-semibold">{v.sku}</div>
                      <div className="text-muted-foreground">{v.barcode || '—'}</div>
                    </td>
                    <td className="px-4 py-3">{v.variant_label || 'Standard'}</td>
                    {canViewCosts && (
                      <td className="px-4 py-3 text-right text-muted-foreground">
                        {v.cost_paise !== null ? formatPaise(v.cost_paise) : '—'}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right font-medium">{formatPaise(v.sell_price_paise)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {isLowStock(v.on_hand_qty, v.reorder_level) && <Badge variant="destructive">Low</Badge>}
                        <span className="font-semibold">{formatQty(v.on_hand_qty, v.unit)}</span>
                      </div>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => { setMoveVariant(v); setMoveOpen(true) }}
                        >
                          <ArrowUpDown className="h-3.5 w-3.5" /> Move Stock
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => { setEditingVariant(v); setVariantModalOpen(true) }}
                        >
                          Edit
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Immutable Ledger History */}
      <Card>
        <CardHeader>
          <CardTitle>Stock Ledger History</CardTitle>
          <CardDescription>Append-only audit trail of every stock movement for this product.</CardDescription>
        </CardHeader>
        <CardContent>
          {(ledgerQuery.data ?? []).length === 0 ? (
            <EmptyState title="No movements yet" description="Stock movements appear here as goods are received, sold, or adjusted." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">SKU</th>
                    <th className="py-2 pr-4">Movement</th>
                    <th className="py-2 pr-4 text-right">Change</th>
                    <th className="py-2">Reason / Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(ledgerQuery.data ?? []).map((entry) => {
                    const vr = variants.find((x) => x.id === entry.variant_id)
                    return (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap py-2 pr-4 text-xs text-muted-foreground">
                          {formatDateTimeDDMMYYYY(entry.created_at)}
                        </td>
                        <td className="py-2 pr-4 font-mono text-xs">{vr?.sku ?? '—'}</td>
                        <td className="py-2 pr-4">
                          <Badge variant={getMovementBadgeVariant(entry.movement_type)}>
                            {MOVEMENT_LABELS[entry.movement_type]}
                          </Badge>
                        </td>
                        <td className={`py-2 pr-4 text-right font-semibold ${Number(entry.qty_delta) > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {Number(entry.qty_delta) > 0 ? '+' : ''}
                          {formatQty(entry.qty_delta, product.unit)}
                        </td>
                        <td className="py-2 text-xs text-muted-foreground">
                          {[entry.reference_no, entry.reason].filter(Boolean).join(' · ') || '—'}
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

      {/* Add/Edit Variant Modal */}
      <VariantFormDialog
        open={variantModalOpen}
        onOpenChange={setVariantModalOpen}
        productId={product.id}
        unit={product.unit}
        variant={editingVariant}
        onSaved={async () => {
          await queryClient.invalidateQueries({ queryKey: ['enriched_variants'] })
          await queryClient.invalidateQueries({ queryKey: ['product_ledger', id] })
        }}
      />

      {/* Record Stock Movement Modal */}
      <MoveStockDialog
        open={moveOpen}
        onOpenChange={setMoveOpen}
        variant={moveVariant}
        onSaved={async () => {
          await queryClient.invalidateQueries({ queryKey: ['enriched_variants'] })
          await queryClient.invalidateQueries({ queryKey: ['product_ledger', id] })
        }}
      />

      {/* Print Barcode Labels */}
      <PrintPreviewModal
        open={labelOpen}
        onOpenChange={setLabelOpen}
        title={`${product.name} — Labels`}
        defaultSize="label"
        availableSizes={['label', 'a4']}
        showShopHeader={false}
      >
        {() => (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {variants.map((v) => (
              <div key={v.id} className="print-avoid-break flex flex-col items-center rounded border border-slate-300 p-2 text-center">
                <div className="text-[10px] font-bold truncate w-full">{product.name}</div>
                <div className="text-[9px] text-slate-600">{v.variant_label || v.sku}</div>
                <BarcodeSvg value={v.barcode || v.sku} height={34} width={1.3} fontSize={9} />
                <div className="text-[11px] font-bold">{formatPaise(v.sell_price_paise)}</div>
              </div>
            ))}
          </div>
        )}
      </PrintPreviewModal>
    </div>
  )
}

function VariantFormDialog({
  open,
  onOpenChange,
  productId,
  unit,
  variant,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  productId: string
  unit: Product['unit']
  variant: EnrichedVariant | null
  onSaved: () => void
}) {
  const [sku, setSku] = useState('')
  const [barcode, setBarcode] = useState('')
  const [size, setSize] = useState('')
  const [colour, setColour] = useState('')
  const [cost, setCost] = useState('0')
  const [price, setPrice] = useState('0')
  const [reorder, setReorder] = useState('5')
  const [opening, setOpening] = useState('0')

  const syncOnOpen = (isOpen: boolean) => {
    if (isOpen) {
      setSku(variant?.sku ?? '')
      setBarcode(variant?.barcode ?? '')
      setSize(variant?.size ?? '')
      setColour(variant?.colour ?? '')
      setCost(variant?.cost_paise !== null && variant?.cost_paise !== undefined ? paiseToRupeesString(variant.cost_paise) : '0')
      setPrice(variant ? paiseToRupeesString(variant.sell_price_paise) : '0')
      setReorder(String(variant?.reorder_level ?? 5))
      setOpening('0')
    }
    onOpenChange(isOpen)
  }

  const save = useMutation({
    mutationFn: async () => {
      if (sku.trim().length < 2) throw new Error('SKU is required')
      const { error } = await supabase.rpc('upsert_product_variant', {
        p_variant_id: variant?.id ?? null,
        p_product_id: productId,
        p_payload: {
          sku: sku.trim(),
          barcode: barcode.trim(),
          size: size.trim(),
          colour: colour.trim(),
          cost_paise: rupeesToPaise(cost),
          sell_price_paise: rupeesToPaise(price),
          reorder_level: Number(reorder || 0),
          opening_qty: variant ? 0 : Number(opening || 0),
          is_active: true,
        },
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast.success(variant ? 'Variant updated' : 'Variant added')
      onOpenChange(false)
      onSaved()
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <Dialog open={open} onOpenChange={syncOnOpen}>
      <DialogContent className="max-w-md" onOpenAutoFocus={() => {
        setSku(variant?.sku ?? '')
        setBarcode(variant?.barcode ?? '')
        setSize(variant?.size ?? '')
        setColour(variant?.colour ?? '')
        setCost(variant?.cost_paise !== null && variant?.cost_paise !== undefined ? paiseToRupeesString(variant.cost_paise) : '0')
        setPrice(variant ? paiseToRupeesString(variant.sell_price_paise) : '0')
        setReorder(String(variant?.reorder_level ?? 5))
        setOpening('0')
      }}>
        <DialogHeader>
          <DialogTitle>{variant ? 'Edit Variant' : 'Add Variant'}</DialogTitle>
          <DialogDescription>Stock quantities are changed only through ledger movements.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label>SKU *</Label><Input value={sku} onChange={(e) => setSku(e.target.value)} /></div>
          <div className="space-y-1"><Label>Barcode</Label><Input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Auto if blank" /></div>
          <div className="space-y-1"><Label>Size</Label><Input value={size} onChange={(e) => setSize(e.target.value)} /></div>
          <div className="space-y-1"><Label>Colour</Label><Input value={colour} onChange={(e) => setColour(e.target.value)} /></div>
          <div className="space-y-1"><Label>Cost (₹)</Label><Input type="number" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
          <div className="space-y-1"><Label>Sell Price (₹)</Label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
          <div className="space-y-1"><Label>Low-stock level</Label><Input type="number" step="0.01" value={reorder} onChange={(e) => setReorder(e.target.value)} /></div>
          {!variant && (
            <div className="space-y-1">
              <Label>Opening ({unit})</Label>
              <Input type="number" step={unit === 'metre' ? '0.001' : '1'} value={opening} onChange={(e) => setOpening(e.target.value)} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>Save Variant</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function MoveStockDialog({
  open,
  onOpenChange,
  variant,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  variant: EnrichedVariant | null
  onSaved: () => void
}) {
  const [type, setType] = useState<MovementType>('adjustment')
  const [qty, setQty] = useState('1')
  const [reason, setReason] = useState('')

  const move = useMutation({
    mutationFn: async () => {
      if (!variant) throw new Error('No variant selected')
      const raw = Number(qty)
      if (!Number.isFinite(raw) || raw === 0) throw new Error('Quantity cannot be zero')
      const delta = normalizeMovementDelta(type, raw)
      const { error } = await supabase.rpc('record_stock_movement', {
        p_variant_id: variant.id,
        p_movement_type: type,
        p_qty_delta: delta,
        p_reason: reason.trim(),
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast.success('Stock movement recorded in ledger')
      setReason('')
      onOpenChange(false)
      onSaved()
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Record Stock Movement</DialogTitle>
          <DialogDescription>
            {variant ? `${variant.product_name} (${variant.sku}) · Current: ${formatQty(variant.on_hand_qty, variant.unit)}` : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Movement Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as MovementType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="adjustment">Adjustment (+/- signed qty)</SelectItem>
                <SelectItem value="used_in_stitching">Used in Stitching (deducts)</SelectItem>
                <SelectItem value="damage">Damage / Loss (deducts)</SelectItem>
                <SelectItem value="purchase_return">Purchase Return (deducts)</SelectItem>
                <SelectItem value="sale_return">Sale Return (adds)</SelectItem>
                <SelectItem value="opening">Opening Stock (adds)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Quantity ({variant?.unit ?? 'units'})</Label>
            <Input
              type="number"
              step={variant?.unit === 'metre' ? '0.001' : '1'}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Reason *</Label>
            <Input
              placeholder="e.g. Cut 2.25m for Kurta tag TAG-0014"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => move.mutate()} disabled={move.isPending}>Record Movement</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
