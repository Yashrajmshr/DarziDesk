import { useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { useSettings } from '@/contexts/SettingsContext'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export type PrintSize = 'a4' | 'a5' | '80mm' | '58mm' | 'label'

const SIZE_LABELS: Record<PrintSize, string> = {
  a4: 'A4',
  a5: 'A5',
  '80mm': '80mm Thermal',
  '58mm': '58mm Thermal',
  label: 'Label Sheet',
}

export function PrintPreviewModal({
  open,
  onOpenChange,
  title,
  defaultSize = 'a4',
  availableSizes = ['a4', 'a5', '80mm', '58mm', 'label'],
  showShopHeader = true,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  defaultSize?: PrintSize
  availableSizes?: PrintSize[]
  showShopHeader?: boolean
  children: (size: PrintSize) => React.ReactNode
}) {
  const { settings, shopName } = useSettings()
  const [size, setSize] = useState<PrintSize>(defaultSize)

  const handlePrint = () => {
    window.print()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[calc(100%-1.5rem)] max-h-[94vh] p-0 overflow-hidden flex flex-col">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-5 py-4 pr-12">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>Choose paper size, preview, print, or save as PDF.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
              {availableSizes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSize(s)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                    size === s ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {SIZE_LABELS[s]}
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" onClick={handlePrint} title="Choose 'Save as PDF' in print dialog">
              <Download className="h-4 w-4" /> Download PDF
            </Button>
            <Button size="sm" onClick={handlePrint}>
              <Printer className="h-4 w-4" /> Print
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-6 dark:bg-slate-900">
          <div
            className={cn(
              'print-sheet mx-auto bg-white text-black shadow-md rounded-sm border border-slate-200',
              size === 'a4' && 'print-size-a4',
              size === 'a5' && 'print-size-a5',
              size === '80mm' && 'print-size-80mm',
              size === '58mm' && 'print-size-58mm',
              size === 'label' && 'print-size-label',
            )}
          >
            {showShopHeader && size !== 'label' && (
              <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-300 pb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {settings?.logo_url && (
                    <img
                      src={settings.logo_url}
                      alt={shopName}
                      className={cn('object-contain', size === '58mm' || size === '80mm' ? 'h-8 w-8' : 'h-12 w-12')}
                    />
                  )}
                  <div className="min-w-0">
                    <div className={cn('font-bold tracking-tight', size === '58mm' ? 'text-xs' : 'text-base')}>
                      {shopName}
                    </div>
                    {settings?.address && (
                      <div className="text-[10px] text-slate-600 leading-snug">{settings.address}</div>
                    )}
                    <div className="text-[10px] text-slate-600">
                      {[settings?.phone ? `Ph: ${settings.phone}` : '', settings?.gstin ? `GSTIN: ${settings.gstin}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
                    {title}
                  </div>
                </div>
              </div>
            )}

            {children(size)}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
