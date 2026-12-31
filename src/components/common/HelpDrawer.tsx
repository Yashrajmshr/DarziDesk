import { HelpCircle, Keyboard, QrCode, Ruler, ShoppingBag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

export function HelpDrawer() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="rounded-full text-muted-foreground hover:text-foreground"
          aria-label="In-app help and shortcuts"
          title="Help & Keyboard Shortcuts"
        >
          <HelpCircle className="h-[18px] w-[18px]" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>DarziDesk Quick Help</DialogTitle>
          <DialogDescription>Fast counter tips, workflows, and keyboard shortcuts.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border border-border p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold">
              <Ruler className="h-4 w-4 text-primary" /> 1. Quick Intake (Staff &amp; Counter)
            </div>
            <p className="text-xs text-muted-foreground">
              Enter mobile number &amp; name — repeat customers are detected automatically. Pick Gents/Ladies, take measurements or dry-clean notes, and print a price-free QR slip.
            </p>
          </div>
          <div className="rounded-xl border border-border p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold">
              <QrCode className="h-4 w-4 text-primary" /> 2. QR Tag Scanning
            </div>
            <p className="text-xs text-muted-foreground">
              Click the QR icon in the top bar (or open <code className="font-mono">/scan</code>) to scan any garment tag and advance it to the next stage in one click.
            </p>
          </div>
          <div className="rounded-xl border border-border p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold">
              <ShoppingBag className="h-4 w-4 text-primary" /> 3. POS &amp; Billing
            </div>
            <p className="text-xs text-muted-foreground">
              Mix ready-made garments, decimal-metre fabric, and service jobs on one GST invoice. Split payments across Cash, UPI &amp; Card.
            </p>
          </div>
          <div className="rounded-xl border border-border p-3.5 space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <Keyboard className="h-4 w-4 text-primary" /> Keyboard Shortcuts
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><kbd className="rounded border px-1.5 py-0.5 font-mono">↵</kbd> Global search (Phone / Tag / SKU)</div>
              <div><kbd className="rounded border px-1.5 py-0.5 font-mono">Esc</kbd> Close open dialog / preview</div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
