import { useState } from 'react'
import { Printer } from 'lucide-react'
import { useEnrichedVariants } from '@/hooks/useInventory'
import { useSettings } from '@/contexts/SettingsContext'
import { formatPaise } from '@/lib/money'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'
import { BarcodeSvg } from '@/components/print/BarcodeSvg'
import { PrintPreviewModal } from '@/components/print/PrintPreviewModal'

export function BarcodeLabelsPage() {
  const { shopName } = useSettings()
  const variantsQuery = useEnrichedVariants()
  const [labelQty, setLabelQty] = useState<Record<string, number>>({})
  const [printOpen, setPrintOpen] = useState(false)

  const variants = variantsQuery.data ?? []

  const expandedLabels = variants.flatMap((v) => {
    const qty = Math.max(0, Math.min(200, labelQty[v.id] ?? 0))
    return Array.from({ length: qty }).map((_, i) => ({ variant: v, key: `${v.id}-${i}` }))
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Barcode Label Printing</h1>
          <p className="text-sm text-muted-foreground">
            Choose quantities per variant and print on label sheets, A4 sticker sheets, or 58mm/80mm rolls.
          </p>
        </div>
        <Button disabled={expandedLabels.length === 0} onClick={() => setPrintOpen(true)}>
          <Printer className="h-4 w-4" /> Preview &amp; Print ({expandedLabels.length})
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Select Labels</CardTitle>
          <CardDescription>Enter the number of barcode stickers to print for each SKU.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {variantsQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={5} /></div>
          ) : variantsQuery.error ? (
            <div className="p-6"><ErrorState message={(variantsQuery.error as Error).message} /></div>
          ) : variants.length === 0 ? (
            <div className="p-6"><EmptyState title="No products" description="Add products in Inventory to print barcode labels." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Item / Variant</th>
                    <th className="px-4 py-3">SKU / Barcode</th>
                    <th className="px-4 py-3 text-right">Price</th>
                    <th className="px-4 py-3 w-36">Label Count</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {variants.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{v.product_name}</div>
                        <div className="text-xs text-muted-foreground">{v.variant_label || v.category_name}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs">
                        <div>{v.sku}</div>
                        <div className="text-muted-foreground">{v.barcode || v.sku}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium">{formatPaise(v.sell_price_paise)}</td>
                      <td className="px-4 py-2.5">
                        <Input
                          type="number"
                          min="0"
                          max="200"
                          value={labelQty[v.id] ?? 0}
                          onChange={(e) => setLabelQty((p) => ({ ...p, [v.id]: Number(e.target.value) }))}
                          className="h-9"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <PrintPreviewModal
        open={printOpen}
        onOpenChange={setPrintOpen}
        title="Product Barcode Labels"
        defaultSize="label"
        availableSizes={['label', 'a4', '80mm', '58mm']}
        showShopHeader={false}
      >
        {(size) => (
          <div className={size === '58mm' || size === '80mm' ? 'space-y-3' : size === 'a4' ? 'grid grid-cols-3 gap-3' : 'grid grid-cols-2 gap-2'}>
            {expandedLabels.map(({ variant: v, key }) => (
              <div
                key={key}
                className="print-avoid-break flex flex-col items-center rounded border border-slate-300 bg-white p-2 text-center"
              >
                <div className="text-[9px] font-semibold uppercase tracking-wide text-slate-600 truncate w-full">
                  {shopName}
                </div>
                <div className="text-[10px] font-bold truncate w-full">{v.product_name}</div>
                <div className="text-[8px] text-slate-600">{v.variant_label || v.sku}</div>
                <BarcodeSvg value={v.barcode || v.sku} height={32} width={1.25} fontSize={8} />
                <div className="text-[11px] font-bold">
                  {formatPaise(v.sell_price_paise)}
                  {v.unit === 'metre' ? ' /m' : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </PrintPreviewModal>
    </div>
  )
}
